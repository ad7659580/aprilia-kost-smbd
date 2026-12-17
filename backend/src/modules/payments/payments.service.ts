import { getDbPool, mssql } from '../../core/database/pool';
import { withActorContext } from '../../core/database/sessionContext';
import {
  saveFileToStorage,
  getFileStreamFromStorage
} from '../../core/storage/fileStorage';
import { mapProcedureResult } from '../../core/errors/resultCodeMapper';
import { AppError } from '../../core/errors/appError';

export class PaymentsService {
  /**
   * Pengajuan pembayaran transfer oleh penghuni (Sesuai Approval Keputusan 1:
   * Menggunakan transaksi T-SQL berparameter di backend dengan UPDLOCK/HOLDLOCK)
   */
  async submitTransferPayment(residentId: string, invoiceId: string, customAmount?: number) {
    return withActorContext({ actorId: residentId, actorType: 'RESIDENT' }, async (transaction) => {
      // 1. Kunci dan ambil data tagihan & check-in
      const tagihanReq = new mssql.Request(transaction);
      tagihanReq.input('invoiceId', mssql.UniqueIdentifier, invoiceId);
      const invoiceRes = await tagihanReq.query(`
        SELECT t.InvoiceId, t.CheckInId, t.TotalAmount, t.DPApplied, t.Period, t.PeriodUnit, t.Status,
               ci.ResidentId
        FROM dbo.tagihan t WITH (UPDLOCK, HOLDLOCK)
        JOIN dbo.check_ins ci WITH (UPDLOCK, HOLDLOCK) ON ci.CheckInId = t.CheckInId
        WHERE t.InvoiceId = @invoiceId
      `);

      if (invoiceRes.recordset.length === 0) {
        throw new AppError(404, 'ERR-PAY-01', 'Tagihan tidak ditemukan');
      }

      const invoice = invoiceRes.recordset[0];

      // 2. Pastikan tagihan milik penghuni yang sedang login
      if (invoice.ResidentId !== residentId) {
        throw new AppError(403, 'ERR-AUTHZ-02', 'Akses ditolak. Tagihan ini bukan milik kamar Anda.');
      }

      // 3. Pastikan status tagihan dapat dibayar
      if (invoice.Status === 'LUNAS') {
        throw new AppError(422, 'ERR-PAY-04', 'Tagihan sudah lunas');
      }
      if (invoice.Status === 'MENUNGGU_VERIFIKASI') {
        throw new AppError(409, 'ERR-PAY-03', 'Masih ada pembayaran transfer yang menunggu verifikasi untuk tagihan ini');
      }

      // 4. Pastikan tidak ada pembayaran transfer lain yang berstatus MENUNGGU
      const pendingCheckReq = new mssql.Request(transaction);
      pendingCheckReq.input('invoiceId', mssql.UniqueIdentifier, invoiceId);
      const pendingCheck = await pendingCheckReq.query(`
        SELECT 1
        FROM dbo.pembayaran WITH (UPDLOCK, HOLDLOCK)
        WHERE InvoiceId = @invoiceId
          AND VerificationStatus = N'MENUNGGU'
      `);

      if (pendingCheck.recordset.length > 0) {
        throw new AppError(409, 'ERR-PAY-03', 'Masih ada pembayaran transfer yang menunggu verifikasi');
      }

      // 5. Validasi nominal tagihan
      const expectedAmount = Number(invoice.TotalAmount) - Number(invoice.DPApplied);
      const amountToPay = customAmount !== undefined ? customAmount : expectedAmount;

      if (amountToPay !== expectedAmount) {
        throw new AppError(422, 'ERR-PAY-02', `Nominal pembayaran harus tepat Rp ${expectedAmount.toLocaleString('id-ID')} (tanpa cicilan)`, {
          expectedAmount,
          receivedAmount: amountToPay
        });
      }

      // 6. Insert ke dbo.pembayaran
      const paymentId = crypto.randomUUID();
      const insertPayReq = new mssql.Request(transaction);
      insertPayReq.input('paymentId', mssql.UniqueIdentifier, paymentId);
      insertPayReq.input('invoiceId', mssql.UniqueIdentifier, invoiceId);
      insertPayReq.input('amount', mssql.BigInt, amountToPay);
      insertPayReq.input('period', mssql.Int, invoice.Period);
      insertPayReq.input('periodUnit', mssql.NVarChar(6), invoice.PeriodUnit ?? 'BULAN');

      await insertPayReq.query(`
        INSERT INTO dbo.pembayaran (
          PaymentId, InvoiceId, Amount, Method, SubmittedAt, Period, PeriodUnit, ProofPath, VerificationStatus
        )
        VALUES (
          @paymentId, @invoiceId, @amount, N'TRANSFER', SYSDATETIME(), @period, @periodUnit, NULL, N'MENUNGGU'
        )
      `);

      // 7. Update status tagihan menjadi MENUNGGU_VERIFIKASI
      const updateTagihanReq = new mssql.Request(transaction);
      updateTagihanReq.input('invoiceId', mssql.UniqueIdentifier, invoiceId);
      await updateTagihanReq.query(`
        UPDATE dbo.tagihan
        SET Status = N'MENUNGGU_VERIFIKASI'
        WHERE InvoiceId = @invoiceId
      `);

      return {
        paymentId,
        invoiceId,
        amount: amountToPay,
        status: 'MENUNGGU',
        message: 'Pengajuan pembayaran transfer berhasil dicatat. Silakan unggah bukti transfer.'
      };
    });
  }

