import { z } from 'zod';

const DateOnlySchema = z.string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Tanggal harus berformat YYYY-MM-DD')
    .refine((value) => {
        const date = new Date(`${value}T00:00:00.000Z`);
        return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
    }, 'Tanggal kalender tidak valid');

export const GetAuthSessionsQuerySchema = z.object({
    query: z.object({
        dateFrom: DateOnlySchema.optional(),
        dateTo: DateOnlySchema.optional(),
        actorType: z.enum(['SUPER_ADMIN', 'OWNER', 'RESIDENT']).optional(),
        actorId: z.string().uuid('ActorId harus berformat UUID').optional(),
        status: z.enum(['ACTIVE', 'REVOKED', 'EXPIRED', 'IDLE_TIMEOUT']).optional(),
        page: z.coerce.number().int().min(1).max(1_000_000).default(1),
        pageSize: z.coerce.number().int().min(1).max(100).default(25),
    }).refine(
        (query) => !query.dateFrom || !query.dateTo || query.dateFrom <= query.dateTo,
        { message: 'dateFrom tidak boleh setelah dateTo', path: ['dateTo'] },
    ),
});

export const AuthSessionIdParamSchema = z.object({
    params: z.object({
        id: z.string().uuid('ID sesi harus berformat UUID'),
    }),
});
