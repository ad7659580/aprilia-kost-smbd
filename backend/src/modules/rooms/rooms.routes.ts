import { Router } from 'express';
import { roomsController, photoUpload } from './rooms.controller';
import { authGuard } from '../../middlewares/authGuard';
import { roleGuard } from '../../middlewares/roleGuard';
import { validateRequest } from '../../middlewares/validate';
import {
  GetRoomsQuerySchema,
  CreateRoomSchema,
  UpdateRoomSchema,
  CreateFacilitySchema,
  UpdateFacilitySchema,
  CreateServiceSchema,
  UploadPhotoSchema,
  UpdatePhotoSchema,
  PhotoParamSchema,
  RoomIdParamSchema
} from './rooms.validation';

const router = Router();

router.use(authGuard, roleGuard(['OWNER']));

// Kamar
router.get('/', validateRequest(GetRoomsQuerySchema), roomsController.getAllRooms);
router.post('/', validateRequest(CreateRoomSchema), roomsController.createRoom);
router.get('/:id', roomsController.getRoomById);
router.patch('/:id', validateRequest(UpdateRoomSchema), roomsController.updateRoom);
// Hapus hanya untuk SUPER_ADMIN (OWNER/admin tidak boleh menghapus apa pun)
router.delete('/:id', roleGuard(['SUPER_ADMIN']), validateRequest(RoomIdParamSchema), roomsController.deleteRoom);
router.get('/:id/price-history', roomsController.getPriceHistory);

// Fasilitas
router.get('/:id/facilities', roomsController.getFacilities);
router.post('/:id/facilities', validateRequest(CreateFacilitySchema), roomsController.addFacility);
router.patch('/:id/facilities/:facility_id', validateRequest(UpdateFacilitySchema), roomsController.updateFacility);

// Servis Kamar
router.get('/:id/services', roomsController.getServices);
router.post('/:id/services', validateRequest(CreateServiceSchema), roomsController.addService);

// Foto Kamar (PRD Modul 13.5)
router.get('/:id/photos', validateRequest(RoomIdParamSchema), roomsController.getPhotos);
router.post('/:id/photos', photoUpload, validateRequest(UploadPhotoSchema), roomsController.uploadPhoto);
router.patch('/:id/photos/:photo_id', validateRequest(UpdatePhotoSchema), roomsController.updatePhoto);
router.delete('/:id/photos/:photo_id', roleGuard(['SUPER_ADMIN']), validateRequest(PhotoParamSchema), roomsController.deletePhoto);

export default router;
