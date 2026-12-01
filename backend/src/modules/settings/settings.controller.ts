import { Request, Response, NextFunction } from 'express';
import { settingsService } from './settings.service';
import { sendSuccess } from '../../core/utils/response';

export class SettingsController {
  async getSettings(req: Request, res: Response, next: NextFunction) {
    try {
      const data = await settingsService.getSettingsByBranchId(req.params.branch_id);
      sendSuccess(res, data, 'Pengaturan cabang berhasil diambil', 200);
    } catch (err) {
      next(err);
    }
  }

  async updateSettings(req: Request, res: Response, next: NextFunction) {
    try {
      const data = await settingsService.updateSettings(req.params.branch_id, req.body);
      sendSuccess(res, data, 'Pengaturan cabang berhasil diperbarui', 200);
    } catch (err) {
      next(err);
    }
  }
}

export const settingsController = new SettingsController();
