import { z } from 'zod';

export const CreateOwnerSchema = z.object({
  body: z.object({
    username: z.string().trim().min(3).max(50),
    fullName: z.string().trim().min(2).max(100),
    password: z.string().min(8).max(100)
  })
});

export const UpdateOwnerSchema = z.object({
  params: z.object({
    id: z.string().uuid('OwnerId tidak valid')
  }),
  body: z.object({
    username: z.string().trim().min(3).max(50).optional(),
    fullName: z.string().trim().min(2).max(100).optional(),
    active: z.boolean().optional()
  }).refine(
    (b) => b.username !== undefined || b.fullName !== undefined || b.active !== undefined,
    { message: 'Minimal satu field harus diperbarui' }
  )
});

export const ResetOwnerPasswordSchema = z.object({
  params: z.object({
    id: z.string().uuid('OwnerId tidak valid')
  }),
  body: z.object({
    newPassword: z.string().min(8).max(100)
  })
});
