
const API_BASE_URL = '/api/v1'
const ACCESS_TOKEN_KEY = 'aprilia_kost_access_token'
export const UNAUTHORIZED_EVENT = 'aprilia-kost-unauthorized'

export interface ApiResponse<T> {
    status: 'success'
    data: T
    message: string
    errors: null
    meta: Record<string, unknown> | null
}

export class ApiError extends Error {
    status: number
    code?: string

    constructor(status: number, message: string, code?: string) {
        super(message)
        this.name = 'ApiError'
        this.status = status
        this.code = code
    }
}

// Simpan token sesuai pilihan sesi pengguna.
export function saveAccessToken(
    token: string,
    rememberSession = false,
): void {
    clearAccessToken()

    const storage = rememberSession
        ? localStorage
        : sessionStorage

    storage.setItem(ACCESS_TOKEN_KEY, token)
}

// Ambil token yang tersimpan.
export function getAccessToken(): string | null {
    return (
        sessionStorage.getItem(ACCESS_TOKEN_KEY) ||
        localStorage.getItem(ACCESS_TOKEN_KEY)
    )
}

// Hapus token dari kedua storage.
export function clearAccessToken(): void {
    localStorage.removeItem(ACCESS_TOKEN_KEY)
    sessionStorage.removeItem(ACCESS_TOKEN_KEY)
}

function getErrorMessage(payload: unknown): string {
    if (
        typeof payload === 'object' &&
        payload !== null &&
        'message' in payload &&
        typeof payload.message === 'string'
    ) {
        return payload.message
    }

    return 'Terjadi kesalahan saat menghubungi server.'
}

function getErrorCode(payload: unknown): string | undefined {
    if (
        typeof payload === 'object' &&
        payload !== null &&
        'code' in payload &&
        typeof payload.code === 'string'
    ) {
        return payload.code
    }

    return undefined
}

// Fungsi utama untuk seluruh request API.
export async function apiRequest<T>(
    endpoint: string,
    options: RequestInit = {},
): Promise<T> {
    const headers = new Headers(options.headers)

    if (
        options.body &&
        !(options.body instanceof FormData) &&
        !headers.has('Content-Type')
    ) {
        headers.set('Content-Type', 'application/json')
    }

    const token = getAccessToken()

    if (token && !headers.has('Authorization')) {
        headers.set('Authorization', `Bearer ${token}`)
    }

    const path = endpoint.startsWith('/')
        ? endpoint
        : `/${endpoint}`

    const response = await fetch(
        `${API_BASE_URL}${path}`,
        {
            ...options,
            headers,
        },
    )

    const payload: unknown = await response
        .json()
        .catch(() => null)

    if (!response.ok) {
        // Sesi dicabut/kedaluwarsa: beri tahu layout agar mengarahkan ke login.
        if (
            response.status === 401 &&
            token &&
            !path.startsWith('/auth/')
        ) {
            window.dispatchEvent(new CustomEvent(UNAUTHORIZED_EVENT))
        }

        throw new ApiError(
            response.status,
            getErrorMessage(payload),
            getErrorCode(payload),
        )
    }

    if (
        typeof payload !== 'object' ||
        payload === null ||
        !('status' in payload) ||
        payload.status !== 'success' ||
        !('data' in payload)
    ) {
        throw new ApiError(
            response.status,
            'Format respons dari server tidak sesuai.',
        )
    }

    return payload.data as T
}
