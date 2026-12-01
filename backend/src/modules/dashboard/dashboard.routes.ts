import { Router } from 'express';
import { dashboardController } from './dashboard.controller';
import { authGuard } from '../../middlewares/authGuard';
import { roleGuard } from '../../middlewares/roleGuard';

const router = Router();

router.use(authGuard, roleGuard(['OWNER']));

router.get('/', dashboardController.getDashboard);

export default router;