  async uploadProof(residentId: string, paymentId: string, fileBuffer: Buffer) {
    const pool = await getDbPool();

    // Verifikasi pembayaran milik penghuni
    const payRes = await pool
      .request()
      .input('paymentId', mssql.UniqueIdentifier, paymentId)
      .query(`
        SELECT p.PaymentId, p.Method, p.VerificationStatus, ci.ResidentId
        FROM dbo.pembayaran p
        JOIN dbo.tagihan t ON t.InvoiceId = p.InvoiceId
        JOIN dbo.check_ins ci ON ci.CheckInId = t.CheckInId
        WHERE p.PaymentId = @paymentId
      `);

    if (payRes.recordset.length === 0) {
      throw new AppError(404, 'ERR-PAY-01', 'Pembayaran tidak ditemukan');
    }

    const pay = payRes.recordset[0];
    if (pay.ResidentId !== residentId) {
      throw new AppError(403, 'ERR-AUTHZ-02', 'Akses ditolak. Bukti pembayaran bukan untuk kamar Anda.');
    }

    if (pay.VerificationStatus !== 'MENUNGGU') {
      throw new AppError(409, 'ERR-PAY-06', 'Pembayaran ini sudah diverifikasi atau ditolak');
    }

    // Simpan berkas dengan validasi magic bytes
    const relativePath = saveFileToStorage(fileBuffer, 'proofs');

    // Update kolom ProofPath dengan actor context RESIDENT
    await withActorContext({ actorId: residentId, actorType: 'RESIDENT' }, async (tx) => {
      await new mssql.Request(tx)
        .input('paymentId', mssql.UniqueIdentifier, paymentId)
        .input('path', mssql.NVarChar(mssql.MAX), relativePath)
        .query(`
          UPDATE dbo.pembayaran
          SET ProofPath = @path
          WHERE PaymentId = @paymentId
        `);
    });

    return {
      paymentId,
      proofPath: relativePath,
      message: 'Bukti transfer berhasil diunggah'
    };
  }


  async getProofFile(paymentId: string) {
    const pool = await getDbPool();

    const result = await pool
      .request()
      .input('paymentId', mssql.UniqueIdentifier, paymentId)
      .query(`
        SELECT PaymentId, ProofPath
        FROM dbo.pembayaran
        WHERE PaymentId = @paymentId
      `);

    if (result.recordset.length === 0) {
      throw new AppError(
        404,
        'ERR-PAY-01',
        'Pembayaran tidak ditemukan'
      );
    }

    const proofPath = result.recordset[0].ProofPath;

    if (!proofPath) {
      throw new AppError(
        404,
        'ERR-FILE-02',
        'Bukti transfer belum tersedia'
      );
    }

    return getFileStreamFromStorage(proofPath);
  }

