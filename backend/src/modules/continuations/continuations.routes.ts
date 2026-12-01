import { Router } from 'express';
import { continuationsController } from './continuations.controller';
import { authGuard } from '../../middlewares/authGuard';
import { roleGuard } from '../../middlewares/roleGuard';
import { validateRequest } from '../../middlewares/validate';
import { SetContinuationSchema } from './continuations.validation';

const router = Router();

router.use(authGuard, roleGuard(['OWNER']));

router.get('/due', continuationsController.getContinuationsDue);
router.patch('/residents/:id/continuation', validateRequest(SetContinuationSchema), continuationsController.setContinuationStatus);
router.get('/residents/:id/continuation/whatsapp-link', continuationsController.getWhatsAppLink);

export default router;
