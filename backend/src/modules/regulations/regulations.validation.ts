import { z } from 'zod';

const RegulationKeySchema = z
      .string()
      .trim()
      .min(2)
      .max(100)
      .regex(
        /^[A-Z0-9]+(_[A-Z0-9]+)*$/,
        'Kunci peraturan wajib huruf kapital dan dipisahkan underscore (_), contoh: JAM_MALAM'
      );

// Tanggal berlaku format YYYY-MM-DD
const EffectiveDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Tanggal berlaku wajib berformat YYYY-MM-DD')
  .refine((v) => !Number.isNaN(Date.parse(`${v}T00:00:00Z`)), 'Tanggal berlaku tidak valid')
  // Rentang yang diizinkan: 1 Januari 2026 s.d. 31 Desember 2027
  .refine(
    (v) => v >= '2026-01-01' && v <= '2027-12-31',
    'Tanggal berlaku harus antara 1 Januari 2026 dan 31 Desember 2027'
  );

export const CreateRegulationSchema = z.object({
  body: z.object({
    regulationKey: RegulationKeySchema,
    regulationValue: z.string().trim().min(1),
    description: z.string().trim().max(1000).nullable().optional(),
    isActive: z.boolean().optional().default(true),
    effectiveAt: EffectiveDateSchema.optional()
  })
});

export const UpdateRegulationSchema = z.object({
  params: z.object({
    id: z.string().uuid('RegulationId tidak valid')
  }),
  body: z.object({
    regulationKey: RegulationKeySchema.optional(),
    regulationValue: z.string().trim().min(1).optional(),
    effectiveAt: EffectiveDateSchema.optional(),
    description: z.string().trim().max(1000).nullable().optional(),
    isActive: z.boolean().optional()
  }).refine(
    (b) => b.regulationKey !== undefined || b.effectiveAt !== undefined || b.regulationValue !== undefined || b.description !== undefined || b.isActive !== undefined,
    { message: 'Minimal satu field harus diperbarui' }
  )
});
