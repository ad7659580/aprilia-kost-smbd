import { Router } from 'express';
import { receiptsController } from './receipts.controller';
import { authGuard } from '../../middlewares/authGuard';
import { roleGuard } from '../../middlewares/roleGuard';

const router = Router();

router.use(authGuard);

// Dapat diakses oleh OWNER (semua kuitansi) dan RESIDENT (kuitansi miliknya)
router.get('/', roleGuard(['OWNER', 'RESIDENT']), receiptsController.getAllReceipts);
router.get('/:id/download', roleGuard(['OWNER', 'RESIDENT']), receiptsController.downloadReceipt);

export default router;
