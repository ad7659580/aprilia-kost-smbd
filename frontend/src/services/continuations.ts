import { apiRequest } from './api'

export type ContinuationStatusApi =
    | 'LANJUT'
    | 'TIDAK_LANJUT'
    | 'BELUM_MENJAWAB'

export interface ContinuationApi {
    ResidentId: string
    ResidentName: string
    ResidentWhatsApp: string | null
    RoomNo: string
    BranchId: string
    BranchName: string
    CheckInId: string
    EndDate: string
    ContinuationStatus: ContinuationStatusApi | string
    ConfirmationDays: number
    ReminderDays: number
    ReminderDue: boolean | number
    DecisionOverdue: boolean | number
}

export interface ContinuationFilters {
    branchId?: string
}

export interface SetContinuationPayload {
    status: ContinuationStatusApi
    nextPeriodMonths?: number
    nextPeriodUnit?: 'HARI' | 'MINGGU' | 'BULAN'
}

export interface SetContinuationResponse {
    status: ContinuationStatusApi
    invoiceId: string | null
    message: string
}

export interface ContinuationWhatsAppApi {
    phone: string
    whatsappUrl: string
    message: string
}

/** Mengambil penghuni yang masa sewanya mendekati akhir. */
export function getContinuationsDueApi(
    filters: ContinuationFilters = {},
): Promise<ContinuationApi[]> {
    const params = new URLSearchParams()
    if (filters.branchId) params.set('branchId', filters.branchId)

    const query = params.toString()
    return apiRequest<ContinuationApi[]>(
        `/continuations/due${query ? `?${query}` : ''}`,
    )
}

/** Mencatat keputusan kelanjutan sewa untuk penghuni aktif. */
export function setContinuationStatusApi(
    residentId: string,
    payload: SetContinuationPayload,
): Promise<SetContinuationResponse> {
    return apiRequest<SetContinuationResponse>(
        `/continuations/residents/${encodeURIComponent(residentId)}/continuation`,
        {
            method: 'PATCH',
            body: JSON.stringify(payload),
        },
    )
}

/** Meminta tautan WhatsApp pengingat perpanjangan dari backend. */
export function getContinuationWhatsAppApi(
    residentId: string,
): Promise<ContinuationWhatsAppApi> {
    return apiRequest<ContinuationWhatsAppApi>(
        `/continuations/residents/${encodeURIComponent(residentId)}/continuation/whatsapp-link`,
    )
}
