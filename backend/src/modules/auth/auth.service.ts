import { getDbPool, mssql } from '../../core/database/pool';
import { withActorContext } from '../../core/database/sessionContext';
import { comparePassword } from '../../core/security/password';
import { verifyPinTimingSafe } from '../../core/security/cryptoPin';
import { generateToken } from '../../core/security/jwt';
import { AppError } from '../../core/errors/appError';

interface LockoutData {
  failed_count?: number;
  locked_until?: string | null;
  failedAttempts?: number;
  lockedUntil?: string | null;
}

function checkLockout(lockoutJson: string | null): void {
  if (!lockoutJson) return;
  try {
    const data: LockoutData = JSON.parse(lockoutJson);
    const lockTimeStr = data.locked_until || data.lockedUntil;
    if (lockTimeStr) {
      const lockedUntil = new Date(lockTimeStr);
      const now = new Date();
      if (lockedUntil > now) {
        const remainingMinutes = Math.ceil((lockedUntil.getTime() - now.getTime()) / (60 * 1000));
        throw new AppError(
          423,
          'ERR-AUTH-03',
          `Akun terkunci karena 5 kali percobaan gagal berturut-turut. Silakan coba lagi dalam ${remainingMinutes} menit.`,
          { remainingMinutes }
        );
      }
    }
  } catch (err) {
    if (err instanceof AppError) throw err;
  }
}

function calculateNextLockout(lockoutJson: string | null): LockoutData {
  let currentAttempts = 0;
  if (lockoutJson) {
    try {
      const parsed: LockoutData = JSON.parse(lockoutJson);
      const lockTimeStr = parsed.locked_until || parsed.lockedUntil;
      // Reset jika waktu lock sebelumnya sudah lewat
      if (!lockTimeStr) {
        currentAttempts = parsed.failed_count ?? parsed.failedAttempts ?? 0;
      } else if (new Date(lockTimeStr) <= new Date()) {
        currentAttempts = 0;
      }
    } catch (_) { }
  }

  const nextAttempts = currentAttempts + 1;
  const result: LockoutData = {
    failed_count: nextAttempts,
    failedAttempts: nextAttempts,
    locked_until: null,
    lockedUntil: null
  };

  if (nextAttempts >= 5) {
    const lockedUntil = new Date(Date.now() + 15 * 60 * 1000); // 15 menit
    result.locked_until = lockedUntil.toISOString();
    result.lockedUntil = lockedUntil.toISOString();
  }

  return result;
}

export class AuthService {
  async superAdminLogin(username: string, passwordPlain: string) {
    const pool = await getDbPool();

    const result = await pool
      .request()
      .input('username', mssql.NVarChar(50), username)
      .query(`
        SELECT SuperAdminId, Username, PasswordHash, FullName, LockOutFields, Active
        FROM dbo.akun_super_admin
        WHERE Username = @username
      `);

    // Kolasi kolom Username case-insensitive; username wajib cocok persis (case-sensitive).
    if (result.recordset.length === 0 || result.recordset[0].Username !== username) {
      throw new AppError(401, 'ERR-AUTH-01', 'Username atau password salah');
    }

    const admin = result.recordset[0];

    if (!admin.Active) {
      throw new AppError(401, 'ERR-AUTH-01', 'Akun super admin tidak aktif');
    }

    checkLockout(admin.LockOutFields);

    const isMatch = await comparePassword(passwordPlain, admin.PasswordHash);

    if (!isMatch) {
      const nextLockout = calculateNextLockout(admin.LockOutFields);
      await withActorContext({ actorId: null, actorType: 'ANONYMOUS' }, async (tx) => {
        await new mssql.Request(tx)
          .input('superAdminId', mssql.UniqueIdentifier, admin.SuperAdminId)
          .input('lockout', mssql.NVarChar(mssql.MAX), JSON.stringify(nextLockout))
          .query('UPDATE dbo.akun_super_admin SET LockOutFields = @lockout WHERE SuperAdminId = @superAdminId');
      });

      if (nextLockout.lockedUntil) {
        throw new AppError(
          423,
          'ERR-AUTH-03',
          'Akun terkunci selama 15 menit karena 5 kali percobaan gagal berturut-turut.',
          { remainingMinutes: 15 }
        );
      }

      throw new AppError(401, 'ERR-AUTH-01', 'Username atau password salah');
    }

    if (admin.LockOutFields) {
      await withActorContext({ actorId: admin.SuperAdminId, actorType: 'SUPER_ADMIN' }, async (tx) => {
        await new mssql.Request(tx)
          .input('superAdminId', mssql.UniqueIdentifier, admin.SuperAdminId)
          .query('UPDATE dbo.akun_super_admin SET LockOutFields = NULL WHERE SuperAdminId = @superAdminId');
      });
    }

    const { token, jtiHash, expiresAt } = generateToken(admin.SuperAdminId, 'SUPER_ADMIN');

    await pool
      .request()
      .input('actorType', mssql.NVarChar(20), 'SUPER_ADMIN')
      .input('actorId', mssql.UniqueIdentifier, admin.SuperAdminId)
      .input('jtiHash', mssql.NVarChar(255), jtiHash)
      .input('expiresAt', mssql.DateTime2, expiresAt)
      .query(`
        INSERT INTO dbo.auth_sessions (SessionId, ActorType, ActorId, JtiHash, IssuedAt, LastActivityAt, ExpiresAt)
        VALUES (NEWID(), @actorType, @actorId, @jtiHash, SYSDATETIME(), SYSDATETIME(), @expiresAt)
      `);

    return {
      token,
      expiresAt,
      user: {
        id: admin.SuperAdminId,
        username: admin.Username,
        fullName: admin.FullName,
        role: 'SUPER_ADMIN'
      }
    };
  }

