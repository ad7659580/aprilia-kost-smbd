import crypto from 'crypto';
import { getDbPool, mssql } from '../../core/database/pool';
import { withActorContext } from '../../core/database/sessionContext';
import { hashPassword } from '../../core/security/password';
import { AppError } from '../../core/errors/appError';

export class OwnersService {
  async listOwners() {
    const pool = await getDbPool();
    const result = await pool.request().query(`
      SELECT
        OwnerId,
        Username,
        FullName,
        Active,
        LockOutFields
      FROM dbo.akun_pemilik
      ORDER BY Username ASC
    `);
    return result.recordset;
  }

  async createOwner(
    superAdminId: string,
    data: { username: string; fullName: string; password: string }
  ) {
    const pool = await getDbPool();

    const dup = await pool
      .request()
      .input('username', mssql.NVarChar(50), data.username)
      .query('SELECT 1 FROM dbo.akun_pemilik WHERE Username = @username');

    if (dup.recordset.length > 0) {
      throw new AppError(409, 'ERR-OWN-01', 'Username owner sudah digunakan');
    }

    // Schema memiliki UX_aktor_sistem_OneOwner (maksimal 1 akun owner)
    const oneOwner = await pool
      .request()
      .query("SELECT 1 FROM dbo.aktor_sistem WHERE ActorType = N'OWNER'");

    if (oneOwner.recordset.length > 0) {
      throw new AppError(
        409,
        'ERR-OWN-02',
        'Kebijakan sistem membatasi maksimal satu akun OWNER terdaftar. Gunakan fitur edit atau reset password pada akun yang ada.'
      );
    }

    const passwordHash = await hashPassword(data.password);
    const ownerId = crypto.randomUUID();

    return withActorContext({ actorId: superAdminId, actorType: 'SUPER_ADMIN' }, async (tx) => {
      await new mssql.Request(tx)
        .input('actorId', mssql.UniqueIdentifier, ownerId)
        .query("INSERT INTO dbo.aktor_sistem (ActorId, ActorType) VALUES (@actorId, N'OWNER')");

      const res = await new mssql.Request(tx)
        .input('ownerId', mssql.UniqueIdentifier, ownerId)
        .input('username', mssql.NVarChar(50), data.username)
        .input('passwordHash', mssql.NVarChar(mssql.MAX), passwordHash)
        .input('fullName', mssql.NVarChar(100), data.fullName)
        .query(`
          INSERT INTO dbo.akun_pemilik (OwnerId, Username, PasswordHash, FullName, LockOutFields, Active)
          OUTPUT inserted.OwnerId, inserted.Username, inserted.FullName, inserted.Active
          VALUES (@ownerId, @username, @passwordHash, @fullName, N'{"failed_count":0,"locked_until":null}', 1)
        `);

      await new mssql.Request(tx)
        .input('actorId', mssql.UniqueIdentifier, superAdminId)
        .input('resId', mssql.UniqueIdentifier, ownerId)
        .input('details', mssql.NVarChar(mssql.MAX), JSON.stringify({ username: data.username }))
        .query(`
          INSERT INTO dbo.audit_logs (AuditId, ActorType, ActorId, EventType, ResourceType, ResourceId, OccurredAt, Result, Details)
          VALUES (NEWID(), N'SUPER_ADMIN', @actorId, N'CREATE_OWNER_ACCOUNT', N'akun_pemilik', @resId, SYSDATETIME(), N'SUCCESS', @details)
        `);

      return res.recordset[0];
    });
  }

