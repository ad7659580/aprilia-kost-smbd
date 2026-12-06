import { z } from 'zod';

// kamar.Area bertipe DECIMAL(8,2): terima desimal dengan titik atau koma, maksimal 2 angka desimal.
const areaSchema = z.preprocess(
  (val) => (typeof val === 'string' ? val.trim().replace(',', '.') : val),
  z.coerce
    .number({ invalid_type_error: 'Luas kamar harus berupa angka' })
    .positive('Luas kamar harus lebih dari 0')
    .max(999999.99, 'Luas kamar maksimal 999999,99')
    .refine((v) => Number.isInteger(Math.round(v * 100)) && Math.abs(v * 100 - Math.round(v * 100)) < 1e-6, 'Luas kamar maksimal 2 angka desimal')
);

export const GetRoomsQuerySchema = z.object({
  query: z.object({
    branchId: z.string().uuid('ID cabang harus berformat UUID').optional(),
    occupancyStatus: z.enum(['KOSONG', 'TERISI', 'PERAWATAN']).optional(),
    status: z.enum(['KOSONG', 'TERISI', 'PERAWATAN']).optional(),
    page: z.coerce.number().int().min(1).optional(),
    per_page: z.coerce.number().int().min(1).max(100).optional()
  })
});

export const CreateRoomSchema = z.object({
  body: z.object({
    branchId: z.string().uuid('ID cabang harus berformat UUID'),
    roomNo: z.string({ required_error: 'Nomor kamar wajib diisi' }).min(1).max(20),
    rentPrice: z.coerce.number().positive('Harga sewa harus lebih dari 0'),
    roomType: z.string({ required_error: 'Tipe kamar wajib diisi' }).min(1).max(50),
    area: areaSchema,
    occupancyStatus: z.enum(['KOSONG', 'TERISI', 'PERAWATAN']).default('KOSONG')
  })
});

export const UpdateRoomSchema = z.object({
  params: z.object({
    id: z.string().uuid('ID kamar harus berformat UUID')
  }),
  body: z.object({
    roomNo: z.string().min(1).max(20).optional(),
    rentPrice: z.coerce.number().positive('Harga sewa harus lebih dari 0').optional(),
    roomType: z.string().min(1).max(50).optional(),
    area: areaSchema.optional(),
    occupancyStatus: z.enum(['KOSONG', 'TERISI', 'PERAWATAN']).optional()
  })
});

export const CreateFacilitySchema = z.object({
  params: z.object({
    id: z.string().uuid('ID kamar harus berformat UUID')
  }),
  body: z.object({
    facilityType: z.string({ required_error: 'Nama fasilitas wajib diisi' }).min(1).max(100),
    quantity: z.coerce.number().int().min(1, 'Jumlah minimal 1').default(1),
    condition: z.string({ required_error: 'Kondisi wajib diisi' }).min(1).max(50)
  })
});

export const UpdateFacilitySchema = z.object({
  params: z.object({
    id: z.string().uuid('ID kamar harus berformat UUID'),
    facility_id: z.string().uuid('ID fasilitas harus berformat UUID')
  }),
  body: z.object({
    facilityType: z.string().min(1).max(100).optional(),
    quantity: z.coerce.number().int().min(1).optional(),
    condition: z.string().min(1).max(50).optional()
  })
});

export const CreateServiceSchema = z.object({
  params: z.object({
    id: z.string().uuid('ID kamar harus berformat UUID')
  }),
  body: z.object({
    serviceDate: z.string({ required_error: 'Tanggal servis wajib diisi' }),
    description: z.string({ required_error: 'Deskripsi servis wajib diisi' }).min(1),
    cost: z.coerce.number().min(0, 'Biaya servis minimal 0').default(0),
    status: z.enum(['DALAM_PERBAIKAN', 'SELESAI']).default('DALAM_PERBAIKAN'),
    note: z.string().nullable().optional()
  })
});

export const UpdateServiceSchema = z.object({
  params: z.object({
    id: z.string().uuid('ID servis harus berformat UUID')
  }),
  body: z.object({
    serviceDate: z.string().optional(),
    description: z.string().min(1).optional(),
    cost: z.coerce.number().min(0).optional(),
    status: z.enum(['DALAM_PERBAIKAN', 'SELESAI']).optional(),
    note: z.string().nullable().optional()
  })
});

export const UploadPhotoSchema = z.object({
  params: z.object({
    id: z.string().uuid('ID kamar harus berformat UUID')
  }),
  body: z.object({
    caption: z.string().max(1500).optional(),
    isCover: z.preprocess((val) => val === 'true' || val === true, z.boolean()).optional(),
    sortOrder: z.coerce.number().int().min(1).optional()
  })
});

export const UpdatePhotoSchema = z.object({
  params: z.object({
    id: z.string().uuid('ID kamar harus berformat UUID'),
    photo_id: z.string().uuid('ID foto harus berformat UUID')
  }),
  body: z.object({
    caption: z.string().max(1500).optional(),
    isCover: z.preprocess((val) => val === 'true' || val === true, z.boolean()).optional(),
    sortOrder: z.coerce.number().int().min(1).optional()
  })
});

export const PhotoParamSchema = z.object({
  params: z.object({
    id: z.string().uuid('ID kamar harus berformat UUID'),
    photo_id: z.string().uuid('ID foto harus berformat UUID')
  })
});

export const RoomIdParamSchema = z.object({
  params: z.object({
    id: z.string().uuid('ID kamar harus berformat UUID')
  })
});
