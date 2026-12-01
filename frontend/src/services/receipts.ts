import { ApiError, apiRequest, getAccessToken } from './api'

export interface ReceiptApi {
    ReceiptId: string
    PaymentId: string | null
    BookingId: string | null
    ReceiptNo: string
    Type: string
    IssuedAt: string
    PdfPath: string | null
    Amount: number
    TenantName: string
    RoomNo: string
    BranchName: string
}

export interface ReceiptFilters {
    branchId?: string
}

/** Daftar kuitansi milik seluruh cabang (opsional difilter dengan BranchId). */
export function getReceiptsApi(
    filters: ReceiptFilters = {},
): Promise<ReceiptApi[]> {
    const params = new URLSearchParams()
    if (filters.branchId) params.set('branchId', filters.branchId)

    const query = params.toString()
    return apiRequest<ReceiptApi[]>(
        `/receipts${query ? `?${query}` : ''}`,
    )
}

/**
 * Mengunduh PDF kuitansi.
 * Endpoint ini mengirim stream PDF langsung, bukan wrapper JSON apiRequest.
 */
export async function downloadReceiptPdfApi(
    receiptId: string,
): Promise<Blob> {
    const token = getAccessToken()
    const response = await fetch(
        `/api/v1/receipts/${encodeURIComponent(receiptId)}/download`,
        {
            headers: token
                ? { Authorization: `Bearer ${token}` }
                : undefined,
        },
    )

    if (!response.ok) {
        const payload: unknown = await response.json().catch(() => null)
        const message =
            typeof payload === 'object' &&
            payload !== null &&
            'message' in payload &&
            typeof payload.message === 'string'
                ? payload.message
                : 'Gagal mengunduh kuitansi.'

        const code =
            typeof payload === 'object' &&
            payload !== null &&
            'code' in payload &&
            typeof payload.code === 'string'
                ? payload.code
                : undefined

        throw new ApiError(response.status, message, code)
    }

    return response.blob()
}
