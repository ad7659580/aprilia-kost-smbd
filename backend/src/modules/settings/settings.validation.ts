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
    ownerWhatsApp: z.string().max(15, 'OwnerWhatsApp maksimal 15 karakter').nullable().optional()
  })
});

export const BranchIdParamSettingSchema = z.object({
  params: z.object({
    branch_id: z.string().uuid('ID cabang harus berformat UUID')
  })
});
