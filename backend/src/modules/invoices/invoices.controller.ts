import { Request, Response, NextFunction } from 'express';
import { invoicesService } from './invoices.service';
import { paymentsService } from '../payments/payments.service';
import { sendSuccess } from '../../core/utils/response';
import { AppError } from '../../core/errors/appError';

export class InvoicesController {
  async getAllInvoices(req: Request, res: Response, next: NextFunction) {
    try {
      const status = req.query.status as string | undefined;
      const branchId = req.query.branchId as string | undefined;
      const checkInId = req.query.checkInId as string | undefined;
      const residentId = req.user?.role === 'RESIDENT' ? req.user.sub : undefined;
      const data = await invoicesService.getAllInvoices({ status, branchId, checkInId, residentId });
      sendSuccess(res, data, 'Daftar tagihan berhasil diambil', 200);
    } catch (err) {
      next(err);
    }
  }

  async getInvoiceById(req: Request, res: Response, next: NextFunction) {
    try {
      const data = await invoicesService.getInvoiceById(req.params.id);
      if (req.user?.role === 'RESIDENT' && data.ResidentId !== req.user.sub) {
        throw new AppError(403, 'ERR-AUTHZ-02', 'Akses ditolak. Tagihan bukan milik Anda.');
      }
      sendSuccess(res, data, 'Detail tagihan berhasil diambil', 200);
    } catch (err) {
      next(err);
    }
  }

  // POST /invoices/:id/payments (Penghuni mengajukan pembayaran transfer)
  async submitPayment(req: Request, res: Response, next: NextFunction) {
    try {
      const residentId = req.user!.sub;
      const invoiceId = req.params.id;
      const data = await paymentsService.submitTransferPayment(residentId, invoiceId, req.body.amount);
      sendSuccess(res, data, 'Pengajuan pembayaran transfer berhasil', 201);
    } catch (err) {
      next(err);
    }
  }
}

export const invoicesController = new InvoicesController();
