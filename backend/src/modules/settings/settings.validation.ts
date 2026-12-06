import { z } from 'zod';

export const UpdateSettingsSchema = z.object({
  params: z.object({
    branch_id: z.string().uuid('ID cabang harus berformat UUID')
  }),
  body: z.object({
    confirmationDays: z.coerce.number().int().positive('ConfirmationDays harus bilangan bulat positif').optional(),
    cancellationDays: z.coerce.number().int().positive('CancellationDays harus bilangan bulat positif').optional(),
    reminderDays: z.coerce.number().int().positive('ReminderDays harus bilangan bulat positif').optional(),
    bankAccount: z.string().min(1, 'BankAccount tidak boleh kosong').optional(),
    ownerWhatsApp: z.preprocess(
      (val) => (typeof val === 'string' && val.trim() === '' ? null : typeof val === 'string' ? val.trim() : val),
      z
        .string()
        .regex(/^62\d{6,13}$/, 'Nomor WhatsApp pemilik harus berupa angka, diawali 62, dan terdiri dari 8-15 digit')
        .nullable()
        .optional()
    )
  })
});

export const BranchIdParamSettingSchema = z.object({
  params: z.object({
    branch_id: z.string().uuid('ID cabang harus berformat UUID')
  })
});
