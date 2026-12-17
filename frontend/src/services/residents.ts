import { apiRequest } from './api'

// Gender yang diterima backend.
export type ResidentGenderApi = 'PUTRA' | 'PUTRI'

// Data penghuni dari database.
export interface ResidentApi {
    ResidentId: string
    FullName: string
    Gender: ResidentGenderApi
    WhatsApp: string
    Active: boolean
    CheckInId: string | null
    StartDate: string | null
    EndDate: string | null
    Period: number | null
    PeriodUnit?: string | null
    ContinuationStatus: string | null
    RoomId: string | null
    RoomNo: string | null
    BranchId: string | null
    BranchName: string | null
    CheckOutId: string | null
    CheckOutDate: string | null
}

// Filter daftar penghuni.
export interface ResidentFilters {
    active?: boolean
    search?: string
}

// Payload check-in.
export interface CheckinResidentPayload {
    fullName: string
    gender: ResidentGenderApi
    whatsapp: string
    roomId: string
    startDate: string
    period: number
    periodUnit: 'HARI' | 'MINGGU' | 'BULAN'
}

// Respons check-in.
export interface CheckinResidentResponse {
    residentId: string
    checkinId: string
    invoiceId: string
    pin: string
}

// Respons check-out.
export interface CheckoutResidentResponse {
    success: boolean
    message: string
}

// Respons PIN penghuni.
export interface ResidentPinResponse {
    residentId: string
    fullName: string
    pin: string
}

// Mengambil daftar penghuni.
export function getResidentsApi(
    filters: ResidentFilters = {},
): Promise<ResidentApi[]> {
    const params = new URLSearchParams()

    if (filters.active !== undefined) {
        params.set('active', String(filters.active))
    }

    if (filters.search?.trim()) {
        params.set('search', filters.search.trim())
    }

    const query = params.toString()

    return apiRequest<ResidentApi[]>(
        `/residents${query ? `?${query}` : ''}`,
    )
}

// Melakukan check-in penghuni.
export function checkinResidentApi(
    payload: CheckinResidentPayload,
): Promise<CheckinResidentResponse> {
    return apiRequest<CheckinResidentResponse>(
        '/residents/check-in',
        {
            method: 'POST',
            body: JSON.stringify(payload),
        },
    )
}

// Melakukan check-out penghuni.
export function checkoutResidentApi(
    residentId: string,
    checkoutDate: string,
): Promise<CheckoutResidentResponse> {
    return apiRequest<CheckoutResidentResponse>(
        `/residents/${encodeURIComponent(residentId)}/check-out`,
        {
            method: 'POST',
            body: JSON.stringify({ checkoutDate }),
        },
    )
}

// Mengambil PIN dari backend.
export function revealResidentPinApi(
    residentId: string,
): Promise<ResidentPinResponse> {
    return apiRequest<ResidentPinResponse>(
        `/residents/${encodeURIComponent(residentId)}/pin`,
    )
}

// Memperbarui atau membuat ulang PIN melalui backend.
export function updateResidentPinApi(
    residentId: string,
    pin?: string,
): Promise<ResidentPinResponse> {
    return apiRequest<ResidentPinResponse>(
        `/residents/${encodeURIComponent(residentId)}/pin`,
        {
            method: 'PATCH',
            body: JSON.stringify(pin ? { pin } : {}),
        },
    )
}