import { Request, Response, NextFunction } from 'express';
import { auditLogsService, AuditLogFilters } from './auditLogs.service';
import { sendSuccess } from '../../core/utils/response';

export class AuditLogsController {
    async getAuditLogs(req: Request, res: Response, next: NextFunction) {
        try {
            const query = req.query as unknown as Partial<AuditLogFilters>;
            const filters: AuditLogFilters = {
                ...query,
                page: Number(query.page ?? 1),
                pageSize: Number(query.pageSize ?? 25),
            };
            const data = await auditLogsService.getAuditLogs(filters);
            sendSuccess(res, data, 'Daftar audit log berhasil diambil', 200);
        } catch (err) {
            next(err);
        }
    }
}

export const auditLogsController = new AuditLogsController();
