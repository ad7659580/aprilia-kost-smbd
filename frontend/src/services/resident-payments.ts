
import { apiRequest } from './api'

export type ResidentInvoiceStatus =
    | 'BELUM_DIBAYAR'
    | 'TUNGGAK'
    | 'MENUNGGU_VERIFIKASI'
    | 'LUNAS'

/** Data tagihan milik penghuni yang sedang login. */
export interface ResidentPaymentInvoiceApi {
    InvoiceId: string
    CheckInId: string
    StartDate: string
    EndDate: string
    TotalAmount: number
    Period: number
    PeriodUnit?: string | null
    DPApplied: number
    AmountDue: number
    DueDate: string
    Status: ResidentInvoiceStatus
    ResidentId: string
    ResidentName: string
    ResidentWhatsApp: string
    RoomId: string
    RoomNo: string
    BranchId: string
    BranchName: string
}

/** Riwayat pembayaran milik penghuni yang sedang login. */
export interface ResidentPaymentRecordApi {
    PaymentId: string
    InvoiceId: string
    Amount: number | string
    Method: string
    SubmittedAt: string
    Period: number | string
    PeriodUnit?: string | null
    ProofPath: string | null
    RejectionReason: string | null
    VerifiedAt: string | null
    VerificationStatus: string
    DueDate: string
}

export interface SubmitResidentTransferResponseApi {
    paymentId: string
    invoiceId: string
    amount: number
    status: string
    message: string
}

export interface UploadResidentPaymentProofResponseApi {
    paymentId: string
    proofPath: string
    message: string
}

/** Mengambil tagihan milik penghuni berdasarkan token login. */
export function getResidentPaymentInvoicesApi(): Promise<ResidentPaymentInvoiceApi[]> {
    return apiRequest<ResidentPaymentInvoiceApi[]>('/invoices')
}

/** Mengambil riwayat pembayaran milik penghuni yang login. */
export function getResidentPaymentsApi(): Promise<ResidentPaymentRecordApi[]> {
    return apiRequest<ResidentPaymentRecordApi[]>('/resident-portal/me/payments')
}

/** Membuat pengajuan transfer untuk satu tagihan. */
export function submitResidentTransferPaymentApi(
    invoiceId: string,
): Promise<SubmitResidentTransferResponseApi> {
    return apiRequest<SubmitResidentTransferResponseApi>(
        `/invoices/${encodeURIComponent(invoiceId)}/payments`,
        {
            method: 'POST',
            body: JSON.stringify({}),
        },
    )
}

/** Mengunggah bukti transfer ke pembayaran yang sudah dibuat. */
export function uploadResidentPaymentProofApi(
    paymentId: string,
    file: File,
): Promise<UploadResidentPaymentProofResponseApi> {
    const formData = new FormData()
    formData.append('proof', file)

    return apiRequest<UploadResidentPaymentProofResponseApi>(
        `/payments/${encodeURIComponent(paymentId)}/proof`,
        {
            method: 'POST',
            body: formData,
        },
    )
}
