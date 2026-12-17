import { apiRequest } from './api'

export type BookingGenderApi = 'PUTRA' | 'PUTRI'

export interface BookingApi {
    BookingId: string
    RoomId: string
    RoomNo: string
    BranchId: string
    BranchName: string
    CandidateName: string
    Contact: string
    Gender: BookingGenderApi
    Period: number
    PeriodUnit?: string | null
    PlannedCheckin: string
    DPAmount: number
    DPDate: string
    DPStatus: string
    Status: string
    Deadline: string
    CancelledAt: string | null
    DpReceiptNo: string | null
    DpPdfPath: string | null
}

export interface CreateBookingPayload {
    candidateName: string
    contact: string
    gender: BookingGenderApi
    roomId: string
    period: number
    periodUnit: 'HARI' | 'MINGGU' | 'BULAN'
    plannedCheckin: string
    dpAmount: number
    dpDate: string
}

export interface CreateBookingResponse {
    bookingId: string
    receiptNo: string
    message: string
}

export interface BookingActionResponse {
    success: boolean
    message: string
}

export interface ConvertBookingResponse {
    residentId: string
    checkinId: string
    invoiceId: string
    pin: string
}

export interface BookingWhatsAppResponse {
    phone: string
    candidateName: string
    whatsappUrl: string
    message: string
}

export interface BookingFilters {
    branchId?: string
    status?: string
    roomId?: string
}

// Mengambil daftar booking.
export function getBookingsApi(
    filters: BookingFilters = {},
): Promise<BookingApi[]> {
    const params = new URLSearchParams()

    if (filters.branchId) params.set('branchId', filters.branchId)
    if (filters.status) params.set('status', filters.status)
    if (filters.roomId) params.set('roomId', filters.roomId)

    const query = params.toString()

    return apiRequest<BookingApi[]>(
        `/bookings${query ? `?${query}` : ''}`,
    )
}

// Membuat booking baru.
export function createBookingApi(
    payload: CreateBookingPayload,
): Promise<CreateBookingResponse> {
    return apiRequest<CreateBookingResponse>('/bookings', {
        method: 'POST',
        body: JSON.stringify(payload),
    })
}

// Membatalkan booking.
export function cancelBookingApi(
    bookingId: string,
    payload: {
        decisionAt?: string
        note?: string
    } = {},
): Promise<BookingActionResponse> {
    return apiRequest<BookingActionResponse>(
        `/bookings/${encodeURIComponent(bookingId)}/cancel`,
        {
            method: 'POST',
            body: JSON.stringify(payload),
        },
    )
}

// Mengonversi booking menjadi check-in.
export function convertBookingApi(
    bookingId: string,
    startDate: string,
): Promise<ConvertBookingResponse> {
    return apiRequest<ConvertBookingResponse>(
        `/bookings/${encodeURIComponent(bookingId)}/convert-check-in`,
        {
            method: 'POST',
            body: JSON.stringify({ startDate }),
        },
    )
}

// Menyelesaikan booking kedaluwarsa.
export function resolveLapsedBookingApi(
    bookingId: string,
    decisionNote: string,
    today?: string,
): Promise<BookingActionResponse> {
    return apiRequest<BookingActionResponse>(
        `/bookings/${encodeURIComponent(bookingId)}/resolve-lapsed`,
        {
            method: 'POST',
            body: JSON.stringify({
                decisionNote,
                ...(today ? { today } : {}),
            }),
        },
    )
}

// Mengambil tautan WhatsApp dari backend.
export function getBookingWhatsAppApi(
    bookingId: string,
): Promise<BookingWhatsAppResponse> {
    return apiRequest<BookingWhatsAppResponse>(
        `/bookings/${encodeURIComponent(bookingId)}/whatsapp-link`,
    )
}