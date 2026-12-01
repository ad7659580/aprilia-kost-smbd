import { Router } from 'express';
import { violationsController } from './violations.controller';
import { authGuard } from '../../middlewares/authGuard';
import { roleGuard } from '../../middlewares/roleGuard';
import { validateRequest } from '../../middlewares/validate';
import {
  CreateViolationTypeSchema,
  UpdateViolationTypeSchema,
  RecordResidentViolationSchema,
  UpdateViolationStatusSchema
} from './violations.validation';

const router = Router();

router.use(authGuard);

// Jenis pelanggaran & nominal denda
router.get('/types', roleGuard(['SUPER_ADMIN', 'OWNER', 'RESIDENT']), violationsController.listTypes);
router.post('/types', roleGuard(['SUPER_ADMIN']), validateRequest(CreateViolationTypeSchema), violationsController.createType);
router.patch('/types/:id', roleGuard(['SUPER_ADMIN']), validateRequest(UpdateViolationTypeSchema), violationsController.updateType);

// Riwayat pelanggaran penghuni
router.get('/my', roleGuard(['RESIDENT']), violationsController.listMyViolations);
router.get('/', roleGuard(['OWNER', 'SUPER_ADMIN']), violationsController.listAllViolations);
router.post('/', roleGuard(['OWNER', 'SUPER_ADMIN']), validateRequest(RecordResidentViolationSchema), violationsController.recordViolation);
router.patch('/:id/status', roleGuard(['OWNER', 'SUPER_ADMIN']), validateRequest(UpdateViolationStatusSchema), violationsController.updateViolationStatus);

export default router;
