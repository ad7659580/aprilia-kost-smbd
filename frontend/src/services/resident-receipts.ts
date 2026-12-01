import { ApiError, getAccessToken } from './api'

/**
 * Mengunduh PDF kuitansi milik penghuni yang sedang login.
 * Backend memeriksa kepemilikan kuitansi berdasarkan token sesi.
 */
export async function downloadResidentReceiptPdfApi(
    receiptId: string,
): Promise<Blob> {
    if (!receiptId.trim()) {
        throw new Error('ID kuitansi tidak valid.')
    }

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
                : 'Kuitansi belum berhasil diunduh dari server.'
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
        throw new Error('Berkas kuitansi dari server kosong.')
    }

    return blob
}