  async updateOwner(
    superAdminId: string,
    ownerId: string,
    data: { username?: string; fullName?: string; active?: boolean }
  ) {
    const pool = await getDbPool();

    const existingRes = await pool
      .request()
      .input('id', mssql.UniqueIdentifier, ownerId)
      .query('SELECT OwnerId, Username, FullName, Active FROM dbo.akun_pemilik WHERE OwnerId = @id');

    if (existingRes.recordset.length === 0) {
      throw new AppError(404, 'ERR-OWN-03', 'Akun owner tidak ditemukan');
    }

    const existing = existingRes.recordset[0];
    const nextUsername = data.username ?? existing.Username;
    const nextFullName = data.fullName ?? existing.FullName;
    const nextActive = data.active !== undefined ? (data.active ? 1 : 0) : existing.Active;

    return withActorContext({ actorId: superAdminId, actorType: 'SUPER_ADMIN' }, async (tx) => {
      // dbo.akun_pemilik memiliki trigger (trg_audit_owner_login), sehingga
      // UPDATE tidak boleh memakai OUTPUT tanpa INTO (SQL Server error 334).
      // Ambil hasil update melalui SELECT di transaksi yang sama.
      await new mssql.Request(tx)
        .input('id', mssql.UniqueIdentifier, ownerId)
        .input('username', mssql.NVarChar(50), nextUsername)
        .input('fullName', mssql.NVarChar(100), nextFullName)
        .input('active', mssql.Bit, nextActive)
        .query(`
          UPDATE dbo.akun_pemilik
          SET Username = @username,
              FullName = @fullName,
              Active = @active
          WHERE OwnerId = @id
        `);

      const updatedRes = await new mssql.Request(tx)
        .input('id', mssql.UniqueIdentifier, ownerId)
        .query('SELECT OwnerId, Username, FullName, Active FROM dbo.akun_pemilik WHERE OwnerId = @id');

      // Jika dinonaktifkan, cabut semua sesi aktif owner tersebut
      if (nextActive === 0) {
        await new mssql.Request(tx)
          .input('ownerId', mssql.UniqueIdentifier, ownerId)
          .query(`
            UPDATE dbo.auth_sessions
            SET RevokedAt = SYSDATETIME()
            WHERE ActorType = N'OWNER' AND ActorId = @ownerId AND RevokedAt IS NULL
          `);
      }

      // Catat audit eksplisit jika hanya profil/username yang berubah (Active ditangani trigger trg_audit_owner_login)
      if (data.active === undefined) {
        await new mssql.Request(tx)
          .input('actorId', mssql.UniqueIdentifier, superAdminId)
          .input('resId', mssql.UniqueIdentifier, ownerId)
          .input('details', mssql.NVarChar(mssql.MAX), JSON.stringify({ username: nextUsername, fullName: nextFullName }))
          .query(`
            INSERT INTO dbo.audit_logs (AuditId, ActorType, ActorId, EventType, ResourceType, ResourceId, OccurredAt, Result, Details)
            VALUES (NEWID(), N'SUPER_ADMIN', @actorId, N'UPDATE_OWNER_ACCOUNT', N'akun_pemilik', @resId, SYSDATETIME(), N'SUCCESS', @details)
          `);
      }

      return updatedRes.recordset[0];
    });
  }

  async resetOwnerPassword(superAdminId: string, ownerId: string, newPassword: string) {
    const pool = await getDbPool();

    const existingRes = await pool
      .request()
      .input('id', mssql.UniqueIdentifier, ownerId)
      .query('SELECT OwnerId, Username FROM dbo.akun_pemilik WHERE OwnerId = @id');

    if (existingRes.recordset.length === 0) {
      throw new AppError(404, 'ERR-OWN-03', 'Akun owner tidak ditemukan');
    }

    const passwordHash = await hashPassword(newPassword);

    return withActorContext({ actorId: superAdminId, actorType: 'SUPER_ADMIN' }, async (tx) => {
      await new mssql.Request(tx)
        .input('id', mssql.UniqueIdentifier, ownerId)
        .input('hash', mssql.NVarChar(mssql.MAX), passwordHash)
        .query(`
          UPDATE dbo.akun_pemilik
          SET PasswordHash = @hash,
              LockOutFields = N'{"failed_count":0,"locked_until":null}'
          WHERE OwnerId = @id
        `);

      // Cabut seluruh auth_sessions aktif milik owner tersebut sesuai kebijakan keamanan
      const revoked = await new mssql.Request(tx)
        .input('ownerId', mssql.UniqueIdentifier, ownerId)
        .query(`
          UPDATE dbo.auth_sessions
          SET RevokedAt = SYSDATETIME()
          WHERE ActorType = N'OWNER' AND ActorId = @ownerId AND RevokedAt IS NULL
        `);

      await new mssql.Request(tx)
        .input('actorId', mssql.UniqueIdentifier, superAdminId)
        .input('resId', mssql.UniqueIdentifier, ownerId)
        .input('details', mssql.NVarChar(mssql.MAX), JSON.stringify({
          username: existingRes.recordset[0].Username,
          revokedSessions: revoked.rowsAffected[0] ?? 0
        }))
        .query(`
          INSERT INTO dbo.audit_logs (AuditId, ActorType, ActorId, EventType, ResourceType, ResourceId, OccurredAt, Result, Details)
          VALUES (NEWID(), N'SUPER_ADMIN', @actorId, N'RESET_OWNER_PASSWORD', N'akun_pemilik', @resId, SYSDATETIME(), N'SUCCESS', @details)
        `);

      return {
        ownerId,
        revokedSessions: revoked.rowsAffected[0] ?? 0
      };
    });
  }
}

export const ownersService = new OwnersService();
