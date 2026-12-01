import { z } from 'zod';

export const CreateBranchSchema = z.object({
  body: z.object({
    branchCode: z.string({ required_error: 'Kode cabang wajib diisi' }).min(1).max(20),
    name: z.string({ required_error: 'Nama cabang wajib diisi' }).min(1).max(100),
    address: z.string({ required_error: 'Alamat cabang wajib diisi' }).min(1),
    boardingType: z.enum(['PUTRA', 'PUTRI', 'CAMPUR'], {
      required_error: 'Jenis kost cabang harus PUTRA, PUTRI, atau CAMPUR'
    })
  })
});

export const UpdateBranchSchema = z.object({
  params: z.object({
    id: z.string().uuid('ID cabang harus berformat UUID')
  }),
  body: z.object({
    branchCode: z.string().min(1).max(20).optional(),
    name: z.string().min(1).max(100).optional(),
    address: z.string().min(1).optional(),
    boardingType: z.enum(['PUTRA', 'PUTRI', 'CAMPUR']).optional()
  })
});

export const BranchIdParamSchema = z.object({
  params: z.object({
    id: z.string().uuid('ID cabang harus berformat UUID')
  })
});
