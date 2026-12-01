import { apiRequest } from './api'

export interface OwnerAccountApi {
    OwnerId: string
    Username: string
    FullName: string
    Active: boolean
    LockOutFields: string | null
}

export function getOwnersApi(): Promise<OwnerAccountApi[]> {
    return apiRequest<OwnerAccountApi[]>('/owners')
}

export function createOwnerApi(payload: {
    username: string
    fullName: string
    password: string
}): Promise<OwnerAccountApi> {
    return apiRequest<OwnerAccountApi>('/owners', {
        method: 'POST',
        body: JSON.stringify(payload),
    })
}

export function updateOwnerApi(
    ownerId: string,
    payload: { username?: string; fullName?: string; active?: boolean },
): Promise<OwnerAccountApi> {
    return apiRequest<OwnerAccountApi>(`/owners/${encodeURIComponent(ownerId)}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
    })
}

export function resetOwnerPasswordApi(
    ownerId: string,
    newPassword: string,
): Promise<{ ownerId: string; revokedSessions: number }> {
    return apiRequest<{ ownerId: string; revokedSessions: number }>(
        `/owners/${encodeURIComponent(ownerId)}/reset-password`,
        {
            method: 'POST',
            body: JSON.stringify({ newPassword }),
        },
    )
}
