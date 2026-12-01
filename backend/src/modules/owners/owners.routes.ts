import { Router } from 'express';
import { ownersController } from './owners.controller';
import { authGuard } from '../../middlewares/authGuard';
import { roleGuard } from '../../middlewares/roleGuard';
import { validateRequest } from '../../middlewares/validate';
import { CreateOwnerSchema, UpdateOwnerSchema, ResetOwnerPasswordSchema } from './owners.validation';

const router = Router();

// Hanya SUPER_ADMIN yang boleh mengelola akun OWNER
router.use(authGuard, roleGuard(['SUPER_ADMIN']));

router.get('/', ownersController.listOwners);
router.post('/', validateRequest(CreateOwnerSchema), ownersController.createOwner);
router.patch('/:id', validateRequest(UpdateOwnerSchema), ownersController.updateOwner);
router.post('/:id/reset-password', validateRequest(ResetOwnerPasswordSchema), ownersController.resetOwnerPassword);

export default router;
