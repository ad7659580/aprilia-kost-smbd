import { z } from 'zod';
import { isValidRentPeriod, RENT_PERIOD_MESSAGE, RENT_PERIOD_UNITS } from '../../core/utils/rentPeriod';

export const SetContinuationSchema = z.object({
  params: z.object({
    id: z.string().uuid('ID penghuni harus berformat UUID')
  }),
  body: z.object({
    status: z.enum(['LANJUT', 'TIDAK_LANJUT', 'BELUM_MENJAWAB'], {
      required_error: 'Status kelanjutan harus LANJUT, TIDAK_LANJUT, atau BELUM_MENJAWAB'
    }),
    nextPeriodMonths: z.coerce.number().optional(),
    nextPeriodUnit: z.enum(RENT_PERIOD_UNITS).default('BULAN')
  }).refine((data) => {
    if (data.status === 'LANJUT') {
      return isValidRentPeriod(data.nextPeriodMonths, data.nextPeriodUnit);
    }
    return true;
  }, {
    message: `${RENT_PERIOD_MESSAGE} jika status kelanjutan adalah LANJUT`,
    path: ['nextPeriodMonths']
  })
});
