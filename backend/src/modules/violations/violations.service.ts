import { getDbPool, mssql } from '../../core/database/pool';
import { AppError } from '../../core/errors/appError';

export class ViolationsService {
  async listViolationTypes(role: 'SUPER_ADMIN' | 'OWNER' | 'RESIDENT') {
    const pool = await getDbPool();
    const onlyActive = role !== 'SUPER_ADMIN';

    const result = await pool.request().query(`
      SELECT
        ViolationTypeId,
        Name,
        Description,
        FineAmount,
        IsActive,
        CreatedAt,
        CreatedBy
      FROM dbo.jenis_pelanggaran
      ${onlyActive ? 'WHERE IsActive = 1' : ''}
      ORDER BY Name ASC
    `);

    return result.recordset;
  }

  async createViolationType(
    superAdminId: string,
    data: { name: string; description?: string | null; fineAmount: number; isActive?: boolean }
  ) {
    const pool = await getDbPool();

    const dup = await pool
      .request()
      .input('name', mssql.NVarChar(100), data.name)
      .query('SELECT 1 FROM dbo.jenis_pelanggaran WHERE Name = @name');

    if (dup.recordset.length > 0) {
      throw new AppError(409, 'ERR-VIOL-01', 'Nama jenis pelanggaran sudah ada');
    }

    const res = await pool
      .request()
      .input('name', mssql.NVarChar(100), data.name)
      .input('desc', mssql.NVarChar(1000), data.description ?? null)
      .input('fine', mssql.BigInt, data.fineAmount)
      .input('active', mssql.Bit, data.isActive ?? true ? 1 : 0)
      .input('actorId', mssql.UniqueIdentifier, superAdminId)
      .query(`
        INSERT INTO dbo.jenis_pelanggaran (ViolationTypeId, Name, Description, FineAmount, IsActive, CreatedBy)
        OUTPUT inserted.*
        VALUES (NEWID(), @name, @desc, @fine, @active, @actorId)
      `);

    const created = res.recordset[0];

    await pool
      .request()
      .input('actorId', mssql.UniqueIdentifier, superAdminId)
      .input('resId', mssql.UniqueIdentifier, created.ViolationTypeId)
      .input('details', mssql.NVarChar(mssql.MAX), JSON.stringify({ name: created.Name, fineAmount: created.FineAmount }))
      .query(`
        INSERT INTO dbo.audit_logs (AuditId, ActorType, ActorId, EventType, ResourceType, ResourceId, OccurredAt, Result, Details)
        VALUES (NEWID(), N'SUPER_ADMIN', @actorId, N'CREATE_VIOLATION_TYPE', N'jenis_pelanggaran', @resId, SYSDATETIME(), N'SUCCESS', @details)
      `);

    return created;
  }

  async updateViolationType(
    superAdminId: string,
    violationTypeId: string,
    data: { name?: string; description?: string | null; fineAmount?: number; isActive?: boolean }
  ) {
    const pool = await getDbPool();

    const existingRes = await pool
      .request()
      .input('id', mssql.UniqueIdentifier, violationTypeId)
      .query('SELECT * FROM dbo.jenis_pelanggaran WHERE ViolationTypeId = @id');

    if (existingRes.recordset.length === 0) {
      throw new AppError(404, 'ERR-VIOL-02', 'Jenis pelanggaran tidak ditemukan');
    }

    const existing = existingRes.recordset[0];
    const nextName = data.name !== undefined ? data.name : existing.Name;
    const nextDesc = data.description !== undefined ? data.description : existing.Description;
    const nextFine = data.fineAmount !== undefined ? data.fineAmount : existing.FineAmount;
    const nextActive = data.isActive !== undefined ? (data.isActive ? 1 : 0) : existing.IsActive;

    const updatedRes = await pool
      .request()
      .input('id', mssql.UniqueIdentifier, violationTypeId)
      .input('name', mssql.NVarChar(100), nextName)
      .input('desc', mssql.NVarChar(1000), nextDesc)
      .input('fine', mssql.BigInt, nextFine)
      .input('active', mssql.Bit, nextActive)
      .query(`
        UPDATE dbo.jenis_pelanggaran
        SET Name = @name,
            Description = @desc,
            FineAmount = @fine,
            IsActive = @active
        OUTPUT inserted.*
        WHERE ViolationTypeId = @id
      `);

    const updated = updatedRes.recordset[0];

    await pool
      .request()
      .input('actorId', mssql.UniqueIdentifier, superAdminId)
      .input('resId', mssql.UniqueIdentifier, violationTypeId)
      .input('details', mssql.NVarChar(mssql.MAX), JSON.stringify({ fineAmount: nextFine, isActive: Boolean(nextActive) }))
      .query(`
        INSERT INTO dbo.audit_logs (AuditId, ActorType, ActorId, EventType, ResourceType, ResourceId, OccurredAt, Result, Details)
        VALUES (NEWID(), N'SUPER_ADMIN', @actorId, N'UPDATE_VIOLATION_TYPE', N'jenis_pelanggaran', @resId, SYSDATETIME(), N'SUCCESS', @details)
      `);

    return updated;
  }

