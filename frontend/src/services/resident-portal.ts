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

export function getMyReceiptsApi(): Promise<ResidentReceiptApi[]> {
    return apiRequest<ResidentReceiptApi[]>('/resident-portal/me/receipts')
}

export function getMyFacilitiesApi(): Promise<ResidentFacilityApi[]> {
    return apiRequest<ResidentFacilityApi[]>('/resident-portal/me/facilities')
}

export function getMyServicesApi(): Promise<ResidentServiceApi[]> {
    return apiRequest<ResidentServiceApi[]>('/resident-portal/me/services')
}
