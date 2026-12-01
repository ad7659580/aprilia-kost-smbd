import { Request, Response, NextFunction } from 'express';
import { AppError } from '../core/errors/appError';

type AllowedRole = 'SUPER_ADMIN' | 'OWNER' | 'RESIDENT';

export function roleGuard(allowedRoles: Array<AllowedRole>) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) {
      return next(new AppError(401, 'ERR-AUTH-04', 'Autentikasi diperlukan'));
    }

    // SUPER_ADMIN selalu lolos semua rute yang dilindungi roleGuard
    if (req.user.role === 'SUPER_ADMIN') {
      return next();
    }

    if (!allowedRoles.includes(req.user.role as AllowedRole)) {
      return next(new AppError(403, 'ERR-AUTHZ-01', 'Akses ditolak. Peran Anda tidak memiliki izin untuk rute ini.'));
    }

    next();
  };
}
