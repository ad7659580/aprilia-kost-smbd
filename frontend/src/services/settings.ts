import { apiRequest } from './api'

/**
 * Kontrak response mengikuti SELECT pada backend settings.service.ts.
 * Field memakai PascalCase karena berasal langsung dari kolom SQL Server.
 */
export interface BranchSettingsApi {
    SettingId: string
    BranchId: string
    ConfirmationDays: number
    CancellationDays: number
    ReminderDays: number
    BankAccount: string
    OwnerWhatsApp: string | null
}

/**
 * Payload PATCH mengikuti UpdateSettingsSchema pada backend.
 * Semua properti opsional; angka wajib integer positif.
 */
export interface UpdateBranchSettingsPayload {
    confirmationDays?: number
    cancellationDays?: number
    reminderDays?: number
    bankAccount?: string
    ownerWhatsApp?: string | null
}

function idPath(value: string): string {
    return encodeURIComponent(value)
}

/** GET /api/v1/settings/:branch_id (OWNER only). */
export function getBranchSettingsApi(
    branchId: string,
): Promise<BranchSettingsApi> {
    return apiRequest<BranchSettingsApi>(`/settings/${idPath(branchId)}`)
}

/** PATCH /api/v1/settings/:branch_id (OWNER only). */
export function updateBranchSettingsApi(
    branchId: string,
    payload: UpdateBranchSettingsPayload,
): Promise<BranchSettingsApi> {
    return apiRequest<BranchSettingsApi>(`/settings/${idPath(branchId)}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
    })
}
