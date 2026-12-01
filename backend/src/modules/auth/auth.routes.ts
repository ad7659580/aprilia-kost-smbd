import { Router } from 'express';
import { authController } from './auth.controller';
import { validateRequest } from '../../middlewares/validate';
import { SuperAdminLoginSchema, OwnerLoginSchema, ResidentLoginSchema } from './auth.validation';
import { authGuard } from '../../middlewares/authGuard';

const router = Router();

router.post('/super-admin/login', validateRequest(SuperAdminLoginSchema), authController.superAdminLogin);
router.post('/owner/login', validateRequest(OwnerLoginSchema), authController.ownerLogin);
router.post('/resident/login', validateRequest(ResidentLoginSchema), authController.residentLogin);
router.post('/logout', authGuard, authController.logout);

export default router;
