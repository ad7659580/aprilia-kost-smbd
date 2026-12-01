import { apiRequest } from './api'

/**
 * Data fasilitas yang dikembalikan backend untuk kamar milik penghuni login.
 * Identitas penghuni dan pembatasan kamar ditentukan oleh JWT di backend.
 */
export interface ResidentRoomFacilityApi {
    FacilityId: string
    FacilityType: string
    Quantity: number
    Condition: string
    RoomNo: string
}

/** Riwayat servis yang dikembalikan backend untuk kamar penghuni login. */
export interface ResidentRoomServiceApi {
    ServiceId: string
    ServiceDate: string
    Description: string
    Status: string
    Note: string | null
    RoomNo: string
}

export function getResidentRoomFacilitiesApi(): Promise<ResidentRoomFacilityApi[]> {
    return apiRequest<ResidentRoomFacilityApi[]>('/resident-portal/me/facilities')
}

export function getResidentRoomServicesApi(): Promise<ResidentRoomServiceApi[]> {
    return apiRequest<ResidentRoomServiceApi[]>('/resident-portal/me/services')
}
