import { Router } from 'express';
import { roomsController } from './rooms.controller';
import { authGuard } from '../../middlewares/authGuard';
import { roleGuard } from '../../middlewares/roleGuard';
import { validateRequest } from '../../middlewares/validate';
import { UpdateServiceSchema } from './rooms.validation';

const router = Router();

router.use(authGuard, roleGuard(['OWNER']));

router.patch('/:id', validateRequest(UpdateServiceSchema), roomsController.updateService);

export default router;
