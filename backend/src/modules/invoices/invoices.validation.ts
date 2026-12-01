import { z } from 'zod';

export const GetInvoicesQuerySchema = z.object({
  query: z.object({
    status: z.enum(['BELUM_DIBAYAR', 'TUNGGAK', 'MENUNGGU_VERIFIKASI', 'LUNAS']).optional(),
    branchId: z.string().uuid().optional(),
    checkInId: z.string().uuid().optional()
  })
});

export const InvoiceIdParamSchema = z.object({
  params: z.object({
    id: z.string().uuid('ID tagihan harus berformat UUID')
  })
});
