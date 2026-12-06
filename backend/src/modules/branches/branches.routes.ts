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
// Hapus hanya untuk SUPER_ADMIN
router.delete('/:id', roleGuard(['SUPER_ADMIN']), validateRequest(BranchIdParamSchema), branchesController.deleteBranch);

export default router;
