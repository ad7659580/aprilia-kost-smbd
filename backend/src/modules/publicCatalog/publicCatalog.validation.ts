import { z } from 'zod';

export const PublicCatalogQuerySchema = z.object({
  query: z
    .object({
      branchId: z.string().uuid('ID cabang harus berupa UUID').optional(),
      branch_id: z.string().uuid('ID cabang harus berupa UUID').optional(),
      boardingType: z.enum(['PUTRA', 'PUTRI', 'CAMPUR']).optional(),
      roomType: z.string().optional(),
      minPrice: z.coerce.number().min(0).optional(),
      maxPrice: z.coerce.number().min(0).optional(),
      min_price: z.coerce.number().min(0).optional(),
      max_price: z.coerce.number().min(0).optional(),
      availability: z.enum(['TERSEDIA', 'SEGERA_KOSONG', 'ALL']).optional().default('ALL')
    })
    .refine(
      (q) => {
        const min = q.minPrice ?? q.min_price;
        const max = q.maxPrice ?? q.max_price;
        return min === undefined || max === undefined || min <= max;
      },
      { message: 'Harga minimum tidak boleh lebih besar dari harga maksimum' }
    )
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
