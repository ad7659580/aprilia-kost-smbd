import { Router } from 'express';
import { settingsController } from './settings.controller';
import { authGuard } from '../../middlewares/authGuard';
import { roleGuard } from '../../middlewares/roleGuard';
import { validateRequest } from '../../middlewares/validate';
import { UpdateSettingsSchema, BranchIdParamSettingSchema } from './settings.validation';

const router = Router();

router.use(authGuard, roleGuard(['OWNER']));

router.get('/:branch_id', validateRequest(BranchIdParamSettingSchema), settingsController.getSettings);
router.patch('/:branch_id', validateRequest(UpdateSettingsSchema), settingsController.updateSettings);

export default router;
