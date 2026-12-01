import { Router } from 'express';
import { invoicesController } from './invoices.controller';
import { authGuard } from '../../middlewares/authGuard';
import { roleGuard } from '../../middlewares/roleGuard';
import { validateRequest } from '../../middlewares/validate';
import { GetInvoicesQuerySchema, InvoiceIdParamSchema } from './invoices.validation';
import { SubmitTransferPaymentSchema } from '../payments/payments.validation';

const router = Router();

// Endpoint Owner dan Resident melihat tagihan (scoping berlaku)
router.get('/', authGuard, roleGuard(['OWNER', 'RESIDENT']), validateRequest(GetInvoicesQuerySchema), invoicesController.getAllInvoices);
router.get('/:id', authGuard, roleGuard(['OWNER', 'RESIDENT']), validateRequest(InvoiceIdParamSchema), invoicesController.getInvoiceById);

// Endpoint Penghuni mengajukan pembayaran transfer (POST /invoices/:id/payments)
router.post(
  '/:id/payments',
  authGuard,
  roleGuard(['RESIDENT']),
  validateRequest(SubmitTransferPaymentSchema),
  invoicesController.submitPayment
);

export default router;
