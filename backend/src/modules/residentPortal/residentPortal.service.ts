import { getDbPool, mssql } from '../../core/database/pool';

export class ResidentPortalService {
  async getMyInvoices(residentId: string) {
    const pool = await getDbPool();
    const result = await pool
      .request()
      .input('residentId', mssql.UniqueIdentifier, residentId)
      .query(`
        SELECT t.InvoiceId, t.CheckInId, t.StartDate, t.EndDate, t.TotalAmount, t.Period, t.PeriodUnit,
               t.DPApplied, (t.TotalAmount - t.DPApplied) AS AmountDue, t.DueDate, t.Status
        FROM dbo.tagihan t
        JOIN dbo.check_ins ci ON ci.CheckInId = t.CheckInId
        WHERE ci.ResidentId = @residentId
        ORDER BY t.DueDate DESC
      `);
    return result.recordset;
  }

  async getMyPayments(residentId: string) {
    const pool = await getDbPool();
    const result = await pool
      .request()
      .input('residentId', mssql.UniqueIdentifier, residentId)
      .query(`
        SELECT p.PaymentId, p.InvoiceId, p.Amount, p.Method, p.SubmittedAt,
               p.Period, p.PeriodUnit, p.ProofPath, p.RejectionReason, p.VerifiedAt, p.VerificationStatus,
               t.DueDate
        FROM dbo.pembayaran p
        JOIN dbo.tagihan t ON t.InvoiceId = p.InvoiceId
        JOIN dbo.check_ins ci ON ci.CheckInId = t.CheckInId
        WHERE ci.ResidentId = @residentId
        ORDER BY p.SubmittedAt DESC
      `);
    return result.recordset;
  }

  async getMyReceipts(residentId: string) {
    const pool = await getDbPool();
    const result = await pool
      .request()
      .input('residentId', mssql.UniqueIdentifier, residentId)
      .query(`
        -- SEWA   : kuitansi -> pembayaran -> tagihan -> check_ins
        -- DP_BOOKING: kuitansi -> booking -> check_ins (via BookingId, hanya booking yang sudah dikonversi)
        SELECT r.ReceiptId, r.ReceiptNo, r.Type, r.IssuedAt, r.PdfPath,
               CASE WHEN r.Type = N'SEWA' THEN py.Amount ELSE b.DPAmount END AS Amount,
               py.Method,
               CASE WHEN r.Type = N'SEWA' THEN py.Period ELSE b.Period END AS Period,
               CASE WHEN r.Type = N'SEWA' THEN py.PeriodUnit ELSE b.PeriodUnit END AS PeriodUnit,
               CASE WHEN r.Type = N'SEWA' THEN k.RoomNo ELSE kb.RoomNo END AS RoomNo,
               CASE WHEN r.Type = N'SEWA' THEN c.Name ELSE cb.Name END AS BranchName
        FROM dbo.kuitansi r
        LEFT JOIN dbo.pembayaran py ON py.PaymentId = r.PaymentId
        LEFT JOIN dbo.tagihan t ON t.InvoiceId = py.InvoiceId
        LEFT JOIN dbo.check_ins ci ON ci.CheckInId = t.CheckInId
        LEFT JOIN dbo.kamar k ON k.RoomId = ci.RoomId
        LEFT JOIN dbo.cabang c ON c.BranchId = k.BranchId
        LEFT JOIN dbo.booking b ON b.BookingId = r.BookingId
        LEFT JOIN dbo.check_ins cib ON cib.BookingId = b.BookingId
        LEFT JOIN dbo.kamar kb ON kb.RoomId = b.RoomId
        LEFT JOIN dbo.cabang cb ON cb.BranchId = kb.BranchId
        WHERE (r.Type = N'SEWA' AND ci.ResidentId = @residentId)
           OR (r.Type = N'DP_BOOKING' AND cib.ResidentId = @residentId)
        ORDER BY r.IssuedAt DESC
      `);
    return result.recordset;
  }

