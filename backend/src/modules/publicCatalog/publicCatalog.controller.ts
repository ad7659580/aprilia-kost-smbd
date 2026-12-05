import { Request, Response, NextFunction } from 'express';
import path from 'path';
import { publicCatalogService } from './publicCatalog.service';
import { sendSuccess } from '../../core/utils/response';

export class PublicCatalogController {
  async getPublicRooms(req: Request, res: Response, next: NextFunction) {
    try {
      const branchId = (req.query.branchId || req.query.branch_id) as string | undefined;
      const boardingType = req.query.boardingType as string | undefined;
      const roomType = req.query.roomType as string | undefined;
      const rawMinPrice = req.query.minPrice ?? req.query.min_price;
      const rawMaxPrice = req.query.maxPrice ?? req.query.max_price;
      const minPrice = rawMinPrice !== undefined ? Number(rawMinPrice) : undefined;
      const maxPrice = rawMaxPrice !== undefined ? Number(rawMaxPrice) : undefined;
      const availability = req.query.availability as string | undefined;

      const data = await publicCatalogService.getPublicRooms({
        branchId,
        boardingType,
        roomType,
        minPrice,
        maxPrice,
        availability
      });

      sendSuccess(res, data, 'Katalog kamar publik berhasil diambil', 200);
    } catch (err) {
      next(err);
    }
  }

  async getPublicRoomById(req: Request, res: Response, next: NextFunction) {
    try {
      const data = await publicCatalogService.getPublicRoomById(req.params.room_id);
      sendSuccess(res, data, 'Detail kamar publik berhasil diambil', 200);
    } catch (err) {
      next(err);
    }
  }

  async getPublicPhoto(req: Request, res: Response, next: NextFunction) {
    try {
      const { stream, mimeType, fullPath } = await publicCatalogService.getPublicPhotoStream(
        req.params.room_id,
        req.params.photo_id
      );

      const filename = path.basename(fullPath);
      res.setHeader('Content-Type', mimeType);
      res.setHeader('Content-Disposition', `inline; filename="${filename}"`);
      stream.pipe(res);
    } catch (err) {
      next(err);
    }
  }

  async getWhatsAppLink(req: Request, res: Response, next: NextFunction) {
    try {
      const data = await publicCatalogService.getWhatsAppLink(req.params.room_id);
      sendSuccess(res, data, 'Tautan WhatsApp ketersediaan kamar berhasil dibuat', 200);
    } catch (err) {
      next(err);
    }
  }
}

export const publicCatalogController = new PublicCatalogController();
