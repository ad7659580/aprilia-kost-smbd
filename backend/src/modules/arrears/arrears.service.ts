import { getDbPool, mssql } from '../../core/database/pool';
import { AppError } from '../../core/errors/appError';

export class ArrearsService {
  async getArrears(branchId?: string) {
    const pool = await getDbPool();
    const req = pool.request();

    let sql = `
      SELECT InvoiceId, ResidentId, ResidentName, ResidentWhatsApp, RoomNo,
             BranchId, BranchName, AmountDue, DueDate, OverdueDays, InvoiceStatus
      FROM dbo.v_arrears
      WHERE 1=1
    `;

    if (branchId) {
      req.input('branchId', mssql.UniqueIdentifier, branchId);
      sql += ' AND BranchId = @branchId';
    }

    sql += ' ORDER BY OverdueDays DESC';
    const result = await req.query(sql);
    return result.recordset;
  }

  async getWhatsAppLink(invoiceId: string) {
    const pool = await getDbPool();
    const result = await pool
      .request()
      .input('invoiceId', mssql.UniqueIdentifier, invoiceId)
      .query(`
        SELECT InvoiceId, ResidentName, ResidentWhatsApp, RoomNo, BranchName,
               AmountDue, DueDate, OverdueDays
        FROM dbo.v_arrears
        WHERE InvoiceId = @invoiceId
      `);

    if (result.recordset.length === 0) {
      throw new AppError(404, 'ERR-PAY-01', 'Data tagihan tunggakan tidak ditemukan');
    }

    const row = result.recordset[0];
    let phone = row.ResidentWhatsApp.replace(/\D/g, '');
    if (phone.startsWith('0')) phone = '62' + phone.slice(1);
    else if (!phone.startsWith('62')) phone = '62' + phone;

    const amountStr = Number(row.AmountDue).toLocaleString('id-ID');
    const dueDateStr = new Date(row.DueDate).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
    const message = `Halo ${row.ResidentName}, kami mengingatkan tagihan sewa kamar ${row.RoomNo} di Aprilia Kost (${row.BranchName}) sebesar Rp ${amountStr} telah melewati tanggal jatuh tempo (${dueDateStr}) sebanyak ${row.OverdueDays} hari. Mohon segera melakukan pelunasan sewa melalui portal atau langsung kepada pemilik. Terima kasih.`;

    return {
      phone,
      whatsappUrl: `https://wa.me/${phone}?text=${encodeURIComponent(message)}`,
      message
    };
  }
}

export const arrearsService = new ArrearsService();
