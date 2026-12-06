import { Router } from 'express';
import { branchesController } from './branches.controller';
import { authGuard } from '../../middlewares/authGuard';
import { roleGuard } from '../../middlewares/roleGuard';
import { validateRequest } from '../../middlewares/validate';
import { CreateBranchSchema, UpdateBranchSchema, BranchIdParamSchema } from './branches.validation';

const router = Router();

router.use(authGuard, roleGuard(['OWNER']));

router.get('/', branchesController.getAllBranches);
router.post('/', validateRequest(CreateBranchSchema), branchesController.createBranch);
router.get('/:id', validateRequest(BranchIdParamSchema), branchesController.getBranchById);
router.patch('/:id', validateRequest(UpdateBranchSchema), branchesController.updateBranch);
router.delete('/:id', validateRequest(BranchIdParamSchema), branchesController.deleteBranch);

export default router;
