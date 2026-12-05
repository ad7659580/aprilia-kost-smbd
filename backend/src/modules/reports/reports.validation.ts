import { z } from 'zod';

const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Format tanggal harus YYYY-MM-DD');

export const GetFinanceReportQuerySchema = z.object({
  query: z
    .object({
      branchId: z.string().uuid('ID cabang harus berformat UUID').optional(),
      branch_id: z.string().uuid('ID cabang harus berformat UUID').optional(),
      dateFrom: dateStr.optional(),
      dateTo: dateStr.optional(),
      date_from: dateStr.optional(),
      date_to: dateStr.optional()
    })
    .refine(
      (q) => {
        const from = q.dateFrom ?? q.date_from;
        const to = q.dateTo ?? q.date_to;
        return !from || !to || from <= to;
      },
      { message: 'Tanggal awal (date_from) tidak boleh lebih besar dari tanggal akhir (date_to)' }
    )
});
