import { Request, Response, NextFunction } from 'express';
import { continuationsService } from './continuations.service';
import { sendSuccess } from '../../core/utils/response';

export class ContinuationsController {
  async getContinuationsDue(req: Request, res: Response, next: NextFunction) {
    try {
      const branchId = req.query.branchId as string | undefined;
      const data = await continuationsService.getContinuationsDue(branchId);
      sendSuccess(res, data, 'Daftar sewa mendekati jatuh tempo berhasil diambil', 200);
    } catch (err) {
      next(err);
    }
  }

  async setContinuationStatus(req: Request, res: Response, next: NextFunction) {
    try {
      const actorId = req.user!.sub;
      const actorType = req.user!.role === 'SUPER_ADMIN' ? 'SUPER_ADMIN' : 'OWNER';
      const residentId = req.params.id;
      const { status, nextPeriodMonths, nextPeriodUnit } = req.body;
      const data = await continuationsService.setContinuationStatus(actorId, residentId, status, nextPeriodMonths, actorType, nextPeriodUnit);
      sendSuccess(res, data, 'Status kelanjutan sewa berhasil diperbarui', 200);
    } catch (err) {
      next(err);
    }
  }

  async getWhatsAppLink(req: Request, res: Response, next: NextFunction) {
    try {
      const residentId = req.params.id;
      const data = await continuationsService.getWhatsAppLink(residentId);
      sendSuccess(res, data, 'Tautan WhatsApp pengingat kelanjutan sewa berhasil dibuat', 200);
    } catch (err) {
      next(err);
    }
  }
}

export const continuationsController = new ContinuationsController();