  async recordCashPayment(ownerId: string, data: {
    invoiceId: string;
    residentId: string;
    amount: number;
    paidAt?: string;
  }, actorType: 'OWNER' | 'SUPER_ADMIN' = 'OWNER') {
    const pool = await getDbPool();

    // Periksa apakah tagihan merupakan tagihan perpanjangan sebelum pembayaran
    const tagihanCheck = await pool
      .request()
      .input('invoiceId', mssql.UniqueIdentifier, data.invoiceId)
      .query(`
        SELECT t.InvoiceId, t.CheckInId, t.Period, t.StartDate, ci.EndDate
        FROM dbo.tagihan t
        JOIN dbo.check_ins ci ON ci.CheckInId = t.CheckInId
        WHERE t.InvoiceId = @invoiceId
      `);

    const isContinuation =
      tagihanCheck.recordset.length > 0 &&
      new Date(tagihanCheck.recordset[0].StartDate).toISOString().slice(0, 10) ===
      new Date(tagihanCheck.recordset[0].EndDate).toISOString().slice(0, 10);

    const checkInId = tagihanCheck.recordset[0]?.CheckInId;
    const invoicePeriod = tagihanCheck.recordset[0]?.Period;

    // Jalankan sp_record_cash_payment dalam withActorContext
    return withActorContext({ actorId: ownerId, actorType }, async (tx) => {
      const req = new mssql.Request(tx);
      req.input('p_invoice_id', mssql.Char(36), data.invoiceId);
      req.input('p_resident_id', mssql.Char(36), data.residentId);
      req.input('p_amount', mssql.BigInt, data.amount);
      req.input('p_paid_at', mssql.DateTime, data.paidAt ? new Date(data.paidAt) : null);
      req.input('p_actor_id', mssql.Char(36), ownerId);
      req.input('p_actor_type', mssql.VarChar(20), actorType);
      req.output('p_result', mssql.VarChar(30));
      req.output('p_receipt_no', mssql.NVarChar(50));

      const result = await req.execute('dbo.sp_record_cash_payment');
      const resultCode = result.output.p_result;

      if (resultCode !== 'SUCCESS') {
        mapProcedureResult(resultCode);
      }

      if (isContinuation && checkInId) {
        await new mssql.Request(tx)
          .input('checkInId', mssql.UniqueIdentifier, checkInId)
          .input('period', mssql.Int, invoicePeriod)
          .query(`
            UPDATE dbo.check_ins
            SET Period = @period,
                ContinuationStatus = N'BELUM_MENJAWAB'
            WHERE CheckInId = @checkInId
          `);
      }

      return {
        receiptNo: result.output.p_receipt_no,
        invoiceId: data.invoiceId,
        message: 'Pembayaran cash berhasil dicatat dan kuitansi terbit'
      };
    });
  }

  async getPaymentSummary(branchCode?: string) {
    const pool = await getDbPool()

    const result = await pool.request()
      .input(
        'branchCode',
        mssql.VarChar(20),
        branchCode?.trim() || null,
      )
      .query(`
            SELECT
                COUNT(
                    CASE
                        WHEN p.Method = N'TRANSFER'
                         AND p.VerificationStatus = N'MENUNGGU'
                        THEN 1
                    END
                ) AS PendingTransferCount,

                COUNT(
                    CASE
                        WHEN p.Method = N'TRANSFER'
                         AND p.VerificationStatus = N'TERVERIFIKASI'
                        THEN 1
                    END
                ) AS VerifiedTransferCount,

                COUNT(
                    CASE
                        WHEN p.Method = N'TRANSFER'
                         AND p.VerificationStatus = N'DITOLAK'
                        THEN 1
                    END
                ) AS RejectedTransferCount,

                COUNT(
                    CASE
                        WHEN p.Method = N'CASH'
                         AND p.VerificationStatus = N'TERVERIFIKASI'
                        THEN 1
                    END
                ) AS CashCount

            FROM dbo.pembayaran p
            INNER JOIN dbo.tagihan t
                ON t.InvoiceId = p.InvoiceId
            INNER JOIN dbo.check_ins ci
                ON ci.CheckInId = t.CheckInId
            INNER JOIN dbo.kamar k
                ON k.RoomId = ci.RoomId
            INNER JOIN dbo.cabang c
                ON c.BranchId = k.BranchId

            WHERE
                @branchCode IS NULL
                OR c.BranchCode = @branchCode;
        `)

    const row = result.recordset[0]

    return {
      pendingTransferCount: Number(row?.PendingTransferCount ?? 0),
      verifiedTransferCount: Number(row?.VerifiedTransferCount ?? 0),
      rejectedTransferCount: Number(row?.RejectedTransferCount ?? 0),
      cashCount: Number(row?.CashCount ?? 0),
    }
  }

  async getPendingPayments() {
    const pool = await getDbPool();
    const result = await pool.request().query(`
      SELECT PaymentId, InvoiceId, ResidentId, ResidentName, RoomNo, BranchId, BranchName,
             Amount, Method, SubmittedAt, ProofPath, Period, PeriodUnit, DueDate
      FROM dbo.v_pending_verification
      ORDER BY SubmittedAt ASC
    `);
    return result.recordset;
  }

