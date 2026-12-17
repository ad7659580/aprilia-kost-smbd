import crypto from 'crypto';
import { getDbPool, mssql } from '../../core/database/pool';
import { withActorContext } from '../../core/database/sessionContext';
import { encryptPin, decryptPin } from '../../core/security/cryptoPin';
import { mapProcedureResult } from '../../core/errors/resultCodeMapper';
import { AppError } from '../../core/errors/appError';
import { generateUniqueResidentPin, assertResidentPinAvailable } from '../../core/security/residentPin';

export class ResidentsService {
  async getAllResidents(filters?: { active?: boolean; search?: string }) {
    const pool = await getDbPool();
    const req = pool.request();

    let sql = `
      SELECT p.ResidentId, p.FullName, p.Gender, p.WhatsApp, p.Active,
             ci.CheckInId, ci.StartDate, ci.EndDate, ci.Period, ci.PeriodUnit, ci.ContinuationStatus,
             k.RoomId, k.RoomNo, c.BranchId, c.Name AS BranchName,
             co.CheckOutId, co.CheckOutDate
      FROM dbo.penghuni p
      LEFT JOIN dbo.check_ins ci ON ci.ResidentId = p.ResidentId
      LEFT JOIN dbo.kamar k ON k.RoomId = ci.RoomId
      LEFT JOIN dbo.cabang c ON c.BranchId = k.BranchId
      LEFT JOIN dbo.check_outs co ON co.CheckInId = ci.CheckInId
      WHERE 1=1
    `;

    if (filters?.active !== undefined) {
      req.input('active', mssql.Bit, filters.active ? 1 : 0);
      sql += ' AND p.Active = @active';
    }

    if (filters?.search) {
      req.input('search', mssql.NVarChar(100), `%${filters.search}%`);
      sql += ' AND (p.FullName LIKE @search OR k.RoomNo LIKE @search OR p.WhatsApp LIKE @search)';
    }

    sql += ' ORDER BY p.Active DESC, p.FullName ASC';
    const result = await req.query(sql);
    return result.recordset;
  }

  async checkinDirect(ownerId: string, data: {
    fullName: string;
    gender: 'PUTRA' | 'PUTRI';
    whatsapp: string;
    roomId: string;
    startDate: string;
    period: number;
    periodUnit?: string;
  }, actorType: 'OWNER' | 'SUPER_ADMIN' = 'OWNER') {
    // Generate PIN 6 digit angka
    // PIN unik di antara penghuni aktif bernomor kamar sama (lintas cabang).
    const plainPin = await generateUniqueResidentPin({ roomId: data.roomId }); const encryptedPin = encryptPin(plainPin);

    return withActorContext({ actorId: ownerId, actorType }, async (tx) => {
      const req = new mssql.Request(tx);

      req.input('p_actor_id', mssql.Char(36), ownerId);
      req.input('p_actor_type', mssql.VarChar(20), actorType);
      req.input('p_full_name', mssql.NVarChar(100), data.fullName);
      req.input('p_gender', mssql.VarChar(10), data.gender);
      req.input('p_whatsapp', mssql.NVarChar(15), data.whatsapp);
      req.input('p_room_id', mssql.Char(36), data.roomId);
      req.input('p_start_date', mssql.Date, data.startDate);
      req.input('p_period_months', mssql.SmallInt, data.period);
      req.input('p_period_unit', mssql.NVarChar(6), data.periodUnit ?? 'BULAN');
      req.input('p_pin_encrypted', mssql.NVarChar(mssql.MAX), encryptedPin);

      req.output('p_result', mssql.VarChar(30));
      req.output('p_resident_id', mssql.Char(36));
      req.output('p_checkin_id', mssql.Char(36));
      req.output('p_invoice_id', mssql.Char(36));

      const result = await req.execute('dbo.sp_checkin_resident');
      const resultCode = result.output.p_result;

      if (resultCode !== 'SUCCESS') {
        mapProcedureResult(resultCode);
      }

      return {
        residentId: result.output.p_resident_id,
        checkinId: result.output.p_checkin_id,
        invoiceId: result.output.p_invoice_id,
        pin: plainPin // Ditampilkan sekali kepada pemilik saat berhasil
      };
    });
  }

