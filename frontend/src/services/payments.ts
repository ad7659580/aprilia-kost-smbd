import {
    apiRequest,
    ApiError,
    getAccessToken,
} from './api'

export interface PendingPaymentApi {
    PaymentId: string
    InvoiceId: string
    ResidentId: string
    ResidentName: string
    RoomNo: string
    BranchId: string
    BranchName: string
    Amount: number
    Method: 'TRANSFER'
    SubmittedAt: string
    ProofPath: string | null
    Period: number
    PeriodUnit?: string | null
    DueDate: string
}

export interface PaymentHistoryApi extends Omit<PendingPaymentApi, 'Method'> {
    Method: 'TRANSFER' | 'CASH'
    VerificationStatus: 'MENUNGGU' | 'TERVERIFIKASI' | 'DITOLAK'
    VerifiedAt: string | null
    RejectionReason: string | null
}

export interface PaymentActionResponse {
    paymentId?: string
    invoiceId?: string
    decision?: 'APPROVE' | 'REJECT'
    invoiceStatus?: string
    receiptNo?: string
    message: string
}

export interface CashPaymentPayload {
    invoiceId: string
    residentId: string
    amount: number
    paidAt?: string
}

export interface CashPaymentResponse {
    receiptNo: string
    invoiceId: string
    message: string
}

export interface PaymentSummaryApi {
    pendingTransferCount: number
    verifiedTransferCount: number
    rejectedTransferCount: number
    cashCount: number
}

export function getPaymentSummaryApi(
    branchCode?: string,
): Promise<PaymentSummaryApi> {
    const query = branchCode
        ? `?branchCode=${encodeURIComponent(branchCode)}`
        : ''

    return apiRequest<PaymentSummaryApi>(
        `/payments/summary${query}`,
    )
}

// Mengambil antrean transfer menunggu verifikasi.
// Riwayat seluruh pembayaran beserta status verifikasi (untuk filter daftar pembayaran).
export function getPaymentHistoryApi(): Promise<PaymentHistoryApi[]> {
    return apiRequest<PaymentHistoryApi[]>('/payments/history')
}

export function getPendingPaymentsApi(): Promise<PendingPaymentApi[]> {
    return apiRequest<PendingPaymentApi[]>('/payments/pending')
}

// Menyetujui pembayaran berdasarkan PaymentId.
export function verifyPaymentApi(
    paymentId: string,
): Promise<PaymentActionResponse> {
    return apiRequest<PaymentActionResponse>(
        `/payments/${encodeURIComponent(paymentId)}/verify`,
        { method: 'POST' },
    )
}

// Menolak pembayaran berdasarkan PaymentId.
export function rejectPaymentApi(
    paymentId: string,
    reason: string,
): Promise<PaymentActionResponse> {
    return apiRequest<PaymentActionResponse>(
        `/payments/${encodeURIComponent(paymentId)}/reject`,
        {
            method: 'POST',
            body: JSON.stringify({ reason }),
        },
    )
}

// Mencatat pembayaran tunai berdasarkan InvoiceId dan ResidentId.
export function recordCashPaymentApi(
    payload: CashPaymentPayload,
): Promise<CashPaymentResponse> {
    return apiRequest<CashPaymentResponse>(
        '/payments/cash',
        {
            method: 'POST',
            body: JSON.stringify(payload),
        },
    )
}

/**
 * Mengambil bukti transfer sebagai Blob.
 * Menggunakan Bearer Token pemilik yang tersimpan.
 */
export async function getPaymentProofBlobApi(
    paymentId: string,
    action: 'preview' | 'download' = 'preview',
): Promise<Blob> {
    const token = getAccessToken()

    const suffix = action === 'download' ? '/download' : ''

    const endpoint =
        `/api/v1/payments/${encodeURIComponent(paymentId)}/proof${suffix}`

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
                : 'Gagal mengambil bukti transfer.'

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
        throw new ApiError(500, 'File bukti transfer kosong.')
    }

    return blob
}