import { z } from 'zod';

export const CreateRegulationSchema = z.object({
  body: z.object({
    regulationKey: z
      .string()
      .trim()
      .min(2)
      .max(100)
      .regex(
        /^[A-Z0-9]+(_[A-Z0-9]+)*$/,
        'Kunci peraturan wajib huruf kapital dan dipisahkan underscore (_), contoh: JAM_MALAM'
      ),
    regulationValue: z.string().trim().min(1),
    description: z.string().trim().max(1000).nullable().optional(),
    isActive: z.boolean().optional().default(true)
  })
});

export const UpdateRegulationSchema = z.object({
  params: z.object({
    id: z.string().uuid('RegulationId tidak valid')
  }),
  body: z.object({
    regulationValue: z.string().trim().min(1).optional(),
    description: z.string().trim().max(1000).nullable().optional(),
    isActive: z.boolean().optional()
  }).refine(
    (b) => b.regulationValue !== undefined || b.description !== undefined || b.isActive !== undefined,
    { message: 'Minimal satu field harus diperbarui' }
  )
});
