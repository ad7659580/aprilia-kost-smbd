import { Router } from 'express';
import { bookingsController } from './bookings.controller';
import { authGuard } from '../../middlewares/authGuard';
import { roleGuard } from '../../middlewares/roleGuard';
import { validateRequest } from '../../middlewares/validate';
import {
  CreateBookingSchema,
  CancelBookingSchema,
  ConvertBookingCheckinSchema,
  ResolveLapsedBookingSchema,
  BookingIdParamSchema
} from './bookings.validation';

const router = Router();

router.use(authGuard, roleGuard(['OWNER']));

router.get('/', bookingsController.getAllBookings);
router.post('/', validateRequest(CreateBookingSchema), bookingsController.createBooking);
router.get('/:id', validateRequest(BookingIdParamSchema), bookingsController.getBookingById);
router.post('/:id/cancel', validateRequest(CancelBookingSchema), bookingsController.cancelBooking);
router.post('/:id/convert-check-in', validateRequest(ConvertBookingCheckinSchema), bookingsController.convertBooking);
router.post('/:id/resolve-lapsed', validateRequest(ResolveLapsedBookingSchema), bookingsController.resolveLapsed);
router.get('/:id/whatsapp-link', validateRequest(BookingIdParamSchema), bookingsController.getWhatsAppLink);

export default router;
