import { Request, Response, NextFunction } from 'express';
import { regulationsService } from './regulations.service';
import { sendSuccess } from '../../core/utils/response';

export class RegulationsController {
  async listRegulations(req: Request, res: Response, next: NextFunction) {
    try {
      const data = await regulationsService.listRegulations(req.user!.role);
      sendSuccess(res, data, 'Daftar peraturan kost global berhasil diambil', 200);
    } catch (err) {
      next(err);
    }
  }

  async createRegulation(req: Request, res: Response, next: NextFunction) {
    try {
      const data = await regulationsService.createRegulation(req.user!.sub, req.body);
      sendSuccess(res, data, 'Peraturan kost global berhasil ditambahkan', 201);
    } catch (err) {
      next(err);
    }
  }

  async updateRegulation(req: Request, res: Response, next: NextFunction) {
    try {
      const data = await regulationsService.updateRegulation(req.user!.sub, req.params.id, req.body);
      sendSuccess(res, data, 'Peraturan kost global berhasil diperbarui', 200);
    } catch (err) {
      next(err);
    }
  }
}

export const regulationsController = new RegulationsController();
