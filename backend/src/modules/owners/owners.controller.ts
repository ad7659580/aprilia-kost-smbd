import { Request, Response, NextFunction } from 'express';
import { ownersService } from './owners.service';
import { sendSuccess } from '../../core/utils/response';

export class OwnersController {
  async listOwners(req: Request, res: Response, next: NextFunction) {
    try {
      const data = await ownersService.listOwners();
      sendSuccess(res, data, 'Daftar akun owner berhasil diambil', 200);
    } catch (err) {
      next(err);
    }
  }

  async createOwner(req: Request, res: Response, next: NextFunction) {
    try {
      const data = await ownersService.createOwner(req.user!.sub, req.body);
      sendSuccess(res, data, 'Akun owner berhasil dibuat', 201);
    } catch (err) {
      next(err);
    }
  }

  async updateOwner(req: Request, res: Response, next: NextFunction) {
    try {
      const data = await ownersService.updateOwner(req.user!.sub, req.params.id, req.body);
      sendSuccess(res, data, 'Akun owner berhasil diperbarui', 200);
    } catch (err) {
      next(err);
    }
  }

  async resetOwnerPassword(req: Request, res: Response, next: NextFunction) {
    try {
      const data = await ownersService.resetOwnerPassword(req.user!.sub, req.params.id, req.body.newPassword);
      sendSuccess(res, data, 'Password akun owner berhasil direset dan seluruh sesi lama dicabut', 200);
    } catch (err) {
      next(err);
    }
  }
}

export const ownersController = new OwnersController();
