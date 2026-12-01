import { apiRequest } from './api'

export type AuditActorType = 'SUPER_ADMIN' | 'OWNER' | 'RESIDENT' | 'SYSTEM' | 'ANONYMOUS'

export interface AuditLogApi {
    AuditId: string
    ActorType: AuditActorType
    ActorId: string | null
    ActorName: string
    EventType: string
    ResourceType: string
    ResourceId: string | null
    OccurredAt: string
    Result: string
    Details: string | null
}

export interface AuditLogFilters {
    dateFrom?: string
    dateTo?: string
    actorType?: AuditActorType
    actorId?: string
    eventType?: string
    resourceType?: string
    result?: string
    page?: number
    pageSize?: number
}

export interface AuditLogPageApi {
    items: AuditLogApi[]
    page: number
    pageSize: number
    totalCount: number
    totalPages: number
}

function buildQuery(filters: AuditLogFilters): string {
    const params = new URLSearchParams()

    if (filters.dateFrom) params.set('dateFrom', filters.dateFrom)
    if (filters.dateTo) params.set('dateTo', filters.dateTo)
    if (filters.actorType) params.set('actorType', filters.actorType)
    if (filters.actorId) params.set('actorId', filters.actorId)
    if (filters.eventType?.trim()) params.set('eventType', filters.eventType.trim())
    if (filters.resourceType?.trim()) params.set('resourceType', filters.resourceType.trim())
    if (filters.result?.trim()) params.set('result', filters.result.trim())
    if (filters.page !== undefined) params.set('page', String(filters.page))
    if (filters.pageSize !== undefined) params.set('pageSize', String(filters.pageSize))

    const query = params.toString()
    return query ? `?${query}` : ''
}

/** GET /api/v1/audit-logs (OWNER only). Endpoint bersifat read-only. */
export function getAuditLogsApi(
    filters: AuditLogFilters = {},
): Promise<AuditLogPageApi> {
    return apiRequest<AuditLogPageApi>(`/audit-logs${buildQuery(filters)}`)
}
