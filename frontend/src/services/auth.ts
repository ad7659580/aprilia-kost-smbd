
import { apiRequest } from './api'

export interface SuperAdminLoginResult {
    token: string
    expiresAt: string
    user: {
        id: string
        username: string
        fullName: string
        role: 'SUPER_ADMIN'
    }
}

export interface OwnerLoginResult {
    token: string
    expiresAt: string
    user: {
        id: string
        username: string
        fullName: string
        role: 'OWNER'
    }
}

export interface ResidentLoginResult {
    token: string
    expiresAt: string
    user: {
        id: string
        fullName: string
        roomNo: string
        roomId: string
        branchId: string
        branchName: string
        checkInId: string
        role: 'RESIDENT'
    }
}

// Login super admin
export function loginSuperAdmin(
    username: string,
    password: string,
): Promise<SuperAdminLoginResult> {
    return apiRequest<SuperAdminLoginResult>(
        '/auth/super-admin/login',
        {
            method: 'POST',
            body: JSON.stringify({ username, password }),
        },
    )
}

// Login pemilik
export function loginOwner(
    username: string,
    password: string,
): Promise<OwnerLoginResult> {
    return apiRequest<OwnerLoginResult>(
        '/auth/owner/login',
        {
            method: 'POST',
            body: JSON.stringify({ username, password }),
        },
    )
}

// Login penghuni
export function loginResident(
    roomNo: string,
    pin: string,
): Promise<ResidentLoginResult> {
    return apiRequest<ResidentLoginResult>(
        '/auth/resident/login',
        {
            method: 'POST',
            body: JSON.stringify({ roomNo, pin }),
        },
    )
}

// Logout pengguna
// Token dapat diberikan eksplisit agar logout tetap mengirim token
// walaupun penyimpanan lokal sudah dibersihkan lebih dulu.
export function logoutUser(token?: string | null): Promise<null> {
    return apiRequest<null>(
        '/auth/logout',
        {
            method: 'POST',
            headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        },
    )
}
