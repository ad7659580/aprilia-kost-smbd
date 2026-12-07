import { Request, Response, NextFunction } from 'express';
import multer from 'multer';
import path from 'path';
import { complaintsService } from './complaints.service';
import { sendSuccess } from '../../core/utils/response';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 } // 5 MB
});

export const complaintUpload = upload.single('photo');

export class ComplaintsController {
  async createComplaint(req: Request, res: Response, next: NextFunction) {
    try {
      const residentId = req.user!.sub;
      const { facilityId, facility_id, description } = req.body;
      const photoBuffer = req.file?.buffer;

      const data = await complaintsService.createComplaint(residentId, {
        facilityId: facilityId || facility_id || null,
        description,
        photoBuffer
      });

      sendSuccess(res, data, 'Keluhan fasilitas berhasil diajukan', 201);
    } catch (err) {
      next(err);
    }
  }

  async getMyComplaints(req: Request, res: Response, next: NextFunction) {
    try {
      const residentId = req.user!.sub;
      const data = await complaintsService.getMyComplaints(residentId);
      sendSuccess(res, data, 'Daftar keluhan saya berhasil diambil', 200);
    } catch (err) {
      next(err);
    }
  }

  async getAllComplaints(req: Request, res: Response, next: NextFunction) {
    try {
      const branchId = req.query.branchId as string | undefined;
      const roomId = req.query.roomId as string | undefined;
      const status = req.query.status as string | undefined;
      const data = await complaintsService.getAllComplaints({ branchId, roomId, status });
      sendSuccess(res, data, 'Daftar keluhan fasilitas berhasil diambil', 200);
    } catch (err) {
      next(err);
    }
  }

  async getComplaintById(req: Request, res: Response, next: NextFunction) {
    try {
      const user = req.user!;
      const data = await complaintsService.getComplaintById(req.params.id, user);
      sendSuccess(res, data, 'Detail keluhan berhasil diambil', 200);
    } catch (err) {
      next(err);
    }
  }

  /** Pratinjau foto keluhan milik penghuni yang sedang login. */
  async previewMyPhoto(req: Request, res: Response, next: NextFunction) {
    try {
      const file = await complaintsService.getComplaintPhotoFile(req.params.id, req.user!.sub);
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

  async previewPhoto(req: Request, res: Response, next: NextFunction) {
    try {
      const file = await complaintsService.getComplaintPhotoFile(req.params.id);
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

  async downloadPhoto(req: Request, res: Response, next: NextFunction) {
    try {
      const file = await complaintsService.getComplaintPhotoFile(req.params.id);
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

  async updateComplaint(req: Request, res: Response, next: NextFunction) {
    try {
      const actorId = req.user!.sub;
      const actorType = req.user!.role === 'SUPER_ADMIN' ? 'SUPER_ADMIN' : 'OWNER';
      const data = await complaintsService.updateComplaint(actorId, req.params.id, req.body, actorType);
      sendSuccess(res, data, 'Status keluhan berhasil diperbarui', 200);
    } catch (err) {
      next(err);
    }
  }

  async getWhatsAppLink(req: Request, res: Response, next: NextFunction) {
    try {
      const data = await complaintsService.getWhatsAppLink(req.params.id);
      sendSuccess(res, data, 'Tautan WhatsApp tindak lanjut keluhan berhasil dibuat', 200);
    } catch (err) {
      next(err);
    }
  }
}

export const complaintsController = new ComplaintsController();
