import { apiRequest } from './api'

/**
 * Bentuk data mengikuti nama kolom yang dikembalikan
 * residentPortal.service.ts pada backend (SQL Server).
 */

export interface ResidentInvoiceApi {
    InvoiceId: string
    CheckInId: string
    StartDate: string
    EndDate: string
    TotalAmount: number
    Period: string | number
    PeriodUnit?: string | null
    DPApplied: number
    AmountDue: number
    DueDate: string
    Status: string
}

export interface ResidentPaymentApi {
    PaymentId: string
    InvoiceId: string
    Amount: number
    Method: string
    SubmittedAt: string
    Period: string | number
    PeriodUnit?: string | null
    ProofPath: string | null
    RejectionReason: string | null
    VerifiedAt: string | null
    VerificationStatus: string
    DueDate: string
}

export interface ResidentReceiptApi {
    ReceiptId: string
    ReceiptNo: string
    Type: string
    IssuedAt: string
    PdfPath: string | null
    Amount: number
    Method: string
    Period: string | number
    PeriodUnit?: string | null
    RoomNo: string
    BranchName: string
}

export interface ResidentFacilityApi {
    FacilityId: string
    FacilityType: string
    Quantity: number
    Condition: string
    RoomNo: string
}

export interface ResidentServiceApi {
    ServiceId: string
    ServiceDate: string
    Description: string
    Status: string
    Note: string | null
    RoomNo: string
}

export function getMyInvoicesApi(): Promise<ResidentInvoiceApi[]> {
    return apiRequest<ResidentInvoiceApi[]>('/resident-portal/me/invoices')
}

export function getMyPaymentsApi(): Promise<ResidentPaymentApi[]> {
    return apiRequest<ResidentPaymentApi[]>('/resident-portal/me/payments')
}

// DP booking milik penghuni (dari dbo.booking, hanya booking yang sudah dikonversi menjadi check-in).
export interface ResidentBookingDpApi {
    BookingId: string
    Amount: number
    DPDate: string
    DPStatus: 'DIBAYAR' | 'DIPERHITUNGKAN' | 'HANGUS' | string
    Period: number
    PeriodUnit?: string | null
    RoomNo: string
    BranchName: string
    ReceiptId: string | null
    ReceiptNo: string | null
}

export function getMyBookingDpApi(): Promise<ResidentBookingDpApi[]> {
    return apiRequest<ResidentBookingDpApi[]>('/resident-portal/me/booking-dp')
}

export function getMyReceiptsApi(): Promise<ResidentReceiptApi[]> {
    return apiRequest<ResidentReceiptApi[]>('/resident-portal/me/receipts')
}

export function getMyFacilitiesApi(): Promise<ResidentFacilityApi[]> {
    return apiRequest<ResidentFacilityApi[]>('/resident-portal/me/facilities')
}

export function getMyServicesApi(): Promise<ResidentServiceApi[]> {
    return apiRequest<ResidentServiceApi[]>('/resident-portal/me/services')
}

// Informasi rekening penerima & WhatsApp pengelola dari Pengaturan Sistem cabang penghuni.
export interface ResidentContactInfoApi {
    branchId: string | null
    branchName: string | null
    bankAccount: string | null
    ownerWhatsApp: string | null
}

export function getResidentContactInfoApi(): Promise<ResidentContactInfoApi> {
    return apiRequest<ResidentContactInfoApi>('/resident-portal/me/contact-info')
}

// Normalisasi nomor WhatsApp ke format internasional (62...) untuk tautan wa.me.
export function toWhatsAppLink(phone: string | null | undefined, message?: string): string | null {
    if (!phone) return null
    let digits = phone.replace(/\D/g, '')
    if (digits.startsWith('0')) digits = `62${digits.slice(1)}`
    else if (digits.startsWith('8')) digits = `62${digits}`
    if (!/^62\d{8,13}$/.test(digits)) return null
    const text = message ? `?text=${encodeURIComponent(message)}` : ''
    return `https://wa.me/${digits}${text}`
}
