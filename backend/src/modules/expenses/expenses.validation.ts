import { z } from 'zod';

export const CreateExpenseSchema = z.object({
  body: z.object({
    branchId: z.string({ required_error: 'ID cabang wajib diisi' }).uuid('ID cabang harus berformat UUID'),
    expenseDate: z.string({ required_error: 'Tanggal pengeluaran wajib diisi' }).regex(/^\d{4}-\d{2}-\d{2}$/, 'Format tanggal YYYY-MM-DD'),
    category: z.string({ required_error: 'Kategori pengeluaran wajib diisi' }).min(1).max(50),
    amount: z.coerce.number().positive('Nominal pengeluaran harus lebih dari 0'),
    description: z.string({ required_error: 'Rincian deskripsi wajib diisi' }).min(1, 'Deskripsi tidak boleh kosong')
  })
});