  async ownerLogin(username: string, passwordPlain: string) {
    const pool = await getDbPool();

    const result = await pool
      .request()
      .input('username', mssql.NVarChar(50), username)
      .query(`
        SELECT OwnerId, Username, PasswordHash, FullName, LockOutFields, Active
        FROM dbo.akun_pemilik
        WHERE Username = @username
      `);


    // Kolasi kolom Username case-insensitive; username wajib cocok persis (case-sensitive).
    if (result.recordset.length === 0 || result.recordset[0].Username !== username) {
      throw new AppError(401, 'ERR-AUTH-01', 'Username atau password salah');
    }

    const owner = result.recordset[0];

    if (!owner.Active) {
      throw new AppError(401, 'ERR-AUTH-01', 'Akun pemilik tidak aktif');
    }

    // Cek lockout
    checkLockout(owner.LockOutFields);

    // Bandingkan password
    const isMatch = await comparePassword(passwordPlain, owner.PasswordHash);

    if (!isMatch) {
      const nextLockout = calculateNextLockout(owner.LockOutFields);
      await withActorContext({ actorId: null, actorType: 'ANONYMOUS' }, async (tx) => {
        await new mssql.Request(tx)
          .input('ownerId', mssql.UniqueIdentifier, owner.OwnerId)
          .input('lockout', mssql.NVarChar(mssql.MAX), JSON.stringify(nextLockout))
          .query('UPDATE dbo.akun_pemilik SET LockOutFields = @lockout WHERE OwnerId = @ownerId');
      });

      if (nextLockout.lockedUntil) {
        throw new AppError(
          423,
          'ERR-AUTH-03',
          'Akun terkunci selama 15 menit karena 5 kali percobaan gagal berturut-turut.',
          { remainingMinutes: 15 }
        );
      }

      throw new AppError(401, 'ERR-AUTH-01', 'Username atau password salah');
    }

    // Reset lockout jika sukses
    if (owner.LockOutFields) {
      await withActorContext({ actorId: owner.OwnerId, actorType: 'OWNER' }, async (tx) => {
        await new mssql.Request(tx)
          .input('ownerId', mssql.UniqueIdentifier, owner.OwnerId)
          .query('UPDATE dbo.akun_pemilik SET LockOutFields = NULL WHERE OwnerId = @ownerId');
      });
    }

    // Buat JWT dan sesi
    const { token, jtiHash, expiresAt } = generateToken(owner.OwnerId, 'OWNER');

    await pool
      .request()
      .input('actorType', mssql.NVarChar(20), 'OWNER')
      .input('actorId', mssql.UniqueIdentifier, owner.OwnerId)
      .input('jtiHash', mssql.NVarChar(255), jtiHash)
      .input('expiresAt', mssql.DateTime2, expiresAt)
      .query(`
        INSERT INTO dbo.auth_sessions (SessionId, ActorType, ActorId, JtiHash, IssuedAt, LastActivityAt, ExpiresAt)
        VALUES (NEWID(), @actorType, @actorId, @jtiHash, SYSDATETIME(), SYSDATETIME(), @expiresAt)
      `);

    return {
      token,
      expiresAt,
      user: {
        id: owner.OwnerId,
        username: owner.Username,
        fullName: owner.FullName,
        role: 'OWNER'
      }
    };
  }

