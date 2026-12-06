import { Router } from 'express';
import { paymentsController, upload } from './payments.controller';
import { authGuard } from '../../middlewares/authGuard';
import { roleGuard } from '../../middlewares/roleGuard';
import { validateRequest } from '../../middlewares/validate';
import {
  CashPaymentSchema,
  VerifyPaymentSchema,
  RejectPaymentSchema,
  PaymentIdParamSchema
} from './payments.validation';

const router = Router();

// Endpoint untuk Pemilik (Owner)
router.post('/cash', authGuard, roleGuard(['OWNER']), validateRequest(CashPaymentSchema), paymentsController.recordCashPayment);

router.get(
  '/summary',
  authGuard,
  roleGuard(['OWNER']),
  paymentsController.getPaymentSummary,
);

router.get('/pending', authGuard, roleGuard(['OWNER']), paymentsController.getPendingPayments);
router.get('/history', authGuard, roleGuard(['OWNER']), paymentsController.getPaymentHistory); router.post('/:id/verify', authGuard, roleGuard(['OWNER']), validateRequest(VerifyPaymentSchema), paymentsController.verifyPayment);
router.post('/:id/reject', authGuard, roleGuard(['OWNER']), validateRequest(RejectPaymentSchema), paymentsController.rejectPayment);

// Endpoint preview dan download bukti transfer untuk Pemilik
router.get(
  '/:id/proof/download',
  authGuard,
  roleGuard(['OWNER']),
  validateRequest(PaymentIdParamSchema),
  paymentsController.downloadProof
);

router.get(
  '/:id/proof',
  authGuard,
  roleGuard(['OWNER']),
  validateRequest(PaymentIdParamSchema),
  paymentsController.previewProof
);

// Endpoint upload bukti transfer untuk Penghuni
router.post(
  '/:id/proof',
  authGuard,
  roleGuard(['RESIDENT']),
  validateRequest(PaymentIdParamSchema),
  upload.single('proof'),
  paymentsController.uploadProof
);

export default router;
