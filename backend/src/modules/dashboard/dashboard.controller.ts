import { Request, Response, NextFunction } from 'express';
import { dashboardService } from './dashboard.service';
import { sendSuccess } from '../../core/utils/response';

export class DashboardController {
  async getDashboard(req: Request, res: Response, next: NextFunction) {
    try {
      const branchId = (req.query.branchId || req.query.branch_id) as string | undefined;
      const data = await dashboardService.getDashboardData(branchId);
      sendSuccess(res, data, 'Metrik dashboard berhasil diambil', 200);
    } catch (err) {
      next(err);
    }
  }
}

export const dashboardController = new DashboardController();
