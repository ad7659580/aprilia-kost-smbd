import { Request, Response, NextFunction } from 'express';
import { AppError } from '../core/errors/appError';

/**
 * IDOR Guard untuk Penghuni:
 * Memastikan penghuni hanya dapat mengakses data kamarnya sendiri.
 * Jika parameter roomId atau residentId ada di request, pastikan cocok dengan req.user
 */
export function idorGuard(req: Request, res: Response, next: NextFunction) {
  if (!req.user) {
    return next(new AppError(401, 'ERR-AUTH-04', 'Autentikasi diperlukan'));
  }

  // Jika Owner atau Super Admin, izinkan akses penuh
  if (req.user.role === 'OWNER' || req.user.role === 'SUPER_ADMIN') {
    return next();
  }

  // Jika Resident, pastikan tidak mengakses resource penghuni lain
  const targetResidentId = req.params.residentId || req.params.id;
  if (targetResidentId && targetResidentId !== req.user.sub) {
    return next(new AppError(403, 'ERR-AUTHZ-02', 'Akses ditolak. Anda hanya berhak mengakses data kamar Anda sendiri.'));
  }

  next();
}
