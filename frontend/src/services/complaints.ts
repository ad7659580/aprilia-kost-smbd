import {
    apiRequest,
    ApiError,
    getAccessToken,
} from './api'

export type ComplaintStatusApi =
    | 'BARU'
    | 'DIPROSES'
    | 'SELESAI'
    | 'DITOLAK'
    | string

export interface ComplaintApi {
    ComplaintId: string
    RoomId: string
    ResidentId: string
    FacilityId: string | null
    ServiceId: string | null
    Description: string
    PhotoPath: string | null
    Status: ComplaintStatusApi
    OwnerNote: string | null
    CreatedAt: string
    UpdatedAt: string | null
    ResolvedAt: string | null
    ResidentName: string
    ResidentWhatsApp: string | null
    FacilityType: string | null
    RoomNo: string
    BranchId: string
    BranchName: string
}

export interface ComplaintFilters {
    branchId?: string
    roomId?: string
    status?: string
}

export interface UpdateComplaintPayload {
    status: 'DIPROSES' | 'SELESAI' | 'DITOLAK'
    note?: string | null
    serviceId?: string | null
}

export interface ComplaintWhatsAppApi {
    phone: string
    residentName: string
    whatsappUrl: string
    message: string
}

/** Mengambil daftar keluhan untuk Owner. */
export function getComplaintsApi(
    filters: ComplaintFilters = {},
): Promise<ComplaintApi[]> {
    const params = new URLSearchParams()
    if (filters.branchId) params.set('branchId', filters.branchId)
    if (filters.roomId) params.set('roomId', filters.roomId)
    if (filters.status) params.set('status', filters.status)

    const query = params.toString()
    return apiRequest<ComplaintApi[]>(
        `/complaints${query ? `?${query}` : ''}`,
    )
}

/** Mengambil detail satu keluhan. */
export function getComplaintByIdApi(
    complaintId: string,
): Promise<ComplaintApi> {
    return apiRequest<ComplaintApi>(
        `/complaints/${encodeURIComponent(complaintId)}`,
    )
}

/** Memperbarui status, catatan Owner, dan relasi servis jika diberikan. */
export function updateComplaintApi(
    complaintId: string,
    payload: UpdateComplaintPayload,
): Promise<{
    complaintId: string
    status: string
    ownerNote: string | null
    message: string
}> {
    return apiRequest(
        `/complaints/${encodeURIComponent(complaintId)}`,
        {
            method: 'PATCH',
            body: JSON.stringify(payload),
        },
    )
}

/** Meminta tautan tindak lanjut WhatsApp dari backend. */
export function getComplaintWhatsAppApi(
    complaintId: string,
): Promise<ComplaintWhatsAppApi> {
    return apiRequest<ComplaintWhatsAppApi>(
        `/complaints/${encodeURIComponent(complaintId)}/whatsapp-link`,
    )
}

/**
 * Mengambil dokumentasi foto keluhan sebagai Blob.
 * Menggunakan Bearer Token Owner.
 */
export async function getComplaintPhotoBlobApi(
    complaintId: string,
    action: 'preview' | 'download' = 'preview',
    scope: 'owner' | 'resident' = 'owner',
): Promise<Blob> {
    const token = getAccessToken()

    const suffix = action === 'download' ? '/download' : ''

    const endpoint = scope === 'resident'
        ? `/api/v1/resident-portal/me/complaints/${encodeURIComponent(complaintId)}/photo`
        : `/api/v1/complaints/${encodeURIComponent(complaintId)}/photo${suffix}`

    const response = await fetch(endpoint, {
        method: 'GET',
        headers: token
            ? { Authorization: `Bearer ${token}` }
            : {},
    })

    if (!response.ok) {
        const payload: unknown = await response.json().catch(() => null)

        const message =
            typeof payload === 'object' &&
                payload !== null &&
                'message' in payload &&
                typeof payload.message === 'string'
                ? payload.message
                : 'Gagal mengambil dokumentasi foto keluhan.'

        const code =
            typeof payload === 'object' &&
                payload !== null &&
                'code' in payload &&
                typeof payload.code === 'string'
                ? payload.code
                : undefined

        throw new ApiError(response.status, message, code)
    }

    const blob = await response.blob()

    if (blob.size === 0) {
        throw new ApiError(500, 'File dokumentasi foto keluhan kosong.')
    }

    return blob
}