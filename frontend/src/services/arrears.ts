import { apiRequest } from './api'

export interface ArrearsApi {
    InvoiceId: string
    ResidentId: string
    ResidentName: string
    ResidentWhatsApp: string | null
    RoomNo: string
    BranchId: string
    BranchName: string
    AmountDue: number
    DueDate: string
    OverdueDays: number
    InvoiceStatus: string
}

export interface ArrearsWhatsAppApi {
    phone: string
    whatsappUrl: string
    message: string
}

export interface ArrearsFilters {
    branchId?: string
}

/** Mengambil tunggakan dari dbo.v_arrears melalui backend. */
export function getArrearsApi(
    filters: ArrearsFilters = {},
): Promise<ArrearsApi[]> {
    const params = new URLSearchParams()
    if (filters.branchId) params.set('branchId', filters.branchId)

    const query = params.toString()
    return apiRequest<ArrearsApi[]>(
        `/arrears${query ? `?${query}` : ''}`,
    )
}

/** Meminta backend membuat tautan dan draf pesan WhatsApp untuk satu tagihan. */
export function getArrearsWhatsAppApi(
    invoiceId: string,
): Promise<ArrearsWhatsAppApi> {
    return apiRequest<ArrearsWhatsAppApi>(
        `/arrears/${encodeURIComponent(invoiceId)}/whatsapp-link`,
    )
}