  async listResidentViolations(filters?: { branchId?: string; residentId?: string; status?: string }) {
    const pool = await getDbPool();
    const req = pool.request();

    let sql = `
      SELECT
        vp.ViolationId,
        vp.ResidentId,
        p.FullName AS ResidentName,
        vp.BranchId,
        c.Name AS BranchName,
        vp.ViolationTypeId,
        jp.Name AS ViolationTypeName,
        vp.OccurredAt,
        vp.FineAmount,
        vp.Notes,
        vp.Status,
        vp.RecordedBy,
        vp.RecordedByActorType
      FROM dbo.pelanggaran_penghuni vp
      JOIN dbo.penghuni p ON p.ResidentId = vp.ResidentId
      JOIN dbo.cabang c ON c.BranchId = vp.BranchId
      JOIN dbo.jenis_pelanggaran jp ON jp.ViolationTypeId = vp.ViolationTypeId
      WHERE 1=1
    `;

    if (filters?.branchId) {
      req.input('branchId', mssql.UniqueIdentifier, filters.branchId);
      sql += ' AND vp.BranchId = @branchId';
    }
    if (filters?.residentId) {
      req.input('residentId', mssql.UniqueIdentifier, filters.residentId);
      sql += ' AND vp.ResidentId = @residentId';
    }
    if (filters?.status) {
      req.input('status', mssql.NVarChar(20), filters.status);
      sql += ' AND vp.Status = @status';
    }

    sql += ' ORDER BY vp.OccurredAt DESC';
    const result = await req.query(sql);
    return result.recordset;
  }

