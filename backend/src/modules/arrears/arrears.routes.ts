import { Router } from 'express';
import { arrearsController } from './arrears.controller';
import { authGuard } from '../../middlewares/authGuard';
import { roleGuard } from '../../middlewares/roleGuard';

const router = Router();

router.use(authGuard, roleGuard(['OWNER']));

router.get('/', arrearsController.getArrears);
router.get('/:invoice_id/whatsapp-link', arrearsController.getWhatsAppLink);

export default router;
