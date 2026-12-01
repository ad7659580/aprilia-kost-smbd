import { Request, Response, NextFunction } from 'express';
import path from 'path';
import { receiptsService } from './receipts.service';
import { sendSuccess } from '../../core/utils/response';

export class ReceiptsController {
  async getAllReceipts(req: Request, res: Response, next: NextFunction) {
    try {
      const user = req.user!;
      const branchId = req.query.branchId as string | undefined;
      const data = await receiptsService.getAllReceipts(user, branchId);
      sendSuccess(res, data, 'Daftar kuitansi berhasil diambil', 200);
    } catch (err) {
      next(err);
    }
  }

  async downloadReceipt(req: Request, res: Response, next: NextFunction) {
    try {
      const user = req.user!;
      const receiptId = req.params.id;
      const { stream, mimeType, fullPath } = await receiptsService.getReceiptPdfStream(receiptId, user);

      const filename = path.basename(fullPath);
      res.setHeader('Content-Type', mimeType);
      res.setHeader('Content-Disposition', `inline; filename="${filename}"`);

      stream.pipe(res);
    } catch (err) {
      next(err);
    }
  }
}

export const receiptsController = new ReceiptsController();