  async recordViolation(
    actorId: string,
    actorType: 'OWNER' | 'SUPER_ADMIN',
    data: {
      residentId: string;
      branchId: string;
      violationTypeId: string;
      occurredAt?: string;
      notes?: string | null;
    }
  ) {
    const pool = await getDbPool();

    const typeRes = await pool
      .request()
      .input('typeId', mssql.UniqueIdentifier, data.violationTypeId)
      .query('SELECT FineAmount, IsActive FROM dbo.jenis_pelanggaran WHERE ViolationTypeId = @typeId');

    if (typeRes.recordset.length === 0 || !typeRes.recordset[0].IsActive) {
      throw new AppError(404, 'ERR-VIOL-03', 'Jenis pelanggaran tidak ditemukan atau nonaktif');
    }

    const resCheck = await pool
      .request()
      .input('residentId', mssql.UniqueIdentifier, data.residentId)
      .query('SELECT 1 FROM dbo.penghuni WHERE ResidentId = @residentId');

    if (resCheck.recordset.length === 0) {
      throw new AppError(404, 'ERR-RES-01', 'Penghuni tidak ditemukan');
    }

    const branchCheck = await pool
      .request()
      .input('branchId', mssql.UniqueIdentifier, data.branchId)
      .query('SELECT 1 FROM dbo.cabang WHERE BranchId = @branchId');

    if (branchCheck.recordset.length === 0) {
      throw new AppError(404, 'ERR-BRN-01', 'Cabang tidak ditemukan');
    }

    const fineAmount = Number(typeRes.recordset[0].FineAmount);

    const insertRes = await pool
      .request()
      .input('residentId', mssql.UniqueIdentifier, data.residentId)
      .input('branchId', mssql.UniqueIdentifier, data.branchId)
      .input('typeId', mssql.UniqueIdentifier, data.violationTypeId)
      .input('occurredAt', mssql.DateTime2, data.occurredAt ? new Date(data.occurredAt) : new Date())
      .input('fineAmount', mssql.BigInt, fineAmount)
      .input('notes', mssql.NVarChar(1500), data.notes ?? null)
      .input('recordedBy', mssql.UniqueIdentifier, actorId)
      .input('actorType', mssql.NVarChar(20), actorType)
      .query(`
        INSERT INTO dbo.pelanggaran_penghuni
          (ViolationId, ResidentId, BranchId, ViolationTypeId, OccurredAt, FineAmount, Notes, Status, RecordedBy, RecordedByActorType)
        OUTPUT inserted.*
        VALUES (NEWID(), @residentId, @branchId, @typeId, @occurredAt, @fineAmount, @notes, N'DICATAT', @recordedBy, @actorType)
      `);

    const created = insertRes.recordset[0];

    await pool
      .request()
      .input('actorType', mssql.NVarChar(20), actorType)
      .input('actorId', mssql.UniqueIdentifier, actorId)
      .input('resId', mssql.UniqueIdentifier, created.ViolationId)
      .input('details', mssql.NVarChar(mssql.MAX), JSON.stringify({ residentId: data.residentId, fineAmount }))
      .query(`
        INSERT INTO dbo.audit_logs (AuditId, ActorType, ActorId, EventType, ResourceType, ResourceId, OccurredAt, Result, Details)
        VALUES (NEWID(), @actorType, @actorId, N'RECORD_VIOLATION', N'pelanggaran_penghuni', @resId, SYSDATETIME(), N'SUCCESS', @details)
      `);

    return created;
  }

  async updateViolationStatus(
    actorId: string,
    actorType: 'OWNER' | 'SUPER_ADMIN',
    violationId: string,
    status: 'DICATAT' | 'DIBAYAR' | 'DIBATALKAN',
    notes?: string | null
  ) {
    const pool = await getDbPool();

    const existing = await pool
      .request()
      .input('id', mssql.UniqueIdentifier, violationId)
      .query('SELECT * FROM dbo.pelanggaran_penghuni WHERE ViolationId = @id');

    if (existing.recordset.length === 0) {
      throw new AppError(404, 'ERR-VIOL-04', 'Data pelanggaran penghuni tidak ditemukan');
    }

    const updatedRes = await pool
      .request()
      .input('id', mssql.UniqueIdentifier, violationId)
      .input('status', mssql.NVarChar(20), status)
      .input('notes', mssql.NVarChar(1500), notes !== undefined ? notes : existing.recordset[0].Notes)
      .query(`
        UPDATE dbo.pelanggaran_penghuni
        SET Status = @status,
            Notes = @notes
        OUTPUT inserted.*
        WHERE ViolationId = @id
      `);

    await pool
      .request()
      .input('actorType', mssql.NVarChar(20), actorType)
      .input('actorId', mssql.UniqueIdentifier, actorId)
      .input('resId', mssql.UniqueIdentifier, violationId)
      .input('details', mssql.NVarChar(mssql.MAX), JSON.stringify({ oldStatus: existing.recordset[0].Status, newStatus: status }))
      .query(`
        INSERT INTO dbo.audit_logs (AuditId, ActorType, ActorId, EventType, ResourceType, ResourceId, OccurredAt, Result, Details)
        VALUES (NEWID(), @actorType, @actorId, N'UPDATE_VIOLATION_STATUS', N'pelanggaran_penghuni', @resId, SYSDATETIME(), N'SUCCESS', @details)
      `);

    return updatedRes.recordset[0];
  }
}

export const violationsService = new ViolationsService();