  /**
   * Riwayat pembayaran sewa beserta status verifikasinya (MENUNGGU/TERVERIFIKASI/DITOLAK)
   * untuk filter daftar pembayaran di portal pemilik.
   */
  async getPaymentHistory(status?: string) {
    const pool = await getDbPool();
    const req = pool.request();
    let where = '';
    if (status && ['MENUNGGU', 'TERVERIFIKASI', 'DITOLAK'].includes(status)) {
      req.input('status', mssql.NVarChar(20), status);
      where = 'WHERE py.VerificationStatus = @status';
    }
    const result = await req.query(`
      SELECT py.PaymentId, t.InvoiceId, p.ResidentId, p.FullName AS ResidentName, k.RoomNo,
             c.BranchId, c.Name AS BranchName, py.Amount, py.Method, py.SubmittedAt,
             py.ProofPath, py.Period, py.PeriodUnit, t.DueDate, py.VerificationStatus, py.VerifiedAt,
             py.RejectionReason
      FROM dbo.pembayaran py
      JOIN dbo.tagihan t ON t.InvoiceId = py.InvoiceId
      JOIN dbo.check_ins ci ON ci.CheckInId = t.CheckInId
      JOIN dbo.penghuni p ON p.ResidentId = ci.ResidentId
      JOIN dbo.kamar k ON k.RoomId = ci.RoomId
      JOIN dbo.cabang c ON c.BranchId = k.BranchId
      ${where}
      ORDER BY py.SubmittedAt DESC
    `);
    return result.recordset;
  }

  async verifyPayment(ownerId: string, paymentId: string, decision: 'APPROVE' | 'REJECT', reason?: string, actorType: 'OWNER' | 'SUPER_ADMIN' = 'OWNER') {
    const pool = await getDbPool();

    // Periksa apakah tagihan merupakan perpanjangan
    const payCheck = await pool
      .request()
      .input('paymentId', mssql.UniqueIdentifier, paymentId)
      .query(`
        SELECT t.InvoiceId, t.CheckInId, t.Period, t.StartDate, ci.EndDate
        FROM dbo.pembayaran p
        JOIN dbo.tagihan t ON t.InvoiceId = p.InvoiceId
        JOIN dbo.check_ins ci ON ci.CheckInId = t.CheckInId
        WHERE p.PaymentId = @paymentId
      `);

    const isContinuation =
      payCheck.recordset.length > 0 &&
      new Date(payCheck.recordset[0].StartDate).toISOString().slice(0, 10) ===
      new Date(payCheck.recordset[0].EndDate).toISOString().slice(0, 10);

    const checkInId = payCheck.recordset[0]?.CheckInId;
    const invoicePeriod = payCheck.recordset[0]?.Period;

    return withActorContext({ actorId: ownerId, actorType }, async (tx) => {
      const req = new mssql.Request(tx);
      req.input('p_payment_id', mssql.Char(36), paymentId);
      req.input('p_actor_id', mssql.Char(36), ownerId);
      req.input('p_actor_type', mssql.VarChar(20), actorType);
      req.input('p_decision', mssql.VarChar(20), decision);
      req.input('p_reason', mssql.NVarChar(mssql.MAX), reason || null);
      req.input('p_verified_at', mssql.DateTime, new Date());
      req.output('p_result', mssql.VarChar(30));
      req.output('p_invoice_status', mssql.VarChar(30));

      const result = await req.execute('dbo.sp_verify_payment');
      const resultCode = result.output.p_result;

      if (resultCode !== 'SUCCESS') {
        mapProcedureResult(resultCode);
      }

      if (decision === 'APPROVE' && isContinuation && checkInId) {
        await new mssql.Request(tx)
          .input('checkInId', mssql.UniqueIdentifier, checkInId)
          .input('period', mssql.Int, invoicePeriod)
          .query(`
            UPDATE dbo.check_ins
            SET Period = @period,
                ContinuationStatus = N'BELUM_MENJAWAB'
            WHERE CheckInId = @checkInId
          `);
      }

      return {
        paymentId,
        decision,
        invoiceStatus: result.output.p_invoice_status,
        message: decision === 'APPROVE' ? 'Pembayaran berhasil disetujui' : 'Pembayaran telah ditolak'
      };
    });
  }
}

export const paymentsService = new PaymentsService();
