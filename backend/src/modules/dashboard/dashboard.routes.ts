import { Router } from 'express';
import { dashboardController } from './dashboard.controller';
import { authGuard } from '../../middlewares/authGuard';
import { roleGuard } from '../../middlewares/roleGuard';
import { validateRequest } from '../../middlewares/validate';
import { GetDashboardQuerySchema } from './dashboard.validation';

const router = Router();

router.use(authGuard, roleGuard(['OWNER']));

router.get(
  '/',
  validateRequest(GetDashboardQuerySchema, {
    fieldErrorCodes: {
      'query.branch_id': 'ERR-VAL-08',
      'query.branchId': 'ERR-VAL-08'
    }
  }),
  dashboardController.getDashboard
);

export default router;
