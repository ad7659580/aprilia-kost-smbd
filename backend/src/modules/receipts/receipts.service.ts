import { withActorContext } from '../../core/database/sessionContext';
import fs from 'fs';
import path from 'path';
import { getDbPool, mssql } from '../../core/database/pool';
import { generateReceiptPdf, isCurrentReceiptPdfDesign } from '../../core/pdf/receiptPdf';
import { getFileStreamFromStorage } from '../../core/storage/fileStorage';
import { env } from '../../config/env';
import { AppError } from '../../core/errors/appError';

export class ReceiptsService {
  async getAllReceipts(user: { sub: string; role: 'SUPER_ADMIN' | 'OWNER' | 'RESIDENT' }, branchId?: string) {
    const pool = await getDbPool();
    const req = pool.request();

    let sql = `
      SELECT r.ReceiptId, r.PaymentId, r.BookingId, r.ReceiptNo, r.Type, r.IssuedAt, r.PdfPath,
             CASE
               WHEN r.Type = N'SEWA' THEN py.Amount
               ELSE b.DPAmount
             END AS Amount,
             CASE
               WHEN r.Type = N'SEWA' THEN p.FullName
               ELSE b.CandidateName
             END AS TenantName,
             CASE
               WHEN r.Type = N'SEWA' THEN k.RoomNo
               ELSE kb.RoomNo
             END AS RoomNo,
             CASE
               WHEN r.Type = N'SEWA' THEN c.Name
               ELSE cb.Name
             END AS BranchName
      FROM dbo.kuitansi r
      LEFT JOIN dbo.pembayaran py ON py.PaymentId = r.PaymentId
      LEFT JOIN dbo.tagihan t ON t.InvoiceId = py.InvoiceId
      LEFT JOIN dbo.check_ins ci ON ci.CheckInId = t.CheckInId
      LEFT JOIN dbo.penghuni p ON p.ResidentId = ci.ResidentId
      LEFT JOIN dbo.kamar k ON k.RoomId = ci.RoomId
      LEFT JOIN dbo.cabang c ON c.BranchId = k.BranchId
      LEFT JOIN dbo.booking b ON b.BookingId = r.BookingId
      LEFT JOIN dbo.check_ins cib ON cib.BookingId = b.BookingId
      LEFT JOIN dbo.kamar kb ON kb.RoomId = b.RoomId
      LEFT JOIN dbo.cabang cb ON cb.BranchId = kb.BranchId
      WHERE 1=1
    `;

    // Jika Penghuni, hanya kuitansi kamarnya sendiri
    if (user.role === 'RESIDENT') {
      req.input('residentId', mssql.UniqueIdentifier, user.sub);
      // SEWA lewat pembayaran -> tagihan -> check_ins; DP_BOOKING lewat booking -> check_ins.
      sql += " AND ((r.Type = N'SEWA' AND ci.ResidentId = @residentId) OR (r.Type = N'DP_BOOKING' AND cib.ResidentId = @residentId))";
    } else if (branchId) {
      req.input('branchId', mssql.UniqueIdentifier, branchId);
      sql += ' AND (c.BranchId = @branchId OR cb.BranchId = @branchId)';
    }

    sql += ' ORDER BY r.IssuedAt DESC';
    const result = await req.query(sql);
    return result.recordset;
  }

