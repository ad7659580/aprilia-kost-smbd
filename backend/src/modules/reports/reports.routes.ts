import { Router } from 'express';
import { reportsController } from './reports.controller';
import { authGuard } from '../../middlewares/authGuard';
import { roleGuard } from '../../middlewares/roleGuard';

const router = Router();

router.use(authGuard, roleGuard(['OWNER']));

router.get('/finance', reportsController.getFinanceReport);

export default router;
