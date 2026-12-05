import { Router } from 'express';
import { reportsController } from './reports.controller';
import { authGuard } from '../../middlewares/authGuard';
import { roleGuard } from '../../middlewares/roleGuard';
import { validateRequest } from '../../middlewares/validate';
import { GetFinanceReportQuerySchema } from './reports.validation';

const router = Router();

router.use(authGuard, roleGuard(['OWNER']));

router.get('/finance', validateRequest(GetFinanceReportQuerySchema), reportsController.getFinanceReport);

export default router;
