import { apiRequest } from './api'

export type PublicBoardingType = 'PUTRA' | 'PUTRI' | 'CAMPUR'
export type PublicAvailability = 'TERSEDIA' | 'SEGERA_KOSONG'

export interface PublicCatalogRoomApi {
    RoomId: string
    BranchId: string
    BranchName: string
    BranchAddress: string
    BoardingType: PublicBoardingType
    RoomNo: string
    RoomType: string
    Area: number
    RentPrice: number
    AvailabilityStatus: PublicAvailability | string
    AvailableFrom: string | null
    CoverPhotoId: string | null
    FacilitySummary: string | null
    OwnerWhatsApp: string | null
}

export interface PublicCatalogFilters {
    branchId?: string
    boardingType?: PublicBoardingType
    roomType?: string
    minPrice?: number
    maxPrice?: number
    availability?: PublicAvailability | 'ALL'
}

export interface PublicRoomPhotoApi {
    PhotoId: string
    RoomId: string
    Caption: string | null
    SortOrder: number
    IsCover: boolean
    CreatedAt: string
}

export interface PublicRoomFacilityApi {
    FacilityId: string
    FacilityType: string
    Quantity: number
    Condition: string
}

export interface PublicRoomDetailApi extends PublicCatalogRoomApi {
    photos: PublicRoomPhotoApi[]
    facilities: PublicRoomFacilityApi[]
}

export interface PublicRoomWhatsAppApi {
    phone: string
    branchName: string
    roomNo: string
    whatsappUrl: string
    message: string
}

function buildQuery(filters: PublicCatalogFilters = {}): string {
    const params = new URLSearchParams()

    if (filters.branchId) params.set('branchId', filters.branchId)
    if (filters.boardingType) params.set('boardingType', filters.boardingType)
    if (filters.roomType) params.set('roomType', filters.roomType)
    if (filters.minPrice !== undefined) params.set('minPrice', String(filters.minPrice))
    if (filters.maxPrice !== undefined) params.set('maxPrice', String(filters.maxPrice))
    if (filters.availability && filters.availability !== 'ALL') {
        params.set('availability', filters.availability)
    }

    const query = params.toString()
    return query ? `?${query}` : ''
}

/** Daftar kamar yang memang dipublikasikan oleh view katalog backend. */
export function getPublicRoomsApi(
    filters: PublicCatalogFilters = {},
): Promise<PublicCatalogRoomApi[]> {
    return apiRequest<PublicCatalogRoomApi[]>(`/public/rooms${buildQuery(filters)}`)
}

/** Detail kamar publik, termasuk galeri foto dan rincian fasilitas. */
export function getPublicRoomByIdApi(
    roomId: string,
): Promise<PublicRoomDetailApi> {
    return apiRequest<PublicRoomDetailApi>(
        `/public/rooms/${encodeURIComponent(roomId)}`,
    )
}

/** Link gambar publik. Path foto server tidak pernah dikirim ke frontend. */
export function getPublicRoomPhotoUrl(
    roomId: string,
    photoId: string,
): string {
    return `/api/v1/public/rooms/${encodeURIComponent(roomId)}/photos/${encodeURIComponent(photoId)}`
}

/** Tautan WhatsApp yang disusun backend untuk kamar tertentu. */
export function getPublicRoomWhatsAppApi(
    roomId: string,
): Promise<PublicRoomWhatsAppApi> {
    return apiRequest<PublicRoomWhatsAppApi>(
        `/public/rooms/${encodeURIComponent(roomId)}/whatsapp-link`,
    )
}
