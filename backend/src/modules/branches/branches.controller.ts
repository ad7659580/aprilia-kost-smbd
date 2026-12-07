import { Request, Response, NextFunction } from 'express';
import { branchesService } from './branches.service';
import { sendSuccess } from '../../core/utils/response';

export class BranchesController {
  async getAllBranches(req: Request, res: Response, next: NextFunction) {
    try {
      const data = await branchesService.getAllBranches();
      sendSuccess(res, data, 'Daftar cabang berhasil diambil', 200);
    } catch (err) {
      next(err);
    }
  }

  async getBranchById(req: Request, res: Response, next: NextFunction) {
    try {
      const data = await branchesService.getBranchById(req.params.id);
      sendSuccess(res, data, 'Detail cabang berhasil diambil', 200);
    } catch (err) {
      next(err);
    }
  }

  async createBranch(req: Request, res: Response, next: NextFunction) {
    try {
      const data = await branchesService.createBranch(req.body);
      sendSuccess(res, data, 'Cabang berhasil ditambahkan', 201);
    } catch (err) {
      next(err);
    }
  }

  async updateBranch(req: Request, res: Response, next: NextFunction) {
    try {
      const data = await branchesService.updateBranch(req.params.id, req.body);
      sendSuccess(res, data, 'Data cabang berhasil diperbarui', 200);
    } catch (err) {
      next(err);
    }
  }

  async deleteBranch(req: Request, res: Response, next: NextFunction) {
    try {
      const data = await branchesService.deleteBranch(req.params.id, req.user!.sub);
      sendSuccess(res, data, 'Cabang berhasil dihapus', 200);
    } catch (err) {
      next(err);
    }
  }
}

export const branchesController = new BranchesController();