  async checkoutResident(ownerId: string, residentId: string, checkoutDate: string, actorType: 'OWNER' | 'SUPER_ADMIN' = 'OWNER') {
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
      throw new AppError(409, 'ERR-OCC-02', 'Penghuni sudah melakukan check-out sebelumnya');
    }

    // Dapatkan CheckInId aktif
    const checkinQuery = await pool
      .request()
      .input('residentId', mssql.UniqueIdentifier, residentId)
      .query(`
        SELECT TOP 1 ci.CheckInId
        FROM dbo.check_ins ci
        WHERE ci.ResidentId = @residentId
          AND NOT EXISTS (
            SELECT 1 FROM dbo.check_outs co WHERE co.CheckInId = ci.CheckInId
          )
        ORDER BY ci.StartDate DESC
      `);

    if (checkinQuery.recordset.length === 0) {
      throw new AppError(404, 'ERR-CHK-01', 'Penghuni tidak memiliki sewa kamar aktif');
    }

    const checkInId = checkinQuery.recordset[0].CheckInId;

    return withActorContext({ actorId: ownerId, actorType }, async (tx) => {
      // Check-out hanya boleh bila seluruh kewajiban pembayaran penghuni selesai.
      // Ditolak jika masih ada (pada semua sewa penghuni ini):
      //  - tagihan berstatus selain LUNAS (BELUM_DIBAYAR, TUNGGAK,
      //    MENUNGGU_VERIFIKASI), baik sudah maupun belum jatuh tempo;
      //  - pembayaran yang masih MENUNGGU verifikasi;
      //  - denda pelanggaran yang masih DICATAT (belum dibayar/dibatalkan).
      // Dicek di dalam transaksi yang sama, sebelum sp_checkout_resident.
      const obligationCheck = await new mssql.Request(tx)
        .input('residentId', mssql.UniqueIdentifier, residentId)
        .query(`
          SELECT
            (SELECT COUNT(*)
               FROM dbo.tagihan t
               INNER JOIN dbo.check_ins ci ON ci.CheckInId = t.CheckInId
              WHERE ci.ResidentId = @residentId
                AND t.Status <> N'LUNAS') AS OpenInvoices,
            (SELECT COUNT(*)
               FROM dbo.pembayaran pb
               INNER JOIN dbo.tagihan t ON t.InvoiceId = pb.InvoiceId
               INNER JOIN dbo.check_ins ci ON ci.CheckInId = t.CheckInId
              WHERE ci.ResidentId = @residentId
                AND pb.VerificationStatus = N'MENUNGGU') AS PendingPayments,
            (SELECT COUNT(*)
               FROM dbo.pelanggaran_penghuni pp
              WHERE pp.ResidentId = @residentId
                AND pp.Status = N'DICATAT'
                AND pp.FineAmount > 0) AS UnpaidFines
        `);

      const { OpenInvoices, PendingPayments, UnpaidFines } = obligationCheck.recordset[0];
      if (Number(OpenInvoices) > 0 || Number(PendingPayments) > 0 || Number(UnpaidFines) > 0) {
        throw new AppError(
          409,
          'ERR-CHK-04',
          'Check-out ditolak: penghuni masih memiliki tagihan atau pembayaran yang belum diselesaikan. Selesaikan seluruh kewajiban pembayaran terlebih dahulu.'
        );
      }

      const req = new mssql.Request(tx);
      req.input('p_checkin_id', mssql.Char(36), checkInId);
      req.input('p_checkout_date', mssql.Date, checkoutDate);
      req.input('p_actor_id', mssql.Char(36), ownerId);
      req.input('p_actor_type', mssql.VarChar(20), actorType);
      req.output('p_result', mssql.VarChar(30));

      const result = await req.execute('dbo.sp_checkout_resident');
      const resultCode = result.output.p_result;

      if (resultCode !== 'SUCCESS') {
        mapProcedureResult(resultCode);
      }

      return { success: true, message: 'Check-out berhasil dicatat' };
    });
  }

  async revealPin(ownerId: string, residentId: string, actorType: 'OWNER' | 'SUPER_ADMIN' = 'OWNER') {
    const pool = await getDbPool();

    const res = await pool
      .request()
      .input('residentId', mssql.UniqueIdentifier, residentId)
      .query(`
        SELECT ResidentId, FullName, PinEncrypted, Active
        FROM dbo.penghuni
        WHERE ResidentId = @residentId
      `);

    if (res.recordset.length === 0) {
      throw new AppError(404, 'ERR-AUTH-02', 'Penghuni tidak ditemukan');
    }

    const resident = res.recordset[0];

    if (!resident.Active) {
      throw new AppError(
        409,
        'ERR-OCC-02',
        'PIN penghuni yang sudah check-out tidak dapat diakses'
      );
    }

    let plainPin: string;
    try {
      plainPin = decryptPin(resident.PinEncrypted);
    } catch {
      throw new AppError(
        422,
        'ERR-PIN-01',
        'PIN penghuni perlu dipulihkan. Gunakan fitur Reset PIN untuk membuat PIN baru.'
      );
    }

    // Catat pembacaan PIN ke audit log sesuai aturan PRD
    await pool
      .request()
      .input('auditId', mssql.UniqueIdentifier, crypto.randomUUID())
      .input('actorType', mssql.NVarChar(20), actorType)
      .input('ownerId', mssql.UniqueIdentifier, ownerId)
      .input('residentId', mssql.UniqueIdentifier, residentId)
      .input('details', mssql.NVarChar(mssql.MAX), JSON.stringify({ action: 'REVEAL_PIN', residentName: resident.FullName }))
      .query(`
        INSERT INTO dbo.audit_logs (AuditId, ActorType, ActorId, EventType, ResourceType, ResourceId, OccurredAt, Result, Details)
        VALUES (@auditId, @actorType, @ownerId, N'VIEW_PIN', N'penghuni', @residentId, SYSDATETIME(), N'SUCCESS', @details)
      `);

    return {
      residentId: resident.ResidentId,
      fullName: resident.FullName,
      pin: plainPin
    };
  }

  async updatePin(ownerId: string, residentId: string, newPin?: string, actorType: 'OWNER' | 'SUPER_ADMIN' = 'OWNER') {
    const pool = await getDbPool();

    const res = await pool
      .request()
      .input('residentId', mssql.UniqueIdentifier, residentId)
      .query(`
        SELECT ResidentId, FullName, Active
        FROM dbo.penghuni
        WHERE ResidentId = @residentId
      `);

    if (res.recordset.length === 0) {
      throw new AppError(404, 'ERR-AUTH-02', 'Penghuni tidak ditemukan');
    }

    const resident = res.recordset[0];

    if (!resident.Active) {
      throw new AppError(
        409,
        'ERR-OCC-02',
        'PIN penghuni yang sudah check-out tidak dapat diperbarui'
      );
    }

    if (newPin) {
      await assertResidentPinAvailable(residentId, newPin);
    }
    const plainPin = newPin ?? await generateUniqueResidentPin({ residentId }); const encryptedPin = encryptPin(plainPin);

    await pool
      .request()
      .input('residentId', mssql.UniqueIdentifier, residentId)
      .input('pin', mssql.NVarChar(mssql.MAX), encryptedPin)
      .query(`
        UPDATE dbo.penghuni
        SET PinEncrypted = @pin,
            LockOutFields = NULL
        WHERE ResidentId = @residentId
      `);

    // Catat perubahan PIN ke audit log sesuai aturan PRD
    await pool
      .request()
      .input('auditId', mssql.UniqueIdentifier, crypto.randomUUID())
      .input('actorType', mssql.NVarChar(20), actorType)
      .input('ownerId', mssql.UniqueIdentifier, ownerId)
      .input('residentId', mssql.UniqueIdentifier, residentId)
      .input('details', mssql.NVarChar(mssql.MAX), JSON.stringify({ action: 'UPDATE_PIN', residentName: resident.FullName }))
      .query(`
        INSERT INTO dbo.audit_logs (AuditId, ActorType, ActorId, EventType, ResourceType, ResourceId, OccurredAt, Result, Details)
        VALUES (@auditId, @actorType, @ownerId, N'UPDATE_PIN', N'penghuni', @residentId, SYSDATETIME(), N'SUCCESS', @details)
      `);

    return {
      residentId: resident.ResidentId,
      fullName: resident.FullName,
      pin: plainPin
    };
  }
}

export const residentsService = new ResidentsService();
