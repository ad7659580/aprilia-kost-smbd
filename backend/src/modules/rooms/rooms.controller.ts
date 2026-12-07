import { Request, Response, NextFunction } from 'express';
import multer from 'multer';
import { roomsService } from './rooms.service';
import { sendSuccess } from '../../core/utils/response';
import { AppError } from '../../core/errors/appError';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 } // 5 MB
});

export const photoUpload = upload.single('photo');

export class RoomsController {
  async getAllRooms(req: Request, res: Response, next: NextFunction) {
    try {
      const branchId = req.query.branchId as string | undefined;
      const occupancyStatus = (req.query.occupancyStatus || req.query.status) as string | undefined;
      const data = await roomsService.getAllRooms({ branchId, occupancyStatus });
      sendSuccess(res, data, 'Daftar kamar berhasil diambil', 200);
    } catch (err) {
      next(err);
    }
  }

  async getRoomById(req: Request, res: Response, next: NextFunction) {
    try {
      const data = await roomsService.getRoomById(req.params.id);
      sendSuccess(res, data, 'Detail kamar berhasil diambil', 200);
    } catch (err) {
      next(err);
    }
  }

  async deleteRoom(req: Request, res: Response, next: NextFunction) {
    try {
      const data = await roomsService.deleteRoom(req.params.id, req.user!.sub);
      sendSuccess(res, data, 'Kamar berhasil dihapus', 200);
    } catch (err) {
      next(err);
    }
  }

  async createRoom(req: Request, res: Response, next: NextFunction) {
    try {
      const data = await roomsService.createRoom(req.body);
      sendSuccess(res, data, 'Kamar berhasil ditambahkan', 201);
    } catch (err) {
      next(err);
    }
  }

  async updateRoom(req: Request, res: Response, next: NextFunction) {
    try {
      const actorId = req.user!.sub;
      const actorType = req.user!.role === 'SUPER_ADMIN' ? 'SUPER_ADMIN' : 'OWNER';
      const data = await roomsService.updateRoom(req.params.id, actorId, req.body, actorType);
      sendSuccess(res, data, 'Data kamar berhasil diperbarui', 200);
    } catch (err) {
      next(err);
    }
  }

  async getPriceHistory(req: Request, res: Response, next: NextFunction) {
    try {
      const data = await roomsService.getPriceHistory(req.params.id);
      sendSuccess(res, data, 'Riwayat harga sewa berhasil diambil', 200);
    } catch (err) {
      next(err);
    }
  }

  async getFacilities(req: Request, res: Response, next: NextFunction) {
    try {
      const data = await roomsService.getFacilities(req.params.id);
      sendSuccess(res, data, 'Daftar fasilitas kamar berhasil diambil', 200);
    } catch (err) {
      next(err);
    }
  }

  async addFacility(req: Request, res: Response, next: NextFunction) {
    try {
      const data = await roomsService.addFacility(req.params.id, req.body);
      sendSuccess(res, data, 'Fasilitas kamar berhasil ditambahkan', 201);
    } catch (err) {
      next(err);
    }
  }

  async updateFacility(req: Request, res: Response, next: NextFunction) {
    try {
      const data = await roomsService.updateFacility(req.params.facility_id, req.body);
      sendSuccess(res, data, 'Fasilitas kamar berhasil diperbarui', 200);
    } catch (err) {
      next(err);
    }
  }

  async getServices(req: Request, res: Response, next: NextFunction) {
    try {
      const data = await roomsService.getServices(req.params.id);
      sendSuccess(res, data, 'Daftar riwayat servis berhasil diambil', 200);
    } catch (err) {
      next(err);
    }
  }

  async addService(req: Request, res: Response, next: NextFunction) {
    try {
      const data = await roomsService.addService(req.params.id, req.body);
      sendSuccess(res, data, 'Servis kamar berhasil dicatat', 201);
    } catch (err) {
      next(err);
    }
  }

  async updateService(req: Request, res: Response, next: NextFunction) {
    try {
      const data = await roomsService.updateService(req.params.id, req.body);
      sendSuccess(res, data, 'Status servis berhasil diperbarui', 200);
    } catch (err) {
      next(err);
    }
  }

  // --- Foto Kamar ---
  async getPhotos(req: Request, res: Response, next: NextFunction) {
    try {
      const data = await roomsService.getPhotos(req.params.id);
      sendSuccess(res, data, 'Daftar foto kamar berhasil diambil', 200);
    } catch (err) {
      next(err);
    }
  }

  async uploadPhoto(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.file || !req.file.buffer) {
        throw new AppError(422, 'ERR-FILE-01', 'Berkas foto wajib diunggah');
      }
      const data = await roomsService.uploadPhoto(req.params.id, req.file.buffer, req.body);
      sendSuccess(res, data, 'Foto kamar berhasil diunggah', 201);
    } catch (err) {
      next(err);
    }
  }

  async updatePhoto(req: Request, res: Response, next: NextFunction) {
    try {
      const data = await roomsService.updatePhoto(req.params.id, req.params.photo_id, req.body);
      sendSuccess(res, data, 'Data foto kamar berhasil diperbarui', 200);
    } catch (err) {
      next(err);
    }
  }

  async deletePhoto(req: Request, res: Response, next: NextFunction) {
    try {
      const data = await roomsService.deletePhoto(req.params.id, req.params.photo_id);
      sendSuccess(res, data, 'Foto kamar berhasil dihapus', 200);
    } catch (err) {
      next(err);
    }
  }
}

export const roomsController = new RoomsController();
