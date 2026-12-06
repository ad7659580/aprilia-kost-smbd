import { z } from 'zod';

export const CreateViolationTypeSchema = z.object({
  body: z.object({
    name: z.string().trim().min(2).max(100),
    description: z.string().trim().max(1000).nullable().optional(),
    fineAmount: z.number().int().gt(0, 'Nominal denda harus lebih dari Rp0'),
    isActive: z.boolean().optional().default(true)
  })
});

export const UpdateViolationTypeSchema = z.object({
  params: z.object({
    id: z.string().uuid('ViolationTypeId tidak valid')
  }),
  body: z.object({
    name: z.string().trim().min(2).max(100).optional(),
    description: z.string().trim().max(1000).nullable().optional(),
    fineAmount: z.number().int().gt(0, 'Nominal denda harus lebih dari Rp0').optional(),
    isActive: z.boolean().optional()
  }).refine(
    (b) => b.name !== undefined || b.description !== undefined || b.fineAmount !== undefined || b.isActive !== undefined,
    { message: 'Minimal satu field harus diperbarui' }
  )
});

export const RecordResidentViolationSchema = z.object({
  body: z.object({
    residentId: z.string().uuid('ResidentId tidak valid'),
    branchId: z.string().uuid('BranchId tidak valid'),
    violationTypeId: z.string().uuid('ViolationTypeId tidak valid'),
    occurredAt: z.string().datetime().optional(),
    notes: z.string().trim().max(1500).nullable().optional()
  })
});

export const UpdateViolationStatusSchema = z.object({
  params: z.object({
    id: z.string().uuid('ViolationId tidak valid')
  }),
  body: z.object({
    status: z.enum(['DICATAT', 'DIBAYAR', 'DIBATALKAN']),
    notes: z.string().trim().max(1500).nullable().optional()
  })
});
