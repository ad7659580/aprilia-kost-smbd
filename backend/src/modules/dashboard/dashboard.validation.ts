import { z } from 'zod';

export const GetDashboardQuerySchema = z.object({
  query: z.object({
    branchId: z.string().uuid('ID cabang harus berformat UUID').optional(),
    branch_id: z.string().uuid('ID cabang harus berformat UUID').optional()
  })
});
