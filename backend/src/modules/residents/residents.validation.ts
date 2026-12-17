import { z } from 'zod';
import { isCheckinYear } from '../../core/utils/dateYear';
import { isValidRentPeriod, RENT_PERIOD_MESSAGE, RENT_PERIOD_UNITS } from '../../core/utils/rentPeriod';

export const CheckinDirectSchema = z.object({
  body: z.object({
    fullName: z.string({ required_error: 'Nama lengkap wajib diisi' }).min(1).max(100),
    gender: z.enum(['PUTRA', 'PUTRI'], { required_error: 'Gender harus PUTRA atau PUTRI' }),
    whatsapp: z
      .string({ required_error: 'Nomor WhatsApp wajib diisi' })
      .regex(/^62\d{6,13}$/, 'Nomor WhatsApp harus diawali 62 dan terdiri dari 8-15 digit angka'),
    roomId: z.string({ required_error: 'ID kamar wajib diisi' }).uuid('ID kamar harus berformat UUID'),
    startDate: z.string({ required_error: 'Tanggal mulai sewa wajib diisi' }).regex(/^\d{4}-\d{2}-\d{2}$/, 'Format tanggal YYYY-MM-DD').refine(isCheckinYear, {
      message: 'Tahun tanggal check-in harus sama dengan tahun berjalan'
    }),
    period: z.coerce.number(),
    periodUnit: z.enum(RENT_PERIOD_UNITS).default('BULAN'),
  }).refine((data) => isValidRentPeriod(data.period, data.periodUnit), {
    message: RENT_PERIOD_MESSAGE,
    path: ['period']
  })
});

export const CheckoutResidentSchema = z.object({
  params: z.object({
    id: z.string().uuid('ID penghuni harus berformat UUID')
  }),
  body: z.object({
    checkoutDate: z.string({ required_error: 'Tanggal checkout wajib diisi' }).regex(/^\d{4}-\d{2}-\d{2}$/, 'Format tanggal YYYY-MM-DD')
  })
});

export const ResidentIdParamSchema = z.object({
  params: z.object({
    id: z.string().uuid('ID penghuni harus berformat UUID')
  })
});

export const UpdatePinSchema = z.object({
  params: z.object({
    id: z.string().uuid('ID penghuni harus berformat UUID')
  }),
  body: z.object({
    pin: z.string().regex(/^\d{6}$/, 'PIN harus berupa 6 digit angka').optional()
  })
});
