import { z } from 'zod';

export const CreateComplaintSchema = z.object({
  body: z.object({
    facilityId: z.string().uuid('ID fasilitas harus berupa UUID').optional().nullable(),
    facility_id: z.string().uuid('ID fasilitas harus berupa UUID').optional().nullable(),
    description: z.string({ required_error: 'Deskripsi keluhan wajib diisi' }).min(1, 'Deskripsi tidak boleh kosong').max(1500)
  })
});

export const UpdateComplaintSchema = z.object({
  params: z.object({
    id: z.string().uuid('ID keluhan harus berupa UUID')
  }),
  body: z.object({
    status: z.enum(['DIPROSES', 'SELESAI', 'DITOLAK'], {
      required_error: 'Status harus DIPROSES, SELESAI, atau DITOLAK'
    }),
    note: z.string().max(500).optional().nullable(),
    serviceId: z.string().uuid('ID servis harus berupa UUID').optional().nullable()
  }).refine((data) => {
    if (data.status === 'DITOLAK' && (!data.note || data.note.trim() === '')) {
      return false;
    }
    return true;
  }, {
    message: 'Alasan penolakan wajib diisi jika status keluhan DITOLAK',
    path: ['note']
  })
});

export const ComplaintIdParamSchema = z.object({
  params: z.object({
    id: z.string().uuid('ID keluhan harus berupa UUID')
  })
});
