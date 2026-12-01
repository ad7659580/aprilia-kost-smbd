import { Router } from 'express';
import { auditLogsController } from './auditLogs.controller';
import { authGuard } from '../../middlewares/authGuard';
import { roleGuard } from '../../middlewares/roleGuard';
import { validateRequest } from '../../middlewares/validate';
import { GetAuditLogsQuerySchema } from './auditLogs.validation';

const router = Router();

router.use(authGuard, roleGuard(['SUPER_ADMIN']));
router.get('/', validateRequest(GetAuditLogsQuerySchema), auditLogsController.getAuditLogs);

export default router;
