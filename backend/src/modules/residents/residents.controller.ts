import { Request, Response, NextFunction } from 'express';
import { residentsService } from './residents.service';
import { sendSuccess } from '../../core/utils/response';

export class ResidentsController {
  async getAllResidents(req: Request, res: Response, next: NextFunction) {
    try {
      const active = req.query.active !== undefined ? req.query.active === 'true' : undefined;
      const search = req.query.search as string | undefined;
      const data = await residentsService.getAllResidents({ active, search });
      sendSuccess(res, data, 'Daftar penghuni berhasil diambil', 200);
    } catch (err) {
      next(err);
    }
  }

  async checkinDirect(req: Request, res: Response, next: NextFunction) {
    try {
      const actorId = req.user!.sub;
      const actorType = req.user!.role === 'SUPER_ADMIN' ? 'SUPER_ADMIN' : 'OWNER';
      const data = await residentsService.checkinDirect(actorId, req.body, actorType);
      sendSuccess(res, data, 'Check-in langsung berhasil dilakukan', 201);
    } catch (err) {
      next(err);
    }
  }

  async checkoutResident(req: Request, res: Response, next: NextFunction) {
    try {
      const actorId = req.user!.sub;
      const actorType = req.user!.role === 'SUPER_ADMIN' ? 'SUPER_ADMIN' : 'OWNER';
      const data = await residentsService.checkoutResident(actorId, req.params.id, req.body.checkoutDate, actorType);
      sendSuccess(res, data, 'Check-out berhasil dicatat, kamar kembali kosong', 200);
    } catch (err) {
      next(err);
    }
  }

  async revealPin(req: Request, res: Response, next: NextFunction) {
    try {
      const actorId = req.user!.sub;
      const actorType = req.user!.role === 'SUPER_ADMIN' ? 'SUPER_ADMIN' : 'OWNER';
      const data = await residentsService.revealPin(actorId, req.params.id, actorType);
      sendSuccess(res, data, 'PIN penghuni berhasil dibuka', 200);
    } catch (err) {
      next(err);
    }
  }

  async updatePin(req: Request, res: Response, next: NextFunction) {
    try {
      const actorId = req.user!.sub;
      const actorType = req.user!.role === 'SUPER_ADMIN' ? 'SUPER_ADMIN' : 'OWNER';
      const data = await residentsService.updatePin(actorId, req.params.id, req.body.pin, actorType);
      sendSuccess(res, data, 'PIN penghuni berhasil diperbarui', 200);
    } catch (err) {
      next(err);
    }
  }
}

export const residentsController = new ResidentsController();
