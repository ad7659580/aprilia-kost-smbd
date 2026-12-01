import { Request, Response, NextFunction } from 'express';
import { authSessionsService, AuthSessionFilters } from './authSessions.service';
import { sendSuccess } from '../../core/utils/response';

export class AuthSessionsController {
    async getAuthSessions(req: Request, res: Response, next: NextFunction) {
        try {
            const query = req.query as unknown as Partial<AuthSessionFilters>;
            const filters: AuthSessionFilters = {
                ...query,
                page: Number(query.page ?? 1),
                pageSize: Number(query.pageSize ?? 25),
            };
            const data = await authSessionsService.getAuthSessions(filters, req.sessionId);
            sendSuccess(res, data, 'Daftar sesi login berhasil diambil', 200);
        } catch (err) {
            next(err);
        }
    }

    async revokeAuthSession(req: Request, res: Response, next: NextFunction) {
        try {
            const actorId = req.user!.sub;
            const actorType = req.user!.role === 'OWNER' ? 'OWNER' : 'SUPER_ADMIN';
            const data = await authSessionsService.revokeAuthSession(req.params.id, actorId, actorType);
            sendSuccess(res, data, data.message, 200);
        } catch (err) {
            next(err);
        }
    }
}

export const authSessionsController = new AuthSessionsController();
