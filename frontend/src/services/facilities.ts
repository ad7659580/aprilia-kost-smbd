import { apiRequest } from './api'

export interface RoomFacilityApi {
    FacilityId: string
    RoomId: string
    FacilityType: string
    Quantity: number
    Condition: string
}

export interface RoomServiceApi {
    ServiceId: string
    RoomId: string
    ServiceDate: string
    Description: string
    Cost: number
    Status: 'DALAM_PERBAIKAN' | 'SELESAI'
    Note: string | null
}

export interface RoomFacilityPayload {
    facilityType: string
    quantity: number
    condition: string
}

export interface RoomServicePayload {
    serviceDate: string
    description: string
    cost: number
    status: 'DALAM_PERBAIKAN' | 'SELESAI'
    note?: string | null
}

export function getRoomFacilitiesApi(roomId: string): Promise<RoomFacilityApi[]> {
    return apiRequest<RoomFacilityApi[]>(
        `/rooms/${encodeURIComponent(roomId)}/facilities`,
    )
}

export function createRoomFacilityApi(
    roomId: string,
    payload: RoomFacilityPayload,
): Promise<RoomFacilityApi> {
    return apiRequest<RoomFacilityApi>(
        `/rooms/${encodeURIComponent(roomId)}/facilities`,
        {
            method: 'POST',
            body: JSON.stringify(payload),
        },
    )
}

export function updateRoomFacilityApi(
    roomId: string,
    facilityId: string,
    payload: Partial<RoomFacilityPayload>,
): Promise<RoomFacilityApi> {
    return apiRequest<RoomFacilityApi>(
        `/rooms/${encodeURIComponent(roomId)}/facilities/${encodeURIComponent(facilityId)}`,
        {
            method: 'PATCH',
            body: JSON.stringify(payload),
        },
    )
}

export function getRoomServicesApi(roomId: string): Promise<RoomServiceApi[]> {
    return apiRequest<RoomServiceApi[]>(
        `/rooms/${encodeURIComponent(roomId)}/services`,
    )
}

export function createRoomServiceApi(
    roomId: string,
    payload: RoomServicePayload,
): Promise<RoomServiceApi> {
    return apiRequest<RoomServiceApi>(
        `/rooms/${encodeURIComponent(roomId)}/services`,
        {
            method: 'POST',
            body: JSON.stringify(payload),
        },
    )
}

export function updateRoomServiceApi(
    serviceId: string,
    payload: Partial<RoomServicePayload>,
): Promise<RoomServiceApi> {
    return apiRequest<RoomServiceApi>(
        `/services/${encodeURIComponent(serviceId)}`,
        {
            method: 'PATCH',
            body: JSON.stringify(payload),
        },
    )
}
