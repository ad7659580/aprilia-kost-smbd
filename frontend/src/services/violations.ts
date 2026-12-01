import { apiRequest } from './api'

export interface ViolationTypeApi {
    ViolationTypeId: string
    Name: string
    Description: string | null
    FineAmount: number
    IsActive: boolean
    CreatedAt: string
    CreatedBy: string | null
}

export interface ResidentViolationApi {
    ViolationId: string
    ResidentId: string
    ResidentName: string
    BranchId: string
    BranchName: string
    ViolationTypeId: string
    ViolationTypeName: string
    OccurredAt: string
    FineAmount: number
    Notes: string | null
    Status: 'DICATAT' | 'DIBAYAR' | 'DIBATALKAN'
    RecordedBy: string
    RecordedByActorType: 'OWNER' | 'SUPER_ADMIN'
}

export function getViolationTypesApi(): Promise<ViolationTypeApi[]> {
    return apiRequest<ViolationTypeApi[]>('/violations/types')
}

export function createViolationTypeApi(payload: {
    name: string
    description?: string | null
    fineAmount: number
    isActive?: boolean
}): Promise<ViolationTypeApi> {
    return apiRequest<ViolationTypeApi>('/violations/types', {
        method: 'POST',
        body: JSON.stringify(payload),
    })
}

export function updateViolationTypeApi(
    id: string,
    payload: {
        name?: string
        description?: string | null
        fineAmount?: number
        isActive?: boolean
    },
): Promise<ViolationTypeApi> {
    return apiRequest<ViolationTypeApi>(`/violations/types/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
    })
}

export function getResidentViolationsApi(params?: {
    branchId?: string
    residentId?: string
    status?: string
}): Promise<ResidentViolationApi[]> {
    const query = new URLSearchParams()
    if (params?.branchId) query.set('branchId', params.branchId)
    if (params?.residentId) query.set('residentId', params.residentId)
    if (params?.status) query.set('status', params.status)
    const qs = query.toString()
    return apiRequest<ResidentViolationApi[]>(`/violations${qs ? `?${qs}` : ''}`)
}

export function getMyViolationsApi(): Promise<ResidentViolationApi[]> {
    return apiRequest<ResidentViolationApi[]>('/violations/my')
}

export function recordResidentViolationApi(payload: {
    residentId: string
    branchId: string
    violationTypeId: string
    notes?: string | null
}): Promise<ResidentViolationApi> {
    return apiRequest<ResidentViolationApi>('/violations', {
        method: 'POST',
        body: JSON.stringify(payload),
    })
}

export function updateViolationStatusApi(
    id: string,
    payload: { status: 'DICATAT' | 'DIBAYAR' | 'DIBATALKAN'; notes?: string | null },
): Promise<ResidentViolationApi> {
    return apiRequest<ResidentViolationApi>(`/violations/${encodeURIComponent(id)}/status`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
    })
}
