import { Router } from 'express';
import { regulationsController } from './regulations.controller';
import { authGuard } from '../../middlewares/authGuard';
import { roleGuard } from '../../middlewares/roleGuard';
import { validateRequest } from '../../middlewares/validate';
import { CreateRegulationSchema, UpdateRegulationSchema } from './regulations.validation';

const router = Router();

router.use(authGuard);

// SUPER_ADMIN, OWNER, RESIDENT dapat membaca (OWNER & RESIDENT hanya yang aktif)
router.get('/', roleGuard(['SUPER_ADMIN', 'OWNER', 'RESIDENT']), regulationsController.listRegulations);

// Hanya SUPER_ADMIN yang dapat mengelola peraturan kost global
router.post('/', roleGuard(['SUPER_ADMIN']), validateRequest(CreateRegulationSchema), regulationsController.createRegulation);
router.patch('/:id', roleGuard(['SUPER_ADMIN']), validateRequest(UpdateRegulationSchema), regulationsController.updateRegulation);

export default router;
