import { getDbPool, mssql } from '../../core/database/pool';

export interface AuditLogFilters {
    dateFrom?: string;
    dateTo?: string;
    actorType?: 'SUPER_ADMIN' | 'OWNER' | 'RESIDENT' | 'SYSTEM' | 'ANONYMOUS';
    actorId?: string;
    eventType?: string;
    resourceType?: string;
    result?: string;
    page: number;
    pageSize: number;
}

export class AuditLogsService {
    async getAuditLogs(filters: AuditLogFilters) {
        const pool = await getDbPool();
        const request = pool.request();
        const conditions: string[] = ['1 = 1'];

        if (filters.dateFrom) {
            request.input('dateFrom', mssql.VarChar(10), filters.dateFrom);
            conditions.push('a.OccurredAt >= CONVERT(date, @dateFrom, 23)');
        }

        if (filters.dateTo) {
            request.input('dateTo', mssql.VarChar(10), filters.dateTo);
            conditions.push('a.OccurredAt < DATEADD(day, 1, CONVERT(date, @dateTo, 23))');
        }

        if (filters.actorType) {
            request.input('actorType', mssql.NVarChar(30), filters.actorType);
            conditions.push('a.ActorType = @actorType');
        }

        if (filters.actorId) {
            request.input('actorId', mssql.UniqueIdentifier, filters.actorId);
            conditions.push('a.ActorId = @actorId');
        }

        if (filters.eventType) {
            request.input('eventType', mssql.NVarChar(50), filters.eventType);
            conditions.push('a.EventType = @eventType');
        }

        if (filters.resourceType) {
            request.input('resourceType', mssql.NVarChar(50), filters.resourceType);
            conditions.push('a.ResourceType = @resourceType');
        }

        if (filters.result) {
            request.input('result', mssql.NVarChar(30), filters.result);
            conditions.push('a.Result = @result');
        }

        const whereClause = `WHERE ${conditions.join(' AND ')}`;
        const offset = (filters.page - 1) * filters.pageSize;
        request.input('offset', mssql.Int, offset);
        request.input('pageSize', mssql.Int, filters.pageSize);

        const result = await request.query(`
      SELECT
        a.AuditId,
        a.ActorType,
        a.ActorId,
        COALESCE(
          superAdminAccount.FullName,
          ownerAccount.FullName,
          resident.FullName,
          CASE
            WHEN a.ActorType = N'SYSTEM' THEN N'Sistem'
            WHEN a.ActorType = N'ANONYMOUS' THEN N'Pengguna anonim'
            ELSE N'(Akun tidak ditemukan)'
          END
        ) AS ActorName,
        a.EventType,
        a.ResourceType,
        a.ResourceId,
        a.OccurredAt,
        a.Result,
        a.Details
      FROM dbo.audit_logs AS a
      LEFT JOIN dbo.akun_super_admin AS superAdminAccount
        ON a.ActorType = N'SUPER_ADMIN'
       AND superAdminAccount.SuperAdminId = a.ActorId
      LEFT JOIN dbo.akun_pemilik AS ownerAccount
        ON a.ActorType = N'OWNER'
       AND ownerAccount.OwnerId = a.ActorId
      LEFT JOIN dbo.penghuni AS resident
        ON a.ActorType = N'RESIDENT'
       AND resident.ResidentId = a.ActorId
      ${whereClause}
      ORDER BY a.OccurredAt DESC, a.AuditId DESC
      OFFSET @offset ROWS FETCH NEXT @pageSize ROWS ONLY;

      SELECT COUNT_BIG(1) AS TotalCount
      FROM dbo.audit_logs AS a
      ${whereClause};
    `);

        // mssql memberi tipe union untuk recordsets; dua SELECT di atas menghasilkan dua recordset.
        const recordsets = result.recordsets as unknown as Array<Array<Record<string, unknown>>>;
        const items = recordsets[0] ?? [];
        const countRow = recordsets[1]?.[0] as { TotalCount?: number | string } | undefined;
        const totalCount = Number(countRow?.TotalCount ?? 0);

        return {
            items,
            page: filters.page,
            pageSize: filters.pageSize,
            totalCount,
            totalPages: Math.ceil(totalCount / filters.pageSize),
        };
    }
}

export const auditLogsService = new AuditLogsService();
