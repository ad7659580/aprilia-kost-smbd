import { z } from 'zod';

export const PublicCatalogQuerySchema = z.object({
  query: z.object({
    branchId: z.string().uuid('ID cabang harus berupa UUID').optional(),
    boardingType: z.enum(['PUTRA', 'PUTRI', 'CAMPUR']).optional(),
    roomType: z.string().optional(),
    minPrice: z.coerce.number().min(0).optional(),
    maxPrice: z.coerce.number().min(0).optional(),
    availability: z.enum(['TERSEDIA', 'SEGERA_KOSONG', 'ALL']).optional().default('ALL')
  })
});

export const PublicRoomIdParamSchema = z.object({
  params: z.object({
    room_id: z.string().uuid('ID kamar harus berupa UUID')
  })
});

export const PublicPhotoIdParamSchema = z.object({
  params: z.object({
    room_id: z.string().uuid('ID kamar harus berupa UUID'),
    photo_id: z.string().uuid('ID foto harus berupa UUID')
  })
});
