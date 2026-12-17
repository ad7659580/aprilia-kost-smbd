import { getDbPool, mssql } from '../../core/database/pool';
import { withActorContext } from '../../core/database/sessionContext';
import { mapProcedureResult } from '../../core/errors/resultCodeMapper';
import { AppError } from '../../core/errors/appError';

export class ContinuationsService {
  async getContinuationsDue(branchId?: string) {
    const pool = await getDbPool();
    const req = pool.request();

    let sql = `
      SELECT ResidentId, ResidentName, ResidentWhatsApp, RoomNo, BranchId, BranchName,
             CheckInId, EndDate, ContinuationStatus, ConfirmationDays, ReminderDays,
             ReminderDue, DecisionOverdue
      FROM dbo.v_continuation_due
      WHERE 1=1
    `;

    if (branchId) {
      req.input('branchId', mssql.UniqueIdentifier, branchId);
      sql += ' AND BranchId = @branchId';
    }

    sql += ' ORDER BY EndDate ASC';
    const result = await req.query(sql);
    return result.recordset;
  }

  async setContinuationStatus(
    ownerId: string,
    residentId: string,
    status: 'LANJUT' | 'TIDAK_LANJUT' | 'BELUM_MENJAWAB',
    nextPeriodMonths?: number,
    actorType: 'OWNER' | 'SUPER_ADMIN' = 'OWNER',
    nextPeriodUnit?: string
  ) {
    const pool = await getDbPool();

    const residentCheck = await pool
      .request()
      .input('residentId', mssql.UniqueIdentifier, residentId)
      .query('SELECT ResidentId, Active FROM dbo.penghuni WHERE ResidentId = @residentId');

    if (residentCheck.recordset.length === 0) {
      throw new AppError(404, 'ERR-AUTH-02', 'Data penghuni tidak ditemukan');
    }

    const resident = residentCheck.recordset[0];
    if (resident.Active === false || resident.Active === 0) {
      throw new AppError(409, 'ERR-OCC-02', 'Penghuni sudah melakukan check-out dan tidak aktif');
    }

    // Dapatkan checkin aktif penghuni
    const checkinRes = await pool
      .request()
      .input('residentId', mssql.UniqueIdentifier, residentId)
      .query(`
        SELECT TOP 1 CheckInId
        FROM dbo.check_ins
        WHERE ResidentId = @residentId
          AND NOT EXISTS (SELECT 1 FROM dbo.check_outs WHERE CheckInId = dbo.check_ins.CheckInId)
        ORDER BY StartDate DESC
      `);

    if (checkinRes.recordset.length === 0) {
      throw new AppError(404, 'ERR-CHK-01', 'Penghuni tidak memiliki sewa aktif');
    }

    const checkInId = checkinRes.recordset[0].CheckInId;

    return withActorContext({ actorId: ownerId, actorType }, async (tx) => {
      const req = new mssql.Request(tx);
      req.input('p_checkin_id', mssql.VarChar(50), checkInId);
      req.input('p_status', mssql.VarChar(20), status);
      req.input('p_next_period_months', mssql.SmallInt, nextPeriodMonths || 3);
      req.input('p_next_period_unit', mssql.NVarChar(6), nextPeriodUnit || 'BULAN');
      req.input('p_actor_id', mssql.Char(36), ownerId);
      req.input('p_actor_type', mssql.VarChar(20), actorType);
      req.output('p_result', mssql.VarChar(30));
      req.output('p_invoice_id', mssql.Char(36));

      const result = await req.execute('dbo.sp_set_continuation_status');
      const resultCode = result.output.p_result;

      if (resultCode !== 'SUCCESS') {
        mapProcedureResult(resultCode);
      }

      return {
        status,
        invoiceId: result.output.p_invoice_id,
        message: status === 'LANJUT' ? 'Status kelanjutan diubah menjadi LANJUT dan tagihan perpanjangan diterbitkan' : 'Status kelanjutan berhasil diperbarui'
      };
    });
  }

  async getWhatsAppLink(residentId: string) {
    const pool = await getDbPool();
    const result = await pool
      .request()
      .input('residentId', mssql.UniqueIdentifier, residentId)
      .query(`
        SELECT TOP 1 p.FullName, p.WhatsApp, k.RoomNo, c.Name AS BranchName, ci.EndDate
        FROM dbo.penghuni p
        JOIN dbo.check_ins ci ON ci.ResidentId = p.ResidentId
        JOIN dbo.kamar k ON k.RoomId = ci.RoomId
        JOIN dbo.cabang c ON c.BranchId = k.BranchId
        WHERE p.ResidentId = @residentId
          AND NOT EXISTS (SELECT 1 FROM dbo.check_outs WHERE CheckInId = ci.CheckInId)
        ORDER BY ci.StartDate DESC
      `);

    if (result.recordset.length === 0) {
      throw new AppError(404, 'ERR-CHK-01', 'Data penghuni aktif tidak ditemukan');
    }

    const row = result.recordset[0];
    let phone = row.WhatsApp.replace(/\D/g, '');
    if (phone.startsWith('0')) phone = '62' + phone.slice(1);
    else if (!phone.startsWith('62')) phone = '62' + phone;

    const endDateStr = new Date(row.EndDate).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
    const message = `Halo ${row.FullName}, masa sewa kamar ${row.RoomNo} di Aprilia Kost (${row.BranchName}) akan berakhir pada tanggal ${endDateStr}. Mohon konfirmasi apakah Anda akan melanjutkan sewa untuk periode berikutnya. Terima kasih.`;

    return {
      phone,
      whatsappUrl: `https://wa.me/${phone}?text=${encodeURIComponent(message)}`,
      message
    };
  }
}

export const continuationsService = new ContinuationsService();
