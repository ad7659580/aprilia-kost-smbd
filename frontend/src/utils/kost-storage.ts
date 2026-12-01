
export type Branch = {
    branch_code: string
    name: string
    address: string
    boarding_type: 'PUTRA' | 'PUTRI' | 'CAMPUR'
}

export type Room = {
    room_no: string
    room_type: string
    area: number
    rent_price: number
    occupancy_status: 'KOSONG' | 'TERISI' | 'PERAWATAN'
    branch_code: string
}

export type Resident = {
    id: number
    name: string
    gender: 'LAKI-LAKI' | 'PEREMPUAN'
    whatsapp: string
    room_no: string
    branch_code: string
    start_date: string
    period_months: 3 | 6
    pin: string
    checkout_date: string | null
}

export type Booking = {
    id: number
    candidate_name: string
    gender: 'LAKI-LAKI' | 'PEREMPUAN'
    whatsapp: string
    room_no: string
    branch_code: string
    planned_checkin: string
    period_months: 3 | 6
    dp_amount: number
    dp_date: string
    receipt_number: string
    cancellation_deadline: string
    status: 'AKTIF' | 'DIBATALKAN' | 'DIKONVERSI' | 'KEDALUWARSA'
    dp_status: 'DIBAYAR' | 'DIPERHITUNGKAN' | 'HANGUS'
    cancellation_note: string
}

export type Invoice = {
    id: number
    resident_id: number
    branch_code: string
    room_no: string
    period_start: string
    period_end: string
    period_months: 3 | 6
    rent_total: number
    dp_deduction: number
    amount_due: number
    due_date: string
    status: 'BELUM_BAYAR' | 'MENUNGGU_VERIFIKASI' | 'LUNAS' | 'TUNGGAK'
    payment_method?: 'TRANSFER' | 'CASH'
    proof_file_name?: string
    proof_file_type?: string
    proof_file_size?: number
    submitted_at?: string
}

export type Facility = {
    id: number
    room_no: string
    branch_code: string
    name: string
    condition: 'BAIK' | 'RUSAK' | 'PERLU_PERBAIKAN'
}

export type Maintenance = {
    id: number
    room_no: string
    branch_code: string
    date: string
    service_type: string
    cost: number
    notes: string
}

export type Expense = {
    id: number
    branch_code: string
    date: string
    category: 'Listrik' | 'Air' | 'Internet' | 'Perbaikan umum' | 'Lainnya'
    amount: number
    description: string
}

/* =========================================
   ROOM PHOTO - SCR-22
========================================= */

export type RoomPhoto = {
    photo_id: string
    room_no: string
    branch_code: string
    photo_path: string
    caption: string
    sort_order: number
    is_cover: boolean
    created_at: string
}

export type ResidentSession = {
    resident_id: number
}
export type ResidentAuthUser = { id: string; fullName: string; roomNo: string; roomId: string; branchId: string; branchName: string; checkInId: string; role: 'RESIDENT' }

export type OwnerSession = {
    role: 'owner' | 'super_admin'
    username: string
}

/* =========================================
   LOCAL STORAGE KEYS
========================================= */

const BRANCH_KEY = 'aprilia_kost_branches'
const ROOM_KEY = 'aprilia_kost_rooms'
const RESIDENT_KEY = 'aprilia_kost_residents'
const BOOKING_KEY = 'aprilia_kost_bookings'
const INVOICE_KEY = 'aprilia_kost_invoices'
const FACILITY_KEY = 'aprilia_kost_facilities'
const MAINTENANCE_KEY = 'aprilia_kost_maintenance'
const EXPENSE_KEY = 'aprilia_kost_expenses'
const ROOM_PHOTO_KEY = 'aprilia_kost_room_photos'
const RESIDENT_SESSION_KEY = 'aprilia_kost_resident_session'
const RESIDENT_AUTH_SESSION_KEY = 'aprilia_kost_resident_auth_session'
const OWNER_SESSION_KEY = 'aprilia_kost_owner_session'
const OWNER_LOGGED_OUT_KEY = 'aprilia_kost_owner_logged_out'

/* =========================================
   STORAGE HELPERS
========================================= */

function readData<T>(key: string): T[] {
    try {
        const data = localStorage.getItem(key)
        return data ? JSON.parse(data) as T[] : []
    } catch {
        return []
    }
}

function saveData<T>(key: string, data: T[]) {
    localStorage.setItem(key, JSON.stringify(data))
}

/* =========================================
   BRANCH
========================================= */

export const getBranches = () => readData<Branch>(BRANCH_KEY)
export const saveBranches = (data: Branch[]) =>
    saveData(BRANCH_KEY, data)

/* =========================================
   ROOM
========================================= */

export const getRooms = () => readData<Room>(ROOM_KEY)
export const saveRooms = (data: Room[]) =>
    saveData(ROOM_KEY, data)

/* =========================================
   RESIDENT
========================================= */

export const getResidents = () => readData<Resident>(RESIDENT_KEY)
export const saveResidents = (data: Resident[]) =>
    saveData(RESIDENT_KEY, data)

/* =========================================
   BOOKING
========================================= */

export const getBookings = () => readData<Booking>(BOOKING_KEY)
export const saveBookings = (data: Booking[]) =>
    saveData(BOOKING_KEY, data)

/* =========================================
   INVOICE
========================================= */

export const getInvoices = () => readData<Invoice>(INVOICE_KEY)
export const saveInvoices = (data: Invoice[]) =>
    saveData(INVOICE_KEY, data)

