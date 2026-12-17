import { Request, Response, NextFunction } from 'express';
import { residentPortalService } from './residentPortal.service';
import { sendSuccess } from '../../core/utils/response';

export class ResidentPortalController {
  async getInvoices(req: Request, res: Response, next: NextFunction) {
    try {
      const data = await residentPortalService.getMyInvoices(req.user!.sub);
      sendSuccess(res, data, 'Daftar tagihan saya berhasil diambil', 200);
    } catch (err) {
      next(err);
    }
  }

  async getPayments(req: Request, res: Response, next: NextFunction) {
    try {
      const data = await residentPortalService.getMyPayments(req.user!.sub);
      sendSuccess(res, data, 'Riwayat pembayaran saya berhasil diambil', 200);
    } catch (err) {
      next(err);
    }
  }

  async getBookingDpTransactions(req: Request, res: Response, next: NextFunction) {
    try {
      const data = await residentPortalService.getMyBookingDpTransactions(req.user!.sub);
      sendSuccess(res, data, 'Riwayat DP booking saya berhasil diambil', 200);
    } catch (err) {
      next(err);
    }
  }

  async getReceipts(req: Request, res: Response, next: NextFunction) {
    try {
      const data = await residentPortalService.getMyReceipts(req.user!.sub);
      sendSuccess(res, data, 'Daftar kuitansi saya berhasil diambil', 200);
    } catch (err) {
      next(err);
    }
  }

  async getContactInfo(req: Request, res: Response, next: NextFunction) {
    try {
      const data = await residentPortalService.getMyContactInfo(req.user!.sub);
      sendSuccess(res, data, 'Informasi pembayaran & kontak pengelola berhasil diambil', 200);
    } catch (err) {
      next(err);
    }
  }

  async getFacilities(req: Request, res: Response, next: NextFunction) {
    try {
      const data = await residentPortalService.getMyFacilities(req.user!.sub);
      sendSuccess(res, data, 'Daftar fasilitas kamar saya berhasil diambil', 200);
    } catch (err) {
      next(err);
    }
  }

  async getServices(req: Request, res: Response, next: NextFunction) {
    try {
      const data = await residentPortalService.getMyServices(req.user!.sub);
      sendSuccess(res, data, 'Riwayat servis kamar saya berhasil diambil', 200);
    } catch (err) {
      next(err);
    }
  }
}

export const residentPortalController = new ResidentPortalController();
