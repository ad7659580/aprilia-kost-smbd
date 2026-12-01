import { Request, Response, NextFunction } from 'express';
import { expensesService } from './expenses.service';
import { sendSuccess } from '../../core/utils/response';

export class ExpensesController {
  async getAllExpenses(req: Request, res: Response, next: NextFunction) {
    try {
      const branchId = req.query.branchId as string | undefined;
      const startDate = req.query.startDate as string | undefined;
      const endDate = req.query.endDate as string | undefined;
      const data = await expensesService.getAllExpenses({ branchId, startDate, endDate });
      sendSuccess(res, data, 'Daftar pengeluaran berhasil diambil', 200);
    } catch (err) {
      next(err);
    }
  }

  async createExpense(req: Request, res: Response, next: NextFunction) {
    try {
      const actorId = req.user!.sub;
      const actorType = req.user!.role === 'SUPER_ADMIN' ? 'SUPER_ADMIN' : 'OWNER';
      const data = await expensesService.createExpense(actorId, req.body, actorType);
      sendSuccess(res, data, 'Pengeluaran operasional berhasil dicatat', 201);
    } catch (err) {
      next(err);
    }
  }
}

export const expensesController = new ExpensesController();
