import { Request, Response, NextFunction } from 'express';
import { bookingsService } from './bookings.service';
import { sendSuccess } from '../../core/utils/response';

export class BookingsController {
  async getAllBookings(req: Request, res: Response, next: NextFunction) {
    try {
      const branchId = req.query.branchId as string | undefined;
      const status = req.query.status as string | undefined;
      const roomId = req.query.roomId as string | undefined;
      const data = await bookingsService.getAllBookings({ branchId, status, roomId });
      sendSuccess(res, data, 'Daftar booking berhasil diambil', 200);
    } catch (err) {
      next(err);
    }
  }

  async getBookingById(req: Request, res: Response, next: NextFunction) {
    try {
      const data = await bookingsService.getBookingById(req.params.id);
      sendSuccess(res, data, 'Detail booking berhasil diambil', 200);
    } catch (err) {
      next(err);
    }
  }

  async createBooking(req: Request, res: Response, next: NextFunction) {
    try {
      const actorId = req.user!.sub;
      const actorType = req.user!.role === 'SUPER_ADMIN' ? 'SUPER_ADMIN' : 'OWNER';
      const data = await bookingsService.createBooking(actorId, req.body, actorType);
      sendSuccess(res, data, 'Booking kamar berhasil dibuat', 201);
    } catch (err) {
      next(err);
    }
  }

  async cancelBooking(req: Request, res: Response, next: NextFunction) {
    try {
      const actorId = req.user!.sub;
      const actorType = req.user!.role === 'SUPER_ADMIN' ? 'SUPER_ADMIN' : 'OWNER';
      const data = await bookingsService.cancelBooking(actorId, req.params.id, req.body.decisionAt, req.body.note, actorType);
      sendSuccess(res, data, 'Booking berhasil dibatalkan dan DP dinyatakan hangus', 200);
    } catch (err) {
      next(err);
    }
  }

  async convertBooking(req: Request, res: Response, next: NextFunction) {
    try {
      const actorId = req.user!.sub;
      const actorType = req.user!.role === 'SUPER_ADMIN' ? 'SUPER_ADMIN' : 'OWNER';
      const data = await bookingsService.convertBookingToCheckin(actorId, req.params.id, req.body.startDate, actorType);
      sendSuccess(res, data, 'Booking berhasil dikonversi menjadi check-in resmi', 200);
    } catch (err) {
      next(err);
    }
  }

  async resolveLapsed(req: Request, res: Response, next: NextFunction) {
    try {
      const actorId = req.user!.sub;
      const actorType = req.user!.role === 'SUPER_ADMIN' ? 'SUPER_ADMIN' : 'OWNER';
      const data = await bookingsService.resolveLapsedBooking(actorId, req.params.id, req.body.decisionNote, req.body.today, actorType);
      sendSuccess(res, data, 'Booking kedaluwarsa berhasil diselesaikan', 200);
    } catch (err) {
      next(err);
    }
  }

  async getWhatsAppLink(req: Request, res: Response, next: NextFunction) {
    try {
      const data = await bookingsService.getWhatsAppLink(req.params.id);
      sendSuccess(res, data, 'Tautan WhatsApp kuitansi DP berhasil dibuat', 200);
    } catch (err) {
      next(err);
    }
  }
}

export const bookingsController = new BookingsController();