  async getReceiptById(receiptId: string, user: { sub: string; role: 'SUPER_ADMIN' | 'OWNER' | 'RESIDENT' }) {
    const pool = await getDbPool();
    const req = pool.request();
    req.input('receiptId', mssql.UniqueIdentifier, receiptId);

    const result = await req.query(`
      SELECT r.ReceiptId, r.PaymentId, r.BookingId, r.ReceiptNo, r.Type, r.IssuedAt, r.PdfPath,
             py.Method, py.Amount AS PaymentAmount,
             t.Period, t.PeriodUnit, t.StartDate, t.EndDate,
             p.ResidentId, p.FullName AS ResidentName, p.WhatsApp AS ResidentWhatsApp,
             k.RoomNo AS RentRoomNo, c.Name AS RentBranchName, c.Address AS RentBranchAddress,
             b.DPAmount, b.CandidateName, b.Contact AS CandidateContact,
             kb.RoomNo AS BookingRoomNo, cb.Name AS BookingBranchName, cb.Address AS BookingBranchAddress,
             cib.ResidentId AS BookingResidentId
      FROM dbo.kuitansi r
      LEFT JOIN dbo.pembayaran py ON py.PaymentId = r.PaymentId
      LEFT JOIN dbo.tagihan t ON t.InvoiceId = py.InvoiceId
      LEFT JOIN dbo.check_ins ci ON ci.CheckInId = t.CheckInId
      LEFT JOIN dbo.penghuni p ON p.ResidentId = ci.ResidentId
      LEFT JOIN dbo.kamar k ON k.RoomId = ci.RoomId
      LEFT JOIN dbo.cabang c ON c.BranchId = k.BranchId
      LEFT JOIN dbo.booking b ON b.BookingId = r.BookingId
      LEFT JOIN dbo.check_ins cib ON cib.BookingId = b.BookingId
      LEFT JOIN dbo.kamar kb ON kb.RoomId = b.RoomId
      LEFT JOIN dbo.cabang cb ON cb.BranchId = kb.BranchId
      WHERE r.ReceiptId = @receiptId
    `);

    if (result.recordset.length === 0) {
      throw new AppError(404, 'ERR-REC-01', 'Kuitansi tidak ditemukan');
    }

    const row = result.recordset[0];

    // Otorisasi penghuni: pemilik kuitansi SEWA dari check-in tagihan,
    // pemilik kuitansi DP_BOOKING dari check-in hasil konversi booking.
    const ownerResidentId = row.Type === 'DP_BOOKING' ? row.BookingResidentId : row.ResidentId;
    if (
      user.role === 'RESIDENT' &&
      (!ownerResidentId || String(ownerResidentId).toLowerCase() !== String(user.sub).toLowerCase())
    ) {
      throw new AppError(403, 'ERR-AUTHZ-02', 'Akses ditolak. Kuitansi bukan milik kamar Anda.');
    }

    return row;
  }

  async getReceiptPdfStream(receiptId: string, user: { sub: string; role: 'SUPER_ADMIN' | 'OWNER' | 'RESIDENT' }) {
    const row = await this.getReceiptById(receiptId, user);

    let relativePath = row.PdfPath;
    let fullPath = relativePath ? path.resolve(env.STORAGE_PATH, relativePath) : null;

    // Jika belum pernah di-generate atau berkas fisik hilang di storage, generate ulang on-the-fly!
    // Juga dibuat ulang jika berkas masih memakai desain lama (sebelum disamakan dengan portal owner).
    if (!fullPath || !fs.existsSync(fullPath) || !isCurrentReceiptPdfDesign(relativePath)) {
      if (row.Type === 'SEWA') {
        relativePath = await generateReceiptPdf({
          receiptNo: row.ReceiptNo,
          type: 'SEWA',
          issuedAt: new Date(row.IssuedAt),
          branchName: row.RentBranchName,
          branchAddress: row.RentBranchAddress,
          roomNo: row.RentRoomNo,
          tenantName: row.ResidentName,
          tenantPhone: row.ResidentWhatsApp,
          amount: Number(row.PaymentAmount),
          paymentMethod: row.Method,
          periodMonths: row.Period,
          periodUnit: row.PeriodUnit,
          startDate: row.StartDate ? new Date(row.StartDate).toISOString().slice(0, 10) : undefined,
          endDate: row.EndDate ? new Date(row.EndDate).toISOString().slice(0, 10) : undefined
        });
      } else {
        relativePath = await generateReceiptPdf({
          receiptNo: row.ReceiptNo,
          type: 'DP_BOOKING',
          issuedAt: new Date(row.IssuedAt),
          branchName: row.BookingBranchName,
          branchAddress: row.BookingBranchAddress,
          roomNo: row.BookingRoomNo,
          tenantName: row.CandidateName,
          tenantPhone: row.CandidateContact,
          amount: Number(row.DPAmount),
          paymentMethod: 'TRANSFER/CASH'
        });
      }

      // Update PdfPath di database. Trigger audit kuitansi mewajibkan SESSION_CONTEXT aktor,
      // sehingga UPDATE dijalankan di dalam withActorContext (tanpa ini selalu galat 500).
      await withActorContext({ actorId: user.sub, actorType: user.role }, async (tx) => {
        await new mssql.Request(tx)
          .input('id', mssql.UniqueIdentifier, receiptId)
          .input('pdfPath', mssql.NVarChar(mssql.MAX), relativePath)
          .query("UPDATE dbo.kuitansi SET PdfPath = @pdfPath, GenerationStatus = N'DONE' WHERE ReceiptId = @id");
      });
    }

    return getFileStreamFromStorage(relativePath);
  }
}

export const receiptsService = new ReceiptsService();
