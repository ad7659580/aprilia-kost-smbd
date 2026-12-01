import { Router } from 'express';
import { complaintsController } from './complaints.controller';
import { authGuard } from '../../middlewares/authGuard';
import { roleGuard } from '../../middlewares/roleGuard';
import { validateRequest } from '../../middlewares/validate';
import { UpdateComplaintSchema, ComplaintIdParamSchema } from './complaints.validation';

const router = Router();

// Endpoint Owner
router.use(authGuard);

router.get('/', roleGuard(['OWNER']), complaintsController.getAllComplaints);

router.get(
    '/:id/photo',
    roleGuard(['OWNER']),
    validateRequest(ComplaintIdParamSchema),
    complaintsController.previewPhoto
);

router.get(
    '/:id/photo/download',
    roleGuard(['OWNER']),
    validateRequest(ComplaintIdParamSchema),
    complaintsController.downloadPhoto
);

router.get(
    '/:id',
    roleGuard(['OWNER', 'RESIDENT']),
    validateRequest(ComplaintIdParamSchema),
    complaintsController.getComplaintById
);
router.patch('/:id', roleGuard(['OWNER']), validateRequest(UpdateComplaintSchema), complaintsController.updateComplaint);
router.get('/:id/whatsapp-link', roleGuard(['OWNER']), validateRequest(ComplaintIdParamSchema), complaintsController.getWhatsAppLink);

export default router;
