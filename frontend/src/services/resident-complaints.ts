import { apiRequest } from './api'

export type ResidentComplaintStatus = 'BARU' | 'DIPROSES' | 'SELESAI' | 'DITOLAK'

export interface ResidentComplaintApi {
    ComplaintId: string
    RoomId: string
    ResidentId: string
    FacilityId: string | null
    ServiceId: string | null
    Description: string
    PhotoPath: string | null
    Status: ResidentComplaintStatus
    OwnerNote: string | null
    CreatedAt: string
    UpdatedAt: string
    ResolvedAt: string | null
    FacilityType: string | null
    RoomNo: string
    BranchName: string
}

export interface CreateResidentComplaintResultApi {
    complaintId: string
    description: string
    photoPath: string | null
    status: 'BARU'
    message: string
}

export interface CreateResidentComplaintPayload {
    facilityId?: string | null
    description: string
    photo?: File | null
}

/** Mengambil seluruh keluhan milik penghuni yang sedang login. */
export function getMyComplaintsApi(): Promise<ResidentComplaintApi[]> {
    return apiRequest<ResidentComplaintApi[]>('/resident-portal/me/complaints')
}

/**
 * Mengirim keluhan ke backend. Foto dikirim sebagai multipart/form-data
 * menggunakan field `photo`, sesuai middleware upload pada backend.
 */
export function createMyComplaintApi(
    payload: CreateResidentComplaintPayload,
): Promise<CreateResidentComplaintResultApi> {
    const formData = new FormData()
    formData.append('description', payload.description)

    if (payload.facilityId) {
        formData.append('facilityId', payload.facilityId)
    }

    if (payload.photo) {
        formData.append('photo', payload.photo)
    }

    return apiRequest<CreateResidentComplaintResultApi>(
        '/resident-portal/me/complaints',
        {
            method: 'POST',
            body: formData,
        },
    )
}