  /**
   * Transaksi DP booking milik penghuni. DP tidak tercatat di dbo.pembayaran,
   * melainkan di dbo.booking (DPAmount, DPDate, DPStatus). Booking terhubung ke
   * penghuni hanya setelah dikonversi menjadi check-in (check_ins.BookingId),
   * sehingga booking yang belum dikonversi tidak ikut tampil.
   */
  async getMyBookingDpTransactions(residentId: string) {
    const pool = await getDbPool();
    const result = await pool
      .request()
      .input('residentId', mssql.UniqueIdentifier, residentId)
      .query(`
        SELECT b.BookingId, b.DPAmount AS Amount, b.DPDate, b.DPStatus,
               b.Period, b.PeriodUnit, k.RoomNo, c.Name AS BranchName,
               rc.ReceiptId, rc.ReceiptNo
        FROM dbo.booking b
        JOIN dbo.check_ins ci ON ci.BookingId = b.BookingId
        JOIN dbo.kamar k ON k.RoomId = b.RoomId
        JOIN dbo.cabang c ON c.BranchId = k.BranchId
        OUTER APPLY (
          SELECT TOP (1) r.ReceiptId, r.ReceiptNo
          FROM dbo.kuitansi r
          WHERE r.BookingId = b.BookingId AND r.Type = N'DP_BOOKING'
          ORDER BY r.IssuedAt
        ) rc
        WHERE ci.ResidentId = @residentId
        ORDER BY b.DPDate DESC
      `);
    return result.recordset;
  }

  /**
   * Informasi kontak & rekening penerima untuk cabang tempat penghuni tinggal.
   * Sumber: dbo.pengaturan_sistem (diisi Owner melalui Pengaturan Sistem).
   * Hanya kolom yang relevan bagi penghuni yang dikembalikan (read-only).
   */
  async getMyContactInfo(residentId: string) {
    const pool = await getDbPool();
    const result = await pool
      .request()
      .input('residentId', mssql.UniqueIdentifier, residentId)
      .query(`
        SELECT TOP (1) c.BranchId, c.Name AS BranchName, ps.BankAccount, ps.OwnerWhatsApp
        FROM dbo.check_ins ci
        JOIN dbo.kamar k ON k.RoomId = ci.RoomId
        JOIN dbo.cabang c ON c.BranchId = k.BranchId
        LEFT JOIN dbo.pengaturan_sistem ps ON ps.BranchId = c.BranchId
        WHERE ci.ResidentId = @residentId
          AND NOT EXISTS (SELECT 1 FROM dbo.check_outs WHERE CheckInId = ci.CheckInId)
        ORDER BY ci.StartDate DESC
      `);

    const row = result.recordset[0];
    // '-' adalah nilai default saat cabang dibuat (rekening belum diatur Owner).
    const clean = (value: unknown): string | null => {
      if (typeof value !== 'string') return null;
      const trimmed = value.trim();
      return trimmed && trimmed !== '-' ? trimmed : null;
    };
    return {
      branchId: row?.BranchId ?? null,
      branchName: row?.BranchName ?? null,
      bankAccount: clean(row?.BankAccount),
      ownerWhatsApp: clean(row?.OwnerWhatsApp),
    };
  }

  async getMyFacilities(residentId: string) {
    const pool = await getDbPool();
    const result = await pool
      .request()
      .input('residentId', mssql.UniqueIdentifier, residentId)
      .query(`
        SELECT f.FacilityId, f.FacilityType, f.Quantity, f.Condition, k.RoomNo
        FROM dbo.fasilitas_kamar f
        JOIN dbo.kamar k ON k.RoomId = f.RoomId
        JOIN dbo.check_ins ci ON ci.RoomId = k.RoomId
        WHERE ci.ResidentId = @residentId
          AND NOT EXISTS (SELECT 1 FROM dbo.check_outs WHERE CheckInId = ci.CheckInId)
        ORDER BY f.FacilityType
      `);
    return result.recordset;
  }

  async getMyServices(residentId: string) {
    const pool = await getDbPool();
    const result = await pool
      .request()
      .input('residentId', mssql.UniqueIdentifier, residentId)
      .query(`
        SELECT s.ServiceId, s.ServiceDate, s.Description, s.Status, s.Note, k.RoomNo
        FROM dbo.riwayat_servis s
        JOIN dbo.kamar k ON k.RoomId = s.RoomId
        JOIN dbo.check_ins ci ON ci.RoomId = k.RoomId
        WHERE ci.ResidentId = @residentId
          AND NOT EXISTS (SELECT 1 FROM dbo.check_outs WHERE CheckInId = ci.CheckInId)
        ORDER BY s.ServiceDate DESC
      `);
    return result.recordset;
  }
}

export const residentPortalService = new ResidentPortalService();
