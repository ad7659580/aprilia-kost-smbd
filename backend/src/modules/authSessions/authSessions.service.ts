import { getDbPool, mssql } from '../../core/database/pool';
import { AppError } from '../../core/errors/appError';

export type AuthSessionStatus = 'ACTIVE' | 'REVOKED' | 'EXPIRED' | 'IDLE_TIMEOUT';

export interface AuthSessionFilters {
    dateFrom?: string;
    dateTo?: string;
    actorType?: 'SUPER_ADMIN' | 'OWNER' | 'RESIDENT';
    actorId?: string;
    status?: AuthSessionStatus;
    page: number;
    pageSize: number;
}

const sessionStatusSql = `
  CASE
    WHEN s.RevokedAt IS NOT NULL THEN N'REVOKED'
    WHEN s.ExpiresAt <= SYSDATETIME() THEN N'EXPIRED'
    WHEN s.LastActivityAt <= DATEADD(MINUTE, -30, SYSDATETIME()) THEN N'IDLE_TIMEOUT'
    ELSE N'ACTIVE'
  END
`;

export class AuthSessionsService {
    async getAuthSessions(filters: AuthSessionFilters, currentSessionId?: string) {
        const pool = await getDbPool();
        const request = pool.request();
        const conditions: string[] = ['1 = 1'];

        if (filters.dateFrom) {
            request.input('dateFrom', mssql.VarChar(10), filters.dateFrom);
            conditions.push('s.IssuedAt >= CONVERT(date, @dateFrom, 23)');
        }

        if (filters.dateTo) {
            request.input('dateTo', mssql.VarChar(10), filters.dateTo);
            conditions.push('s.IssuedAt < DATEADD(day, 1, CONVERT(date, @dateTo, 23))');
        }

        if (filters.actorType) {
            request.input('actorType', mssql.NVarChar(20), filters.actorType);
            conditions.push('s.ActorType = @actorType');
        }

        if (filters.actorId) {
            request.input('actorId', mssql.UniqueIdentifier, filters.actorId);
            conditions.push('s.ActorId = @actorId');
        }

        if (filters.status) {
            request.input('status', mssql.NVarChar(20), filters.status);
            conditions.push(`${sessionStatusSql} = @status`);
        }

        const whereClause = `WHERE ${conditions.join(' AND ')}`;
        const offset = (filters.page - 1) * filters.pageSize;
        request.input('offset', mssql.Int, offset);
        request.input('pageSize', mssql.Int, filters.pageSize);
        request.input('currentSessionId', mssql.UniqueIdentifier, currentSessionId ?? null);

        const result = await request.query(`
      SELECT
        s.SessionId,
        s.ActorType,
        s.ActorId,
        COALESCE(
          superAdminAccount.FullName,
          ownerAccount.FullName,
          resident.FullName,
          N'(Akun tidak ditemukan)'
        ) AS ActorName,
        s.IssuedAt,
        s.LastActivityAt,
        s.ExpiresAt,
        s.RevokedAt,
        ${sessionStatusSql} AS SessionStatus,
        CONVERT(bit, CASE WHEN s.SessionId = @currentSessionId THEN 1 ELSE 0 END) AS IsCurrentSession
      FROM dbo.auth_sessions AS s
      LEFT JOIN dbo.akun_super_admin AS superAdminAccount
        ON s.ActorType = N'SUPER_ADMIN'
       AND superAdminAccount.SuperAdminId = s.ActorId
      LEFT JOIN dbo.akun_pemilik AS ownerAccount
        ON s.ActorType = N'OWNER'
       AND ownerAccount.OwnerId = s.ActorId
      LEFT JOIN dbo.penghuni AS resident
        ON s.ActorType = N'RESIDENT'
       AND resident.ResidentId = s.ActorId
      ${whereClause}
      ORDER BY s.IssuedAt DESC, s.SessionId DESC
      OFFSET @offset ROWS FETCH NEXT @pageSize ROWS ONLY;

      SELECT COUNT_BIG(1) AS TotalCount
      FROM dbo.auth_sessions AS s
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

    /**
     * DELETE endpoint ini adalah pencabutan soft-revoke, bukan menghapus riwayat sesi.
     * Pembaruan RevokedAt dan pencatatan audit dilakukan dalam satu transaksi.
     */
    async revokeAuthSession(sessionId: string, actorId: string, actorType: 'SUPER_ADMIN' | 'OWNER' = 'SUPER_ADMIN') {
        const pool = await getDbPool();
        const transaction = new mssql.Transaction(pool);
        let transactionFinished = false;

        try {
            await transaction.begin();

            const selectRequest = new mssql.Request(transaction);
            selectRequest.input('sessionId', mssql.UniqueIdentifier, sessionId);
            const targetResult = await selectRequest.query(`
        SELECT SessionId, ActorType, ActorId, RevokedAt
        FROM dbo.auth_sessions WITH (UPDLOCK, HOLDLOCK)
        WHERE SessionId = @sessionId
      `);

            if (targetResult.recordset.length === 0) {
                throw new AppError(404, 'ERR-SESSION-01', 'Sesi login tidak ditemukan');
            }

            const target = targetResult.recordset[0] as {
                SessionId: string;
                ActorType: 'OWNER' | 'RESIDENT';
                ActorId: string;
                RevokedAt: Date | null;
            };

            if (target.RevokedAt) {
                await transaction.commit();
                transactionFinished = true;
                return {
                    sessionId: target.SessionId,
                    status: 'REVOKED' as const,
                    alreadyRevoked: true,
                    message: 'Sesi tersebut sudah dicabut sebelumnya',
                };
            }

            const updateRequest = new mssql.Request(transaction);
            updateRequest.input('sessionId', mssql.UniqueIdentifier, sessionId);
            updateRequest.input('actorId', mssql.UniqueIdentifier, actorId);
            updateRequest.input('actorType', mssql.NVarChar(20), actorType);
            updateRequest.input(
                'details',
                mssql.NVarChar(mssql.MAX),
                JSON.stringify({
                    targetActorType: target.ActorType,
                    targetActorId: target.ActorId,
                }),
            );

            await updateRequest.query(`
        UPDATE dbo.auth_sessions
        SET RevokedAt = SYSDATETIME()
        WHERE SessionId = @sessionId
          AND RevokedAt IS NULL;

        INSERT INTO dbo.audit_logs
          (ActorType, ActorId, EventType, ResourceType, ResourceId, OccurredAt, Result, Details)
        VALUES
          (@actorType, @actorId, N'REVOKE_AUTH_SESSION', N'auth_sessions',
           @sessionId, SYSDATETIME(), N'SUCCESS', @details);
      `);

            await transaction.commit();
            transactionFinished = true;

            return {
                sessionId,
                status: 'REVOKED' as const,
                alreadyRevoked: false,
                message: 'Sesi berhasil dicabut',
            };
        } catch (error) {
            if (!transactionFinished) {
                try {
                    await transaction.rollback();
                } catch {
                    // Pertahankan error utama jika rollback gagal.
                }
            }
            throw error;
        }
    }
}

export const authSessionsService = new AuthSessionsService();
