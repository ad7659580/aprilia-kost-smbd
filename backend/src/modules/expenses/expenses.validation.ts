import { z } from 'zod';

const EXPENSE_CATEGORIES = ['Listrik', 'Air', 'Internet', 'Perbaikan umum', 'Lainnya'] as const;

export const CreateExpenseSchema = z.object({
  body: z.object({
    branchId: z.string({ required_error: 'ID cabang wajib diisi' }).uuid('ID cabang harus berformat UUID'),
    expenseDate: z.string({ required_error: 'Tanggal pengeluaran wajib diisi' }).regex(/^\d{4}-\d{2}-\d{2}$/, 'Format tanggal YYYY-MM-DD'),
    category: z.enum(EXPENSE_CATEGORIES, {
      errorMap: () => ({ message: 'Kategori pengeluaran harus salah satu dari: Listrik, Air, Internet, Perbaikan umum, Lainnya' })
    }),
    amount: z.coerce.number().positive('Nominal pengeluaran harus lebih dari 0'),
    description: z.string({ required_error: 'Rincian deskripsi wajib diisi' }).trim().min(1, 'Deskripsi tidak boleh kosong')
  })
});
