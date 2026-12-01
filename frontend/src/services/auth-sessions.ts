import { apiRequest } from './api'

export type AuthSessionActorType = 'SUPER_ADMIN' | 'OWNER' | 'RESIDENT'
export type AuthSessionStatus = 'ACTIVE' | 'REVOKED' | 'EXPIRED' | 'IDLE_TIMEOUT'

export interface AuthSessionApi {
    SessionId: string
    ActorType: AuthSessionActorType
    ActorId: string
    ActorName: string
    IssuedAt: string
    LastActivityAt: string
    ExpiresAt: string
    RevokedAt: string | null
    SessionStatus: AuthSessionStatus
    IsCurrentSession: boolean | 0 | 1
}

export interface AuthSessionFilters {
    dateFrom?: string
    dateTo?: string
    actorType?: AuthSessionActorType
    actorId?: string
    status?: AuthSessionStatus
    page?: number
    pageSize?: number
}

export interface AuthSessionPageApi {
    items: AuthSessionApi[]
    page: number
    pageSize: number
    totalCount: number
    totalPages: number
}

export interface RevokeAuthSessionResultApi {
    sessionId: string
    status: 'REVOKED'
    alreadyRevoked: boolean
    message: string
}

function buildQuery(filters: AuthSessionFilters): string {
    const params = new URLSearchParams()

    if (filters.dateFrom) params.set('dateFrom', filters.dateFrom)
    if (filters.dateTo) params.set('dateTo', filters.dateTo)
    if (filters.actorType) params.set('actorType', filters.actorType)
    if (filters.actorId) params.set('actorId', filters.actorId)
    if (filters.status) params.set('status', filters.status)
    if (filters.page !== undefined) params.set('page', String(filters.page))
    if (filters.pageSize !== undefined) params.set('pageSize', String(filters.pageSize))

    const query = params.toString()
    return query ? `?${query}` : ''
}

/** GET /api/v1/auth-sessions (OWNER only). JtiHash tidak pernah dikirim API. */
export function getAuthSessionsApi(
    filters: AuthSessionFilters = {},
): Promise<AuthSessionPageApi> {
    return apiRequest<AuthSessionPageApi>(`/auth-sessions${buildQuery(filters)}`)
}

/**
 * DELETE /api/v1/auth-sessions/:id (OWNER only).
 * Ini soft-revoke: baris sesi tetap tersimpan, RevokedAt diisi oleh backend.
 */
export function revokeAuthSessionApi(
    sessionId: string,
): Promise<RevokeAuthSessionResultApi> {
    return apiRequest<RevokeAuthSessionResultApi>(
        `/auth-sessions/${encodeURIComponent(sessionId)}`,
        { method: 'DELETE' },
    )
}
