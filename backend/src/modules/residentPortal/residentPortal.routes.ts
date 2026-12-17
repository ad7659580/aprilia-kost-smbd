import { Router } from 'express';
import { residentPortalController } from './residentPortal.controller';
import { complaintsController, complaintUpload } from '../complaints/complaints.controller';
import { authGuard } from '../../middlewares/authGuard';
import { roleGuard } from '../../middlewares/roleGuard';
import { validateRequest } from '../../middlewares/validate';
import { CreateComplaintSchema, ComplaintIdParamSchema } from '../complaints/complaints.validation';

const router = Router();

router.use(authGuard, roleGuard(['RESIDENT']));

router.get('/invoices', residentPortalController.getInvoices);
router.get('/payments', residentPortalController.getPayments);
router.get('/booking-dp', residentPortalController.getBookingDpTransactions);
router.get('/receipts', residentPortalController.getReceipts);
router.get('/contact-info', residentPortalController.getContactInfo);
router.get('/facilities', residentPortalController.getFacilities);
router.get('/services', residentPortalController.getServices);

// PRD Modul 12.4: Keluhan Fasilitas oleh Penghuni Sendiri
router.get('/complaints', complaintsController.getMyComplaints);
router.post(
  '/complaints',
  complaintUpload,
  validateRequest(CreateComplaintSchema),
  complaintsController.createComplaint
);
// Penghuni membuka kembali foto keluhan miliknya sendiri
router.get(
  '/complaints/:id/photo',
  validateRequest(ComplaintIdParamSchema),
  complaintsController.previewMyPhoto
);

export default router;
