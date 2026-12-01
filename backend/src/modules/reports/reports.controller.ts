import { Request, Response, NextFunction } from 'express';
import { reportsService } from './reports.service';
import { sendSuccess } from '../../core/utils/response';

export class ReportsController {
  async getFinanceReport(req: Request, res: Response, next: NextFunction) {
    try {
      const branchId = req.query.branchId as string | undefined;
      const data = await reportsService.getFinanceReport(branchId);
      sendSuccess(res, data, 'Laporan keuangan cabang berhasil diambil', 200);
    } catch (err) {
      next(err);
    }
  }
}

export const reportsController = new ReportsController();
