import { getDbPool, mssql } from '../../core/database/pool';
import { AppError } from '../../core/errors/appError';

export class InvoicesService {
  async getAllInvoices(filters?: { status?: string; branchId?: string; checkInId?: string; residentId?: string }) {
    const pool = await getDbPool();
    const req = pool.request();

    let sql = `
      SELECT t.InvoiceId, t.CheckInId, t.StartDate, t.EndDate, t.TotalAmount, t.Period, t.PeriodUnit,
             t.DPApplied, (t.TotalAmount - t.DPApplied) AS AmountDue, t.DueDate, t.Status,
             p.ResidentId, p.FullName AS ResidentName, p.WhatsApp AS ResidentWhatsApp,
             k.RoomId, k.RoomNo, c.BranchId, c.Name AS BranchName
      FROM dbo.tagihan t
      JOIN dbo.check_ins ci ON ci.CheckInId = t.CheckInId
      JOIN dbo.penghuni p ON p.ResidentId = ci.ResidentId
      JOIN dbo.kamar k ON k.RoomId = ci.RoomId
      JOIN dbo.cabang c ON c.BranchId = k.BranchId
      WHERE 1=1
    `;

    if (filters?.residentId) {
      req.input('residentId', mssql.UniqueIdentifier, filters.residentId);
      sql += ' AND p.ResidentId = @residentId';
    }
    if (filters?.status) {
      req.input('status', mssql.NVarChar(20), filters.status);
      sql += ' AND t.Status = @status';
    }
    if (filters?.branchId) {
      req.input('branchId', mssql.UniqueIdentifier, filters.branchId);
      sql += ' AND c.BranchId = @branchId';
    }
    if (filters?.checkInId) {
      req.input('checkInId', mssql.UniqueIdentifier, filters.checkInId);
      sql += ' AND t.CheckInId = @checkInId';
    }

    sql += ' ORDER BY t.DueDate DESC';
    const result = await req.query(sql);
    return result.recordset;
  }

  async getInvoiceById(id: string) {
    const pool = await getDbPool();
    const result = await pool
      .request()
      .input('id', mssql.UniqueIdentifier, id)
      .query(`
        SELECT t.InvoiceId, t.CheckInId, t.StartDate, t.EndDate, t.TotalAmount, t.Period, t.PeriodUnit,
                t.DPApplied, (t.TotalAmount - t.DPApplied) AS AmountDue, t.DueDate, t.Status,
                p.ResidentId, p.FullName AS ResidentName, p.WhatsApp AS ResidentWhatsApp,
                k.RoomId, k.RoomNo, c.BranchId, c.Name AS BranchName
        FROM dbo.tagihan t
        JOIN dbo.check_ins ci ON ci.CheckInId = t.CheckInId
        JOIN dbo.penghuni p ON p.ResidentId = ci.ResidentId
        JOIN dbo.kamar k ON k.RoomId = ci.RoomId
        JOIN dbo.cabang c ON c.BranchId = k.BranchId
        WHERE t.InvoiceId = @id
      `);

    if (result.recordset.length === 0) {
      throw new AppError(404, 'ERR-PAY-01', 'Tagihan tidak ditemukan');
    }
    return result.recordset[0];
  }
}

export const invoicesService = new InvoicesService();
