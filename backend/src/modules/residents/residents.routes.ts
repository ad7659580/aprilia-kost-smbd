import { Router } from 'express';
import { residentsController } from './residents.controller';
import { continuationsController } from '../continuations/continuations.controller';
import { authGuard } from '../../middlewares/authGuard';
import { roleGuard } from '../../middlewares/roleGuard';
import { validateRequest } from '../../middlewares/validate';
import {
  CheckinDirectSchema,
  CheckoutResidentSchema,
  ResidentIdParamSchema,
  UpdatePinSchema
} from './residents.validation';
import { SetContinuationSchema } from '../continuations/continuations.validation';

const router = Router();

router.use(authGuard, roleGuard(['OWNER']));

router.get('/', residentsController.getAllResidents);
router.post(
  '/check-in',
  validateRequest(CheckinDirectSchema, { fieldErrorCodes: { 'body.whatsapp': 'ERR-WA-01' } }),
  residentsController.checkinDirect
);
router.post('/:id/check-out', validateRequest(CheckoutResidentSchema), residentsController.checkoutResident);
router.get('/:id/pin', validateRequest(ResidentIdParamSchema), residentsController.revealPin);
router.patch('/:id/pin', validateRequest(UpdatePinSchema), residentsController.updatePin);

// Penyesuaian kontrak PRD: /residents/:resident_id/continuation
router.patch('/:id/continuation', validateRequest(SetContinuationSchema), continuationsController.setContinuationStatus);
router.get('/:id/continuation/whatsapp-link', validateRequest(ResidentIdParamSchema), continuationsController.getWhatsAppLink);

export default router;
