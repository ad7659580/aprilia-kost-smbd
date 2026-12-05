import { Router } from 'express';
import { publicCatalogController } from './publicCatalog.controller';
import { validateRequest } from '../../middlewares/validate';
import {
  PublicCatalogQuerySchema,
  PublicRoomIdParamSchema,
  PublicPhotoIdParamSchema
} from './publicCatalog.validation';

const router = Router();

// Endpoint publik tanpa otorisasi token (bebas diakses siapapun)
router.get(
  '/rooms',
  validateRequest(PublicCatalogQuerySchema, {
    fieldErrorCodes: {
      'query.min_price': 'ERR-VAL-08',
      'query.max_price': 'ERR-VAL-08',
      'query.minPrice': 'ERR-VAL-08',
      'query.maxPrice': 'ERR-VAL-08',
      query: 'ERR-VAL-08'
    }
  }),
  publicCatalogController.getPublicRooms
);
router.get('/rooms/:room_id', validateRequest(PublicRoomIdParamSchema), publicCatalogController.getPublicRoomById);
router.get('/rooms/:room_id/photos/:photo_id', validateRequest(PublicPhotoIdParamSchema), publicCatalogController.getPublicPhoto);
router.get('/rooms/:room_id/whatsapp-link', validateRequest(PublicRoomIdParamSchema), publicCatalogController.getWhatsAppLink);

export default router;
