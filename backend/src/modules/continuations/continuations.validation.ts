import { z } from 'zod';

export const SetContinuationSchema = z.object({
  params: z.object({
    id: z.string().uuid('ID penghuni harus berformat UUID')
  }),
  body: z.object({
    status: z.enum(['LANJUT', 'TIDAK_LANJUT', 'BELUM_MENJAWAB'], {
      required_error: 'Status kelanjutan harus LANJUT, TIDAK_LANJUT, atau BELUM_MENJAWAB'
    }),
    nextPeriodMonths: z.coerce.number().optional()
  }).refine((data) => {
    if (data.status === 'LANJUT') {
      return data.nextPeriodMonths === 3 || data.nextPeriodMonths === 6;
    }
    return true;
  }, {
    message: 'Periode perpanjangan sewa wajib 3 atau 6 bulan jika status kelanjutan adalah LANJUT',
    path: ['nextPeriodMonths']
  })
});
