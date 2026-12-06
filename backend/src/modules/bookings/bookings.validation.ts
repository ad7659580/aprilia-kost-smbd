import { z } from 'zod';
import { isBookingYear } from '../../core/utils/dateYear';

export const CreateBookingSchema = z.object({
  body: z.object({
    candidateName: z.string({ required_error: 'Nama calon penghuni wajib diisi' }).min(1).max(100),
    contact: z.string({ required_error: 'Nomor kontak WhatsApp wajib diisi' }).min(8).max(15),
    gender: z.enum(['PUTRA', 'PUTRI'], { required_error: 'Gender harus PUTRA atau PUTRI' }),
    roomId: z.string({ required_error: 'ID kamar wajib diisi' }).uuid('ID kamar harus berformat UUID'),
    period: z.coerce.number().refine((val) => val === 3 || val === 6, {
      message: 'Periode sewa hanya boleh 3 atau 6 bulan'
    }),
    plannedCheckin: z.string({ required_error: 'Rencana check-in wajib diisi' }).regex(/^\d{4}-\d{2}-\d{2}$/, 'Format tanggal YYYY-MM-DD').refine(isBookingYear, {
      message: 'Tahun rencana check-in booking harus tahun berjalan atau satu tahun setelahnya'
    }),
    dpAmount: z.coerce.number().positive('Nominal DP harus lebih dari 0'),
    dpDate: z.string({ required_error: 'Tanggal DP wajib diisi' }).regex(/^\d{4}-\d{2}-\d{2}$/, 'Format tanggal YYYY-MM-DD')
  })
});

export const CancelBookingSchema = z.object({
  params: z.object({
    id: z.string().uuid('ID booking harus berformat UUID')
  }),
  body: z.object({
    decisionAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    note: z.string().optional()
  })
});

export const ConvertBookingCheckinSchema = z.object({
  params: z.object({
    id: z.string().uuid('ID booking harus berformat UUID')
  }),
  body: z.object({
    startDate: z.string({ required_error: 'Tanggal mulai sewa wajib diisi' }).regex(/^\d{4}-\d{2}-\d{2}$/, 'Format tanggal YYYY-MM-DD')
  })
});

export const ResolveLapsedBookingSchema = z.object({
  params: z.object({
    id: z.string().uuid('ID booking harus berformat UUID')
  }),
  body: z.object({
    decisionNote: z.string({ required_error: 'Catatan penyelesaian wajib diisi' }).min(1, 'Catatan tidak boleh kosong'),
    today: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional()
  })
});

export const BookingIdParamSchema = z.object({
  params: z.object({
    id: z.string().uuid('ID booking harus berformat UUID')
  })
});
