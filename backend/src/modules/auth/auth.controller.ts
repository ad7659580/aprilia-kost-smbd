import { Request, Response, NextFunction } from 'express';
import { authService } from './auth.service';
import { sendSuccess } from '../../core/utils/response';

export class AuthController {
  async superAdminLogin(req: Request, res: Response, next: NextFunction) {
    try {
      const { username, password } = req.body;
      const result = await authService.superAdminLogin(username, password);
      sendSuccess(res, result, 'Login super admin berhasil', 200);
    } catch (error) {
      next(error);
    }
  }

  async ownerLogin(req: Request, res: Response, next: NextFunction) {
    try {
      const { username, password } = req.body;
      const result = await authService.ownerLogin(username, password);
      sendSuccess(res, result, 'Login pemilik berhasil', 200);
    } catch (error) {
      next(error);
    }
  }

  async residentLogin(req: Request, res: Response, next: NextFunction) {
    try {
      const { roomNo, pin } = req.body;
      const result = await authService.residentLogin(roomNo, pin);
      sendSuccess(res, result, 'Login penghuni berhasil', 200);
    } catch (error) {
      next(error);
    }
  }

  async logout(req: Request, res: Response, next: NextFunction) {
    try {
      if (req.sessionId) {
        await authService.logout(req.sessionId);
      }
      sendSuccess(res, null, 'Sesi berhasil diakhiri', 200);
    } catch (error) {
      next(error);
    }
  }
}

export const authController = new AuthController();
