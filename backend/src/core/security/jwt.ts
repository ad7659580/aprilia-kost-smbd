import jwt, { SignOptions } from 'jsonwebtoken';
import crypto from 'crypto';
import { env } from '../../config/env';
import { AppError } from '../errors/appError';

export interface TokenPayload {
  sub: string; // SuperAdminId, OwnerId, atau ResidentId
  role: 'SUPER_ADMIN' | 'OWNER' | 'RESIDENT';
  roomId?: string; // Khusus penghuni
  jti: string; // Unique token identifier
}

export function hashJti(jti: string): string {
  return crypto.createHash('sha256').update(jti).digest('hex');
}

export function generateToken(sub: string, role: 'SUPER_ADMIN' | 'OWNER' | 'RESIDENT', roomId?: string): { token: string; jti: string; jtiHash: string; expiresAt: Date } {
  const jti = crypto.randomUUID();
  const jtiHash = hashJti(jti);
  const expiresIn = '24h';

  const payload: Omit<TokenPayload, 'jti'> = {
    sub,
    role,
    ...(roomId ? { roomId } : {})
  };

  const options: SignOptions = {
    algorithm: 'HS256',
    expiresIn,
    jwtid: jti
  };

  const token = jwt.sign(payload, env.JWT_SECRET, options);
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

  return { token, jti, jtiHash, expiresAt };
}

export function verifyToken(token: string): TokenPayload {
  try {
    const decoded = jwt.verify(token, env.JWT_SECRET, { algorithms: ['HS256'] }) as TokenPayload;
    if (!decoded.jti || !decoded.sub || !decoded.role) {
      throw new AppError(401, 'ERR-AUTH-04', 'Token tidak valid');
    }
    return decoded;
  } catch (error) {
    if (error instanceof AppError) throw error;
    if ((error as any).name === 'TokenExpiredError') {
      throw new AppError(401, 'ERR-AUTH-04', 'Sesi telah kedaluwarsa, silakan login kembali');
    }
    throw new AppError(401, 'ERR-AUTH-04', 'Token tidak valid atau rusak');
  }
}
