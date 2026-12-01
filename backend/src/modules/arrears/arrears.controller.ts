import { Request, Response, NextFunction } from 'express';
import { arrearsService } from './arrears.service';
import { sendSuccess } from '../../core/utils/response';

export class ArrearsController {
  async getArrears(req: Request, res: Response, next: NextFunction) {
    try {
      const branchId = req.query.branchId as string | undefined;
      const data = await arrearsService.getArrears(branchId);
      sendSuccess(res, data, 'Daftar tunggakan berhasil diambil', 200);
    } catch (err) {
      next(err);
    }
  }

  async getWhatsAppLink(req: Request, res: Response, next: NextFunction) {
    try {
      const data = await arrearsService.getWhatsAppLink(req.params.invoice_id);
      sendSuccess(res, data, 'Tautan WhatsApp pengingat tunggakan berhasil dibuat', 200);
    } catch (err) {
      next(err);
    }
  }
}

export const arrearsController = new ArrearsController();
