
import { apiRequest } from './api'

export type BoardingType = 'PUTRA' | 'PUTRI' | 'CAMPUR'

// Struktur data cabang yang dikirim backend.
export interface BranchApi {
    BranchId: string
    BranchCode: string
    Name: string
    Address: string
    BoardingType: BoardingType
    TotalRooms: number
}

// Payload untuk tambah dan edit cabang.
export interface BranchPayload {
    branchCode: string
    name: string
    address: string
    boardingType: BoardingType
}

// Mengambil seluruh cabang dari SQL Server.
export function getBranchesApi(): Promise<BranchApi[]> {
    return apiRequest<BranchApi[]>('/branches')
}

export type BranchDetailApi = Pick<
    BranchApi,
    'BranchId' | 'BranchCode' | 'Name' | 'Address' | 'BoardingType'
>

export function getBranchByIdApi(
    branchId: string,
): Promise<BranchDetailApi> {
    return apiRequest<BranchDetailApi>(
        `/branches/${encodeURIComponent(branchId)}`,
    )
}

// Menambahkan cabang ke database.
export function createBranchApi(
    payload: BranchPayload,
): Promise<BranchApi> {
    return apiRequest<BranchApi>('/branches', {
        method: 'POST',
        body: JSON.stringify(payload),
    })
}

// Menghapus cabang yang belum memiliki kamar/riwayat transaksi.
export function deleteBranchApi(
    branchId: string,
): Promise<{ branchId: string; message: string }> {
    return apiRequest<{ branchId: string; message: string }>(
        `/branches/${encodeURIComponent(branchId)}`,
        { method: 'DELETE' },
    )
}

// Memperbarui cabang berdasarkan BranchId.
export function updateBranchApi(
    branchId: string,
    payload: Partial<BranchPayload>,
): Promise<BranchApi> {
    return apiRequest<BranchApi>(
        `/branches/${encodeURIComponent(branchId)}`,
        {
            method: 'PATCH',
            body: JSON.stringify(payload),
        },
    )
}