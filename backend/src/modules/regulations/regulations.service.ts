import { getDbPool, mssql } from '../../core/database/pool';
import { AppError } from '../../core/errors/appError';

export class RegulationsService {
  async listRegulations(role: 'SUPER_ADMIN' | 'OWNER' | 'RESIDENT') {
    const pool = await getDbPool();
    const onlyActive = role !== 'SUPER_ADMIN';

    const result = await pool.request().query(`
      SELECT
        RegulationId,
        RegulationKey,
        RegulationValue,
        Description,
        IsActive,
        EffectiveAt,
        UpdatedAt,
        UpdatedBy
      FROM dbo.regulasi_global
      ${onlyActive ? 'WHERE IsActive = 1' : ''}
      ORDER BY RegulationKey ASC
    `);

    return result.recordset;
  }

  async createRegulation(
    superAdminId: string,
    data: { regulationKey: string; regulationValue: string; description?: string | null; isActive?: boolean; effectiveAt?: string }
  ) {
    const pool = await getDbPool();

    const dup = await pool
      .request()
      .input('key', mssql.NVarChar(100), data.regulationKey)
      .query('SELECT 1 FROM dbo.regulasi_global WHERE RegulationKey = @key');

    if (dup.recordset.length > 0) {
      throw new AppError(409, 'ERR-REG-01', 'Kunci peraturan global sudah digunakan');
    }

    const res = await pool
      .request()
      .input('key', mssql.NVarChar(100), data.regulationKey)
      .input('val', mssql.NVarChar(mssql.MAX), data.regulationValue)
      .input('desc', mssql.NVarChar(1000), data.description ?? null)
      .input('active', mssql.Bit, data.isActive ?? true ? 1 : 0)
      .input('actorId', mssql.UniqueIdentifier, superAdminId)
      .input('eff', mssql.NVarChar(10), data.effectiveAt ?? null)
      .query(`
        INSERT INTO dbo.regulasi_global (RegulationId, RegulationKey, RegulationValue, Description, IsActive, EffectiveAt, UpdatedBy)
        OUTPUT inserted.*
        VALUES (NEWID(), @key, @val, @desc, @active,
                COALESCE(CAST(@eff AS DATETIME2(3)), SYSUTCDATETIME()), @actorId)
      `);

    const created = res.recordset[0];

    await pool
      .request()
      .input('actorId', mssql.UniqueIdentifier, superAdminId)
      .input('resId', mssql.UniqueIdentifier, created.RegulationId)
      .input('details', mssql.NVarChar(mssql.MAX), JSON.stringify({ regulationKey: created.RegulationKey }))
      .query(`
        INSERT INTO dbo.audit_logs (AuditId, ActorType, ActorId, EventType, ResourceType, ResourceId, OccurredAt, Result, Details)
        VALUES (NEWID(), N'SUPER_ADMIN', @actorId, N'CREATE_REGULATION', N'regulasi_global', @resId, SYSDATETIME(), N'SUCCESS', @details)
      `);

    return created;
  }

  async updateRegulation(
    superAdminId: string,
    regulationId: string,
    data: {
      regulationKey?: string
      regulationValue?: string
      description?: string | null
      isActive?: boolean
      effectiveAt?: string
    }
  ) {
    const pool = await getDbPool();

    const existingRes = await pool
      .request()
      .input('id', mssql.UniqueIdentifier, regulationId)
      .query('SELECT * FROM dbo.regulasi_global WHERE RegulationId = @id');

    if (existingRes.recordset.length === 0) {
      throw new AppError(404, 'ERR-REG-02', 'Peraturan global tidak ditemukan');
    }

    const existing = existingRes.recordset[0];

    // Kunci harus tetap unik (UQ_regulasi_global_Key).
    if (data.regulationKey !== undefined && data.regulationKey !== existing.RegulationKey) {
      const dup = await pool
        .request()
        .input('key', mssql.NVarChar(100), data.regulationKey)
        .input('id', mssql.UniqueIdentifier, regulationId)
        .query('SELECT 1 FROM dbo.regulasi_global WHERE RegulationKey = @key AND RegulationId <> @id');
      if (dup.recordset.length > 0) {
        throw new AppError(409, 'ERR-REG-01', 'Kunci peraturan global sudah digunakan');
      }
    }
    const nextKey = data.regulationKey !== undefined ? data.regulationKey : existing.RegulationKey;
    const nextValue = data.regulationValue !== undefined ? data.regulationValue : existing.RegulationValue;
    const nextDesc = data.description !== undefined ? data.description : existing.Description;
    const nextActive = data.isActive !== undefined ? (data.isActive ? 1 : 0) : existing.IsActive;

    const updatedRes = await pool
      .request()
      .input('id', mssql.UniqueIdentifier, regulationId)
      .input('key', mssql.NVarChar(100), nextKey)
      .input('eff', mssql.NVarChar(10), data.effectiveAt ?? null)
      .input('val', mssql.NVarChar(mssql.MAX), nextValue)
      .input('desc', mssql.NVarChar(1000), nextDesc)
      .input('active', mssql.Bit, nextActive)
      .input('actorId', mssql.UniqueIdentifier, superAdminId)
      .query(`
        UPDATE dbo.regulasi_global
        SET RegulationKey = @key,
            RegulationValue = @val,
            EffectiveAt = COALESCE(CAST(@eff AS DATETIME2(3)), EffectiveAt),
            Description = @desc,
            IsActive = @active,
            UpdatedAt = SYSUTCDATETIME(),
            UpdatedBy = @actorId
        OUTPUT inserted.*
        WHERE RegulationId = @id
      `);

    const updated = updatedRes.recordset[0];

    await pool
      .request()
      .input('actorId', mssql.UniqueIdentifier, superAdminId)
      .input('resId', mssql.UniqueIdentifier, regulationId)
      .input('details', mssql.NVarChar(mssql.MAX), JSON.stringify({
        isActive: Boolean(nextActive),
        regulationKey: nextKey,
        previousKey: nextKey !== existing.RegulationKey ? existing.RegulationKey : undefined,
        effectiveAt: data.effectiveAt,
      }))
      .query(`
        INSERT INTO dbo.audit_logs (AuditId, ActorType, ActorId, EventType, ResourceType, ResourceId, OccurredAt, Result, Details)
        VALUES (NEWID(), N'SUPER_ADMIN', @actorId, N'UPDATE_REGULATION', N'regulasi_global', @resId, SYSDATETIME(), N'SUCCESS', @details)
      `);

    return updated;
  }
}

export const regulationsService = new RegulationsService();
