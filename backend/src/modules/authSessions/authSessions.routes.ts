import { Router } from 'express';
import { authSessionsController } from './authSessions.controller';
import { authGuard } from '../../middlewares/authGuard';
import { roleGuard } from '../../middlewares/roleGuard';
import { validateRequest } from '../../middlewares/validate';
import {
    GetAuthSessionsQuerySchema,
    AuthSessionIdParamSchema,
} from './authSessions.validation';

const router = Router();

router.use(authGuard, roleGuard(['SUPER_ADMIN']));
router.get('/', validateRequest(GetAuthSessionsQuerySchema), authSessionsController.getAuthSessions);
router.delete('/:id', validateRequest(AuthSessionIdParamSchema), authSessionsController.revokeAuthSession);

export default router;