  async residentLogin(roomNo: string, pin: string) {
    const pool = await getDbPool();

    // Cari penghuni dengan check-in aktif di kamar tersebut
    const result = await pool
      .request()
      .input('roomNo', mssql.NVarChar(20), roomNo)
      .query(`
        SELECT TOP 1
          p.ResidentId, p.FullName, p.Gender, p.WhatsApp, p.PinEncrypted, p.Active, p.LockOutFields,
          ci.CheckInId, ci.RoomId, k.RoomNo, c.BranchId, c.Name AS BranchName
        FROM dbo.kamar k
        INNER JOIN dbo.cabang c ON c.BranchId = k.BranchId
        INNER JOIN dbo.check_ins ci ON ci.RoomId = k.RoomId
        INNER JOIN dbo.penghuni p ON p.ResidentId = ci.ResidentId
        WHERE k.RoomNo = @roomNo
          AND p.Active = 1
          AND NOT EXISTS (
            SELECT 1 FROM dbo.check_outs co WHERE co.CheckInId = ci.CheckInId
          )
        ORDER BY ci.StartDate DESC
      `);

    if (result.recordset.length === 0) {
      throw new AppError(401, 'ERR-AUTH-02', 'Nomor kamar tidak memiliki penghuni aktif');
    }

    const resident = result.recordset[0];

    // Cek lockout
    checkLockout(resident.LockOutFields);

    // Bandingkan PIN
    const isMatch = verifyPinTimingSafe(pin, resident.PinEncrypted);

    if (!isMatch) {
      const nextLockout = calculateNextLockout(resident.LockOutFields);
      await pool
        .request()
        .input('residentId', mssql.UniqueIdentifier, resident.ResidentId)
        .input('lockout', mssql.NVarChar(mssql.MAX), JSON.stringify(nextLockout))
        .query('UPDATE dbo.penghuni SET LockOutFields = @lockout WHERE ResidentId = @residentId');

      if (nextLockout.lockedUntil) {
        throw new AppError(
          423,
          'ERR-AUTH-03',
          'Akun penghuni terkunci selama 15 menit karena 5 kali percobaan gagal berturut-turut.',
          { remainingMinutes: 15 }
        );
      }

      throw new AppError(401, 'ERR-AUTH-02', 'Nomor kamar atau PIN salah');
    }

    // Reset lockout jika sukses
    if (resident.LockOutFields) {
      await pool
        .request()
        .input('residentId', mssql.UniqueIdentifier, resident.ResidentId)
        .query('UPDATE dbo.penghuni SET LockOutFields = NULL WHERE ResidentId = @residentId');
    }

    // Buat JWT dan sesi
    const { token, jtiHash, expiresAt } = generateToken(resident.ResidentId, 'RESIDENT', resident.RoomId);

    await pool
      .request()
      .input('actorType', mssql.NVarChar(20), 'RESIDENT')
      .input('actorId', mssql.UniqueIdentifier, resident.ResidentId)
      .input('jtiHash', mssql.NVarChar(255), jtiHash)
      .input('expiresAt', mssql.DateTime2, expiresAt)
      .query(`
        INSERT INTO dbo.auth_sessions (SessionId, ActorType, ActorId, JtiHash, IssuedAt, LastActivityAt, ExpiresAt)
        VALUES (NEWID(), @actorType, @actorId, @jtiHash, SYSDATETIME(), SYSDATETIME(), @expiresAt)
      `);

    return {
      token,
      expiresAt,
      user: {
        id: resident.ResidentId,
        fullName: resident.FullName,
        roomNo: resident.RoomNo,
        roomId: resident.RoomId,
        branchId: resident.BranchId,
        branchName: resident.BranchName,
        checkInId: resident.CheckInId,
        role: 'RESIDENT'
      }
    };
  }

  async logout(sessionId: string) {
    const pool = await getDbPool();
    await pool
      .request()
      .input('sessionId', mssql.UniqueIdentifier, sessionId)
      .query('UPDATE dbo.auth_sessions SET RevokedAt = SYSDATETIME() WHERE SessionId = @sessionId');
    return { success: true };
  }
}

export const authService = new AuthService();
