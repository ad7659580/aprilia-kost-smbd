import { Request, Response, NextFunction } from 'express';
import multer from 'multer';
import { paymentsService } from './payments.service';
import { AppError } from '../../core/errors/appError';
import { sendSuccess } from '../../core/utils/response';
import path from 'path';

export const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 } // 5 MB
});

export class PaymentsController {
  async submitTransferPayment(req: Request, res: Response, next: NextFunction) {
    try {
      const residentId = req.user!.sub;
      const invoiceId = req.params.id;
      const customAmount = req.body.amount;
      const data = await paymentsService.submitTransferPayment(residentId, invoiceId, customAmount);
      sendSuccess(res, data, 'Pengajuan pembayaran transfer berhasil dicatat', 201);
    } catch (err) {
      next(err);
    }
  }

  async uploadProof(req: Request, res: Response, next: NextFunction) {
    try {
      const residentId = req.user!.sub;
      const paymentId = req.params.id;
      if (!req.file || !req.file.buffer) {
        throw new AppError(422, 'ERR-FILE-01', 'Berkas bukti transfer wajib diunggah');
      }
      const data = await paymentsService.uploadProof(residentId, paymentId, req.file.buffer);
      sendSuccess(res, data, 'Bukti transfer berhasil diunggah', 200);
    } catch (err) {
      next(err);
    }
  }


  async previewProof(req: Request, res: Response, next: NextFunction) {
    try {
      const file = await paymentsService.getProofFile(req.params.id);
      const filename = path.basename(file.fullPath).replace(/["\r\n]/g, '_');

      res.status(200);
      res.setHeader('Content-Type', file.mimeType);
      res.setHeader('Content-Disposition', `inline; filename="${filename}"`);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'private, no-store');

      file.stream.on('error', (error: Error) => {
        if (!res.headersSent) {
          next(error);
        } else {
          res.destroy(error);
        }
      });

      file.stream.pipe(res);
    } catch (err) {
      next(err);
    }
  }

  async downloadProof(req: Request, res: Response, next: NextFunction) {
    try {
      const file = await paymentsService.getProofFile(req.params.id);
      const filename = path.basename(file.fullPath).replace(/["\r\n]/g, '_');

      res.status(200);
      res.setHeader('Content-Type', file.mimeType);
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'private, no-store');

      file.stream.on('error', (error: Error) => {
        if (!res.headersSent) {
          next(error);
        } else {
          res.destroy(error);
        }
      });

      file.stream.pipe(res);
    } catch (err) {
      next(err);
    }
  }

  async recordCashPayment(req: Request, res: Response, next: NextFunction) {
    try {
      const actorId = req.user!.sub;
      const actorType = req.user!.role === 'SUPER_ADMIN' ? 'SUPER_ADMIN' : 'OWNER';
      const data = await paymentsService.recordCashPayment(actorId, req.body, actorType);
      sendSuccess(res, data, 'Pembayaran cash berhasil dicatat', 201);
    } catch (err) {
      next(err);
    }
  }

  async getPaymentSummary(req: Request, res: Response, next: NextFunction) {
    try {
      const rawBranchCode = req.query.branchCode

      const branchCode =
        typeof rawBranchCode === 'string' && rawBranchCode.trim()
          ? rawBranchCode.trim()
          : undefined

      const data = await paymentsService.getPaymentSummary(branchCode)

      sendSuccess(
        res,
        data,
        'Ringkasan pembayaran berhasil diambil',
        200,
      )
    } catch (err) {
      next(err)
    }
  }

  async getPendingPayments(req: Request, res: Response, next: NextFunction) {
    try {
      const data = await paymentsService.getPendingPayments();
      sendSuccess(res, data, 'Antrean verifikasi pembayaran berhasil diambil', 200);
    } catch (err) {
      next(err);
    }
  }

  async getPaymentHistory(req: Request, res: Response, next: NextFunction) {
    try {
      const status = typeof req.query.status === 'string' ? req.query.status.toUpperCase() : undefined;
      const data = await paymentsService.getPaymentHistory(status);
      sendSuccess(res, data, 'Riwayat pembayaran berhasil diambil', 200);
    } catch (err) {
      next(err);
    }
  }

  async verifyPayment(req: Request, res: Response, next: NextFunction) {
    try {
      const actorId = req.user!.sub;
      const actorType = req.user!.role === 'SUPER_ADMIN' ? 'SUPER_ADMIN' : 'OWNER';
      const data = await paymentsService.verifyPayment(actorId, req.params.id, 'APPROVE', undefined, actorType);
      sendSuccess(res, data, 'Pembayaran berhasil disetujui', 200);
    } catch (err) {
      next(err);
    }
  }

  async rejectPayment(req: Request, res: Response, next: NextFunction) {
    try {
      const actorId = req.user!.sub;
      const actorType = req.user!.role === 'SUPER_ADMIN' ? 'SUPER_ADMIN' : 'OWNER';
      const data = await paymentsService.verifyPayment(actorId, req.params.id, 'REJECT', req.body.reason, actorType);
      sendSuccess(res, data, 'Pembayaran telah ditolak', 200);
    } catch (err) {
      next(err);
    }
  }
}

export const paymentsController = new PaymentsController();
