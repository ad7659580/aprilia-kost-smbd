import { apiRequest } from './api'

export interface InvoiceApi {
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
    Status: string
    ResidentId: string
    ResidentName: string
    ResidentWhatsApp: string
    RoomId: string
    RoomNo: string
    BranchId: string
    BranchName: string
}

export interface InvoiceFilters {
    status?: string
    branchId?: string
    checkInId?: string
    residentId?: string
}

export function getInvoicesApi(
    filters: InvoiceFilters = {},
): Promise<InvoiceApi[]> {
    const params = new URLSearchParams()

    if (filters.status) params.set('status', filters.status)
    if (filters.branchId) params.set('branchId', filters.branchId)
    if (filters.checkInId) params.set('checkInId', filters.checkInId)
    if (filters.residentId) params.set('residentId', filters.residentId)

    const query = params.toString()

    return apiRequest<InvoiceApi[]>(
        `/invoices${query ? `?${query}` : ''}`,
    )
}