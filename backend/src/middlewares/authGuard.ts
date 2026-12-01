import { Request, Response, NextFunction } from 'express';
import { verifyToken, hashJti, TokenPayload } from '../core/security/jwt';
import { getDbPool, mssql } from '../core/database/pool';
import { AppError } from '../core/errors/appError';

declare global {
  namespace Express {
    interface Request {
      user?: TokenPayload;
      sessionId?: string;
    }
  }
}

export async function authGuard(req: Request, res: Response, next: NextFunction) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new AppError(401, 'ERR-AUTH-04', 'Autentikasi diperlukan. Token tidak ditemukan.');
    }

    const token = authHeader.split(' ')[1];
    const payload = verifyToken(token);

    // Verifikasi sesi di tabel dbo.auth_sessions (server-side session validation)
    const pool = await getDbPool();
    const jtiHash = hashJti(payload.jti);

    const sessionResult = await pool
      .request()
      .input('jtiHash', mssql.NVarChar(255), jtiHash)
      .input('actorId', mssql.UniqueIdentifier, payload.sub)
      .query(`
        SELECT SessionId, ActorType, ActorId, IssuedAt, LastActivityAt, ExpiresAt, RevokedAt
        FROM dbo.auth_sessions
        WHERE JtiHash = @jtiHash
          AND ActorId = @actorId
      `);

    if (sessionResult.recordset.length === 0) {
      throw new AppError(401, 'ERR-AUTH-04', 'Sesi tidak ditemukan atau telah dicabut');
    }

    const session = sessionResult.recordset[0];

    // Cek apakah sesi sudah dicabut
    if (session.RevokedAt) {
      throw new AppError(401, 'ERR-AUTH-04', 'Sesi telah dicabut, silakan login kembali');
    }

    // Cek kedaluwarsa absolut
    const now = new Date();
    if (session.ExpiresAt <= now) {
      throw new AppError(401, 'ERR-AUTH-04', 'Sesi telah kedaluwarsa');
    }

    // Cek idle timeout 30 menit
    const IDLE_TIMEOUT_MS = 30 * 60 * 1000;
    const lastActivity = new Date(session.LastActivityAt);
    if (now.getTime() - lastActivity.getTime() > IDLE_TIMEOUT_MS) {
      // Tandai sesi revoked karena idle
      await pool
        .request()
        .input('sessionId', mssql.UniqueIdentifier, session.SessionId)
        .query('UPDATE dbo.auth_sessions SET RevokedAt = SYSDATETIME() WHERE SessionId = @sessionId');

      throw new AppError(401, 'ERR-AUTH-04', 'Sesi telah berakhir karena tidak ada aktivitas selama 30 menit');
    }

    // Perbarui LastActivityAt
    await pool
      .request()
      .input('sessionId', mssql.UniqueIdentifier, session.SessionId)
      .query('UPDATE dbo.auth_sessions SET LastActivityAt = SYSDATETIME() WHERE SessionId = @sessionId');

    req.user = payload;
    req.sessionId = session.SessionId;
    next();
  } catch (error) {
    next(error);
  }
}
