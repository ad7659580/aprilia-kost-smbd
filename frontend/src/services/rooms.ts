
import { apiRequest } from './api'

export type OccupancyStatus =
    | 'KOSONG'
    | 'TERISI'
    | 'PERAWATAN'

// Struktur respons kamar dari backend.
export interface RoomApi {
    BranchId: string
    BranchName: string
    RoomId: string
    RoomNo: string
    RoomType: string
    Area: number
    OccupancyStatus: OccupancyStatus
    /** Ada servis berstatus DALAM_PERBAIKAN untuk kamar ini. */
    HasOpenService?: boolean
    ActiveBookingMarker: number
    RentPrice: number
}

// Payload untuk tambah kamar.
export interface RoomPayload {
    branchId: string
    roomNo: string
    rentPrice: number
    roomType: string
    area: number
    occupancyStatus?: OccupancyStatus
}

// Payload untuk edit kamar.
export type UpdateRoomPayload = Partial<
    Omit<RoomPayload, 'branchId'>
>

// Struktur riwayat perubahan harga.
export interface RoomPriceHistoryApi {
    PriceHistoryId: string
    RoomId: string
    OldPrice: number
    NewPrice: number
    EffectiveAt: string
    ChangedBy: string
    ChangedByName: string
}

// Mengambil seluruh kamar.
// Mengambil daftar kamar dengan filter cabang dan status.
// Tetap mendukung pemanggilan lama getRoomsApi(branchId).
export function getRoomsApi(
    filters?: string | RoomFilters,
): Promise<RoomApi[]> {
    const normalized: RoomFilters =
        typeof filters === 'string'
            ? { branchId: filters }
            : filters ?? {}

    const params = new URLSearchParams()

    if (normalized.branchId) {
        params.set('branchId', normalized.branchId)
    }

    if (normalized.occupancyStatus) {
        params.set('occupancyStatus', normalized.occupancyStatus)
    }

    const query = params.toString()

    return apiRequest<RoomApi[]>(
        `/rooms${query ? `?${query}` : ''}`,
    )
}

export type RoomDetailApi = Omit<RoomApi, 'ActiveBookingMarker'> & {
    BoardingType: 'PUTRA' | 'PUTRI' | 'CAMPUR'
}

export function getRoomByIdApi(
    roomId: string,
): Promise<RoomDetailApi> {
    return apiRequest<RoomDetailApi>(
        `/rooms/${encodeURIComponent(roomId)}`,
    )
}

// Menambahkan kamar.
export function createRoomApi(
    payload: RoomPayload,
): Promise<RoomApi> {
    return apiRequest<RoomApi>('/rooms', {
        method: 'POST',
        body: JSON.stringify(payload),
    })
}

// Menghapus kamar yang belum memiliki riwayat transaksi.
export function deleteRoomApi(
    roomId: string,
): Promise<{ roomId: string; message: string }> {
    return apiRequest<{ roomId: string; message: string }>(
        `/rooms/${encodeURIComponent(roomId)}`,
        { method: 'DELETE' },
    )
}

// Mengedit kamar berdasarkan RoomId.
export function updateRoomApi(
    roomId: string,
    payload: UpdateRoomPayload,
): Promise<RoomApi> {
    return apiRequest<RoomApi>(
        `/rooms/${encodeURIComponent(roomId)}`,
        {
            method: 'PATCH',
            body: JSON.stringify(payload),
        },
    )
}

// Mengambil riwayat perubahan harga kamar.
export function getRoomPriceHistoryApi(
    roomId: string,
): Promise<RoomPriceHistoryApi[]> {
    return apiRequest<RoomPriceHistoryApi[]>(
        `/rooms/${encodeURIComponent(roomId)}/price-history`,
    )
}

export interface RoomFilters {
    branchId?: string
    occupancyStatus?: OccupancyStatus
}

export interface RoomFilters {
    branchId?: string
    occupancyStatus?: OccupancyStatus
}