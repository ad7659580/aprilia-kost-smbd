import { Request, Response, NextFunction } from 'express';
import { violationsService } from './violations.service';
import { sendSuccess } from '../../core/utils/response';

export class ViolationsController {
  async listTypes(req: Request, res: Response, next: NextFunction) {
    try {
      const data = await violationsService.listViolationTypes(req.user!.role);
      sendSuccess(res, data, 'Daftar jenis pelanggaran berhasil diambil', 200);
    } catch (err) {
      next(err);
    }
  }

  async createType(req: Request, res: Response, next: NextFunction) {
    try {
      const data = await violationsService.createViolationType(req.user!.sub, req.body);
      sendSuccess(res, data, 'Jenis pelanggaran dan nominal denda berhasil dibuat', 201);
    } catch (err) {
      next(err);
    }
  }

  async updateType(req: Request, res: Response, next: NextFunction) {
    try {
      const data = await violationsService.updateViolationType(req.user!.sub, req.params.id, req.body);
      sendSuccess(res, data, 'Jenis pelanggaran berhasil diperbarui', 200);
    } catch (err) {
      next(err);
    }
  }

  async listAllViolations(req: Request, res: Response, next: NextFunction) {
    try {
      const data = await violationsService.listResidentViolations({
        branchId: req.query.branchId as string | undefined,
        residentId: req.query.residentId as string | undefined,
        status: req.query.status as string | undefined
      });
      sendSuccess(res, data, 'Daftar pelanggaran penghuni berhasil diambil', 200);
    } catch (err) {
      next(err);
    }
  }

  async listMyViolations(req: Request, res: Response, next: NextFunction) {
    try {
      const data = await violationsService.listResidentViolations({
        residentId: req.user!.sub
      });
      sendSuccess(res, data, 'Riwayat pelanggaran Anda berhasil diambil', 200);
    } catch (err) {
      next(err);
    }
  }

  async recordViolation(req: Request, res: Response, next: NextFunction) {
    try {
      const actorType = req.user!.role === 'SUPER_ADMIN' ? 'SUPER_ADMIN' : 'OWNER';
      const data = await violationsService.recordViolation(req.user!.sub, actorType, req.body);
      sendSuccess(res, data, 'Pelanggaran penghuni berhasil dicatat', 201);
    } catch (err) {
      next(err);
    }
  }

  async updateViolationStatus(req: Request, res: Response, next: NextFunction) {
    try {
      const actorType = req.user!.role === 'SUPER_ADMIN' ? 'SUPER_ADMIN' : 'OWNER';
      const data = await violationsService.updateViolationStatus(
        req.user!.sub,
        actorType,
        req.params.id,
        req.body.status,
        req.body.notes
      );
      sendSuccess(res, data, 'Status pelanggaran berhasil diperbarui', 200);
    } catch (err) {
      next(err);
    }
  }
}

export const violationsController = new ViolationsController();
