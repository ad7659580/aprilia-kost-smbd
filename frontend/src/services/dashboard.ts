import { apiRequest } from './api'

export interface DashboardSummaryApi {
    rooms: {
        KOSONG: number
        TERISI: number
        PERAWATAN: number
        TOTAL: number
    }
    pendingVerificationsCount: number
    arrears: {
        count: number
        totalAmount: number
    }
    continuationDueCount: number
    newComplaintsCount: number
}

export interface DashboardBranchApi {
    BranchId: string
    BranchCode: string
    Name: string
    Address: string
    BoardingType: 'PUTRA' | 'PUTRI' | 'CAMPUR'
    TotalRooms: number
}

export interface DashboardRoomApi {
    BranchId: string
    BranchName: string
    RoomId: string
    RoomNo: string
    RoomType: string
    Area: number
    OccupancyStatus: 'KOSONG' | 'TERISI' | 'PERAWATAN'
    ActiveBookingMarker: number
    RentPrice: number
}

export interface DashboardResidentApi {
    ResidentId: string
    FullName: string
    Gender: string
    WhatsApp: string
    Active: boolean
    CheckInId: string | null
    StartDate: string | null
    EndDate: string | null
    Period: number | null
    ContinuationStatus: string | null
    RoomId: string | null
    RoomNo: string | null
    BranchId: string | null
    BranchName: string | null
    CheckOutId: string | null
    CheckOutDate: string | null
}

export interface DashboardBookingApi {
    BookingId: string
    RoomId: string
    RoomNo: string
    BranchId: string
    BranchName: string
    CandidateName: string
    Contact: string
    Gender: string
    Period: number
    PlannedCheckin: string
    DPAmount: number
    DPDate: string
    DPStatus: string
    Status: string
    Deadline: string
    CancelledAt: string | null
    DpReceiptNo: string | null
    DpPdfPath: string | null
}

export interface DashboardArrearsApi {
    InvoiceId: string
    ResidentId: string
    ResidentName: string
    ResidentWhatsApp: string
    RoomNo: string
    BranchId: string
    BranchName: string
    AmountDue: number
    DueDate: string
    OverdueDays: number
    InvoiceStatus: string
}

export interface DashboardPendingPaymentApi {
    PaymentId: string
    InvoiceId: string
    ResidentId: string
    ResidentName: string
    RoomNo: string
    BranchId: string
    BranchName: string
    Amount: number
    Method: string
    SubmittedAt: string | null
    ProofPath: string | null
    Period: number
    DueDate: string
}

export interface DashboardDataApi {
    summary: DashboardSummaryApi
    branches: DashboardBranchApi[]
    rooms: DashboardRoomApi[]
    residents: DashboardResidentApi[]
    bookings: DashboardBookingApi[]
    arrears: DashboardArrearsApi[]
    pendingPayments: DashboardPendingPaymentApi[]
}

function branchQuery(branchId?: string): string {
    return branchId
        ? `?branchId=${encodeURIComponent(branchId)}`
        : ''
}

export async function getDashboardData(
    branchCode?: string,
): Promise<DashboardDataApi> {
    // Ambil daftar cabang untuk mendapatkan BranchId.
    const branches = await apiRequest<DashboardBranchApi[]>(
        '/branches',
    )

    let branchId: string | undefined

    if (branchCode && branchCode !== 'ALL') {
        const selectedBranch = branches.find(
            (branch) => branch.BranchCode === branchCode,
        )

        if (!selectedBranch) {
            throw new Error(
                `Cabang ${branchCode} tidak ditemukan.`,
            )
        }

        branchId = selectedBranch.BranchId
    }

    const query = branchQuery(branchId)

    // Ambil data dashboard dari backend secara bersamaan.
    const [
        summary,
        rooms,
        residents,
        bookings,
        arrears,
        pendingPayments,
    ] = await Promise.all([
        apiRequest<DashboardSummaryApi>(
            `/dashboard${query}`,
        ),
        apiRequest<DashboardRoomApi[]>(
            `/rooms${query}`,
        ),
        apiRequest<DashboardResidentApi[]>(
            '/residents?active=true',
        ),
        apiRequest<DashboardBookingApi[]>(
            `/bookings${query}`,
        ),
        apiRequest<DashboardArrearsApi[]>(
            `/arrears${query}`,
        ),
        apiRequest<DashboardPendingPaymentApi[]>(
            '/payments/pending',
        ),
    ])

    return {
        summary,
        branches,
        rooms,
        residents,
        bookings,
        arrears,
        pendingPayments,
    }
}