/* =========================================
   FACILITY
========================================= */

export const getFacilities = () => readData<Facility>(FACILITY_KEY)
export const saveFacilities = (data: Facility[]) =>
    saveData(FACILITY_KEY, data)

/* =========================================
   MAINTENANCE
========================================= */

export const getMaintenances = () => readData<Maintenance>(MAINTENANCE_KEY)
export const saveMaintenances = (data: Maintenance[]) =>
    saveData(MAINTENANCE_KEY, data)

/* =========================================
   EXPENSE
========================================= */

export const getExpenses = () => readData<Expense>(EXPENSE_KEY)
export const saveExpenses = (data: Expense[]) =>
    saveData(EXPENSE_KEY, data)

/* =========================================
   ROOM PHOTO - SCR-22
========================================= */

export const getRoomPhotos = () =>
    readData<RoomPhoto>(ROOM_PHOTO_KEY)

export const saveRoomPhotos = (data: RoomPhoto[]) =>
    saveData(ROOM_PHOTO_KEY, data)

/* =========================================
   RESIDENT SESSION
========================================= */

export function saveResidentSession(residentId: number, rememberSession = false) {
    clearResidentSession()
    const storage = rememberSession ? localStorage : sessionStorage
    const session: ResidentSession = { resident_id: residentId }
    storage.setItem(RESIDENT_SESSION_KEY, JSON.stringify(session))
}

export function getResidentSession(): ResidentSession | null {
    try {
        const data = sessionStorage.getItem(RESIDENT_SESSION_KEY) || localStorage.getItem(RESIDENT_SESSION_KEY)
        return data ? JSON.parse(data) as ResidentSession : null
    } catch {
        return null
    }
}
export function getCurrentResident(): Resident | null {
    const session = getResidentSession()

    if (!session) return null

    const residents = getResidents()

    return residents.find(
        resident =>
            resident.id === session.resident_id &&
            resident.checkout_date === null
    ) ?? null
}

export function clearResidentSession() {
    localStorage.removeItem(RESIDENT_SESSION_KEY)
    sessionStorage.removeItem(RESIDENT_SESSION_KEY)
}

export function saveResidentAuthSession(user: ResidentAuthUser, rememberSession = false) {
    clearResidentAuthSession()
    const storage = rememberSession ? localStorage : sessionStorage
    storage.setItem(RESIDENT_AUTH_SESSION_KEY, JSON.stringify(user))
}

export function getResidentAuthSession(): ResidentAuthUser | null {
    try {
        const data = sessionStorage.getItem(RESIDENT_AUTH_SESSION_KEY) || localStorage.getItem(RESIDENT_AUTH_SESSION_KEY)
        if (!data) return null
        const parsed: unknown = JSON.parse(data)
        if (typeof parsed !== 'object' || parsed === null) return null
        const user = parsed as Record<string, unknown>
        if (typeof user.id !== 'string' || typeof user.fullName !== 'string' || typeof user.roomNo !== 'string' || typeof user.roomId !== 'string' || typeof user.branchId !== 'string' || typeof user.branchName !== 'string' || typeof user.checkInId !== 'string' || user.role !== 'RESIDENT') return null
        return user as ResidentAuthUser
    } catch {
        return null
    }
}

export function clearResidentAuthSession() {
    localStorage.removeItem(RESIDENT_AUTH_SESSION_KEY)
    sessionStorage.removeItem(RESIDENT_AUTH_SESSION_KEY)
}

/* =========================================
   OWNER SESSION
========================================= */

export function isOwnerLoggedOut(): boolean {
    try {
        return sessionStorage.getItem(OWNER_LOGGED_OUT_KEY) === '1'
    } catch {
        return false
    }
}

export function clearOwnerSession() {
    localStorage.removeItem(OWNER_SESSION_KEY)
    try {
        sessionStorage.removeItem(OWNER_SESSION_KEY)
        sessionStorage.setItem(OWNER_LOGGED_OUT_KEY, '1')
    } catch {
        // Abaikan jika sessionStorage tidak tersedia.
    }
}

export function saveOwnerSession(
    username: string,
    rememberSession: boolean,
    role: 'owner' | 'super_admin' = 'owner',
) {
    const session: OwnerSession = {
        role,
        username,
    }

    const serializedSession = JSON.stringify(session)

    try {
        sessionStorage.removeItem(OWNER_LOGGED_OUT_KEY)

        if (rememberSession) {
            localStorage.setItem(
                OWNER_SESSION_KEY,
                serializedSession,
            )
            sessionStorage.removeItem(OWNER_SESSION_KEY)
        } else {
            sessionStorage.setItem(
                OWNER_SESSION_KEY,
                serializedSession,
            )
            localStorage.removeItem(OWNER_SESSION_KEY)
        }
    } catch {
        throw new Error('Gagal menyimpan sesi Owner.')
    }
}

export function getOwnerSession(): OwnerSession | null {
    try {
        const sessionData =
            sessionStorage.getItem(OWNER_SESSION_KEY) ||
            localStorage.getItem(OWNER_SESSION_KEY)

        if (!sessionData) return null

        const parsed: unknown = JSON.parse(sessionData)

        if (typeof parsed !== 'object' || parsed === null) {
            return null
        }

        const session = parsed as Record<string, unknown>

        if (
            (session.role !== 'owner' && session.role !== 'super_admin') ||
            typeof session.username !== 'string'
        ) {
            return null
        }

        return {
            role: session.role as 'owner' | 'super_admin',
            username: session.username,
        }
    } catch {
        return null
    }
}