
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
    Building2,
    KeyRound,
    BedDouble,
    Wrench,
    CalendarCheck,
    AlertTriangle,
    Clock,
    ArrowRight,
    RefreshCw,
} from 'lucide-react'
import OwnerLayout from '../../layouts/owner-layout'
import {
    getDashboardData,
    type DashboardDataApi,
} from '../../services/dashboard'

const ACTIVE_BRANCH_KEY = 'aprilia_kost_active_branch'
const ALL_BRANCHES = 'ALL'

const formatRupiah = (amount: number) =>
    `Rp ${Number(amount || 0).toLocaleString('id-ID')}`

const getDateOnly = (value: string | null | undefined): Date | null => {
    if (!value) return null

    const date = new Date(`${value.slice(0, 10)}T00:00:00`)
    return Number.isNaN(date.getTime()) ? null : date
}

const formatDate = (value: string | null | undefined) => {
    const date = getDateOnly(value)

    if (!date) return 'Waktu belum tersedia'

    return date.toLocaleDateString('id-ID', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
    })
}

const getDaysDifference = (date: Date) => {
    const today = new Date()
    today.setHours(0, 0, 0, 0)

    const target = new Date(date)
    target.setHours(0, 0, 0, 0)

    return Math.ceil(
        (target.getTime() - today.getTime()) /
        (1000 * 60 * 60 * 24),
    )
}

function DashboardPage() {
    const navigate = useNavigate()
    const [dashboard, setDashboard] =
        useState<DashboardDataApi | null>(null)

    const [loading, setLoading] = useState(true)
    const [error, setError] = useState<string | null>(null)
    const [refreshKey, setRefreshKey] = useState(0)

    const [activeBranch, setActiveBranch] = useState(
        () => localStorage.getItem(ACTIVE_BRANCH_KEY) || ALL_BRANCHES,
    )

    // Menerima perubahan cabang dari OwnerLayout.
    useEffect(() => {
        const handleBranchChange = (event: Event) => {
            const customEvent = event as CustomEvent<{
                branchCode?: string
            }>

            setActiveBranch(
                customEvent.detail?.branchCode || ALL_BRANCHES,
            )
        }

        const handleStorageChange = () => {
            setActiveBranch(
                localStorage.getItem(ACTIVE_BRANCH_KEY) || ALL_BRANCHES,
            )
        }

        window.addEventListener(
            'aprilia-kost-branch-change',
            handleBranchChange,
        )

        window.addEventListener('storage', handleStorageChange)

        return () => {
            window.removeEventListener(
                'aprilia-kost-branch-change',
                handleBranchChange,
            )

            window.removeEventListener('storage', handleStorageChange)
        }
    }, [])

    // Mengambil data dashboard dari API backend.
    useEffect(() => {
        let cancelled = false

        const loadData = async () => {
            setLoading(true)
            setError(null)

            try {
                const result = await getDashboardData(activeBranch)

                if (!cancelled) {
                    setDashboard(result)
                }
            } catch (err) {
                if (!cancelled) {
                    const message = err instanceof Error
                        ? err.message
                        : 'Gagal mengambil data dashboard dari server.'

                    setError(message)
                    console.error('Dashboard API error:', err)
                }
            } finally {
                if (!cancelled) {
                    setLoading(false)
                }
            }
        }

        void loadData()

        return () => {
            cancelled = true
        }
    }, [activeBranch, refreshKey])

    const branches = dashboard?.branches ?? []

    const selectedBranch = branches.find(
        (branch) => branch.BranchCode === activeBranch,
    )

    const selectedBranchId = selectedBranch?.BranchId

    const belongsToSelectedBranch = (
        branchId: string | null | undefined,
    ) => !selectedBranchId || branchId === selectedBranchId

    // Kamar, booking, tunggakan, dan metrik sudah difilter
    // oleh backend. Penghuni dan pending payment difilter di frontend.
    const rooms = (dashboard?.rooms ?? []).filter(
        (item) => belongsToSelectedBranch(item.BranchId),
    )

    const residents = (dashboard?.residents ?? []).filter(
        (item) => belongsToSelectedBranch(item.BranchId),
    )

    const bookings = (dashboard?.bookings ?? []).filter(
        (item) => belongsToSelectedBranch(item.BranchId),
    )

    const arrearsData = (dashboard?.arrears ?? []).filter(
        (item) => belongsToSelectedBranch(item.BranchId),
    )

    const pendingPaymentsData = (
        dashboard?.pendingPayments ?? []
    ).filter(
        (item) => belongsToSelectedBranch(item.BranchId),
    )

    const summary = dashboard?.summary

    // Jumlah resmi dihitung backend (GET /dashboard) per cabang aktif; daftar hanya pratinjau.
    const arrearsCount = Math.max(summary?.arrears.count ?? 0, arrearsData.length)
    const pendingVerificationCount = Math.max(
        summary?.pendingVerificationsCount ?? 0,
        pendingPaymentsData.length,
    )
    const newComplaintsCount = summary?.newComplaintsCount ?? 0

    const totalRooms = summary?.rooms.TOTAL ?? rooms.length
    const emptyRooms = summary?.rooms.KOSONG ?? 0
    const occupiedRooms = summary?.rooms.TERISI ?? 0
    const maintenanceRooms = summary?.rooms.PERAWATAN ?? 0

    const occupancyPercentage = totalRooms > 0
        ? ((occupiedRooms / totalRooms) * 100).toFixed(1)
        : '0.0'

    const emptyPercentage = totalRooms > 0
        ? ((emptyRooms / totalRooms) * 100).toFixed(1)
        : '0.0'

    const activeBookings = bookings.filter(
        (booking) => booking.Status === 'AKTIF',
    )

    const totalArrears = summary?.arrears.totalAmount ??
        arrearsData.reduce(
            (total, invoice) => total + Number(invoice.AmountDue || 0),
            0,
        )

    const totalPendingPayments = pendingPaymentsData.reduce(
        (total, payment) => total + Number(payment.Amount || 0),
        0,
    )

    const arrears = arrearsData.slice(0, 5).map((invoice) => ({
        invoiceId: invoice.InvoiceId,
        name: invoice.ResidentName,
        room: invoice.RoomNo,
        branch: invoice.BranchName,
        amount: formatRupiah(invoice.AmountDue),
        detail: 'Tagihan sewa kamar',
        days: `${invoice.OverdueDays} Hari`,
    }))

    const pendingPayments = pendingPaymentsData.slice(0, 5).map(
        (payment) => ({
            paymentId: payment.PaymentId,
            name: payment.ResidentName,
            room: payment.RoomNo,
            time: payment.SubmittedAt
                ? formatDate(payment.SubmittedAt)
                : 'Waktu belum tersedia',
            amount: formatRupiah(payment.Amount),
            detail: `Jatuh tempo ${formatDate(payment.DueDate)}`,
            method: payment.Method || 'Belum diketahui',
        }),
    )

    // Menggunakan EndDate aktual dari database.
    const expiringResidents = residents
        .filter(
            (resident) =>
                resident.Active &&
                !resident.CheckOutId &&
                !resident.CheckOutDate &&
                !!resident.EndDate,
        )
        .map((resident) => {
            const endDate = getDateOnly(resident.EndDate)

            if (!endDate) return null

            const remainingDays = getDaysDifference(endDate)

            return {
                residentId: resident.ResidentId,
                name: resident.FullName,
                room: resident.RoomNo || '-',
                branch: resident.BranchName || '-',
                date: formatDate(resident.EndDate),
                remainingDays,
                remaining: remainingDays === 0
                    ? 'Hari terakhir'
                    : `${remainingDays} hari lagi`,
                status: resident.ContinuationStatus ||
                    'Belum ada data',
                whatsapp: resident.WhatsApp,
            }
        })
        .filter(
            (resident): resident is NonNullable<typeof resident> =>
                resident !== null &&
                resident.remainingDays >= 0 &&
                resident.remainingDays <= 30,
        )
        .sort(
            (a, b) => a.remainingDays - b.remainingDays,
        )
        .slice(0, 5)

    const summaryCards = [
        {
            label: 'TOTAL KAMAR',
            value: String(totalRooms),
            description: activeBranch === ALL_BRANCHES
                ? `${branches.length} cabang terdaftar`
                : selectedBranch?.Name || 'Cabang aktif',
            icon: Building2,
            color: 'purple',
        },
        {
            label: 'KAMAR KOSONG',
            value: String(emptyRooms),
            description: 'Siap huni',
            icon: KeyRound,
            color: 'pink',
            percentage: `${emptyPercentage}%`,
        },
        {
            label: 'KAMAR TERISI',
            value: String(occupiedRooms),
            description: 'Okupansi',
            icon: BedDouble,
            color: 'purple',
            percentage: `${occupancyPercentage}%`,
        },
        {
            label: 'PERAWATAN',
            value: String(maintenanceRooms),
            description: 'Kamar dalam perawatan',
            icon: Wrench,
            color: 'purple',
        },
        {
            label: 'BOOKING',
            value: String(activeBookings.length),
            description: 'Booking aktif',
            icon: CalendarCheck,
            color: 'pink',
        },
        {
            label: 'KELUHAN BARU',
            value: String(newComplaintsCount),
            description: 'Menunggu tindakan pemilik',
            icon: AlertTriangle,
            color: 'red',
        },
    ]

    const currentDate = new Date()

    return (
        <OwnerLayout>
            <div className="dashboard-page">

                <div className="dashboard-breadcrumb">
                    Beranda <span>›</span> <strong>Dashboard</strong>
                </div>

                <div className="dashboard-heading">
                    <div>
                        <h1>Dashboard</h1>
                        <p>
                            Ringkasan kondisi operasional kost.
                            {' '}
                            {activeBranch === ALL_BRANCHES
                                ? 'Semua Cabang'
                                : selectedBranch?.Name || 'Cabang aktif'}
                        </p>
                    </div>

                    <div className="dashboard-sync">
                        <span>◷</span>
                        {currentDate.toLocaleDateString('id-ID', {
                            weekday: 'long',
                            day: '2-digit',
                            month: 'long',
                            year: 'numeric',
                        })}
                        <span>·</span>
                        <span>
                            Sinkron {currentDate.toLocaleTimeString('id-ID', {
                                hour: '2-digit',
                                minute: '2-digit',
                            })} WIB
                        </span>
                        <button
                            type="button"
                            onClick={() => setRefreshKey((value) => value + 1)}
                            disabled={loading}
                            title="Muat ulang dashboard"
                            aria-label="Muat ulang dashboard"
                        >
                            <RefreshCw size={15} />
                        </button>
                    </div>
                </div>

                {loading && (
                    <p role="status" aria-live="polite">
                        Memuat data dashboard dari server...
                    </p>
                )}

                {error && (
                    <div role="alert">
                        <p>Gagal memuat data dashboard: {error}</p>
                        <button
                            type="button"
                            onClick={() => setRefreshKey((value) => value + 1)}
                        >
                            Coba Lagi
                        </button>
                    </div>
                )}

                <section className="summary-grid">
                    {summaryCards.map((card) => {
                        const Icon = card.icon

                        return (
                            <article
                                className={`summary-card ${card.color}`}
                                key={card.label}
                            >
                                <div className="summary-card-top">
                                    <span>{card.label}</span>
                                    <div className="summary-icon">
                                        <Icon size={20} />
                                    </div>
                                </div>

                                <h2>{dashboard ? card.value : '—'}</h2>

                                <div className="summary-card-bottom">
                                    <span>{card.description}</span>

                                    {card.percentage && (
                                        <span className="summary-percentage">
                                            {card.percentage}
                                        </span>
                                    )}

                                    {card.color === 'red' && (
                                        <ArrowRight size={15} />
                                    )}
                                </div>
                            </article>
                        )
                    })}
                </section>

                <section className="dashboard-panels">

                    <article className="dashboard-panel">
                        <div className="panel-heading">
                            <h2>
                                Tunggakan Pembayaran
                                <span className="panel-count danger">
                                    {arrearsCount} Tertunda
                                </span>
                            </h2>
                            <button type="button" onClick={() => navigate('/owner/arrears')}>
                                Lihat Semua →
                            </button>
                        </div>

                        <div className="table-wrapper">
                            <table className="dashboard-table">
                                <thead>
                                    <tr>
                                        <th>Penghuni & Unit</th>
                                        <th>Nominal</th>
                                        <th>Keterlambatan</th>
                                    </tr>
                                </thead>

                                <tbody>
                                    {arrears.length === 0 ? (
                                        <tr>
                                            <td colSpan={3}>
                                                {loading
                                                    ? 'Memuat data tunggakan...'
                                                    : 'Belum ada tunggakan pembayaran.'}
                                            </td>
                                        </tr>
                                    ) : (
                                        arrears.map((item) => (
                                            <tr key={item.invoiceId}>
                                                <td>
                                                    <strong>{item.name}</strong>
                                                    <small>
                                                        {item.room} · {item.branch}
                                                    </small>
                                                </td>
                                                <td>
                                                    <strong>{item.amount}</strong>
                                                    <small>{item.detail}</small>
                                                </td>
                                                <td>
                                                    <span className="status-pill danger">
                                                        <Clock size={12} />
                                                        {item.days}
                                                    </span>
                                                </td>
                                            </tr>
                                        ))
                                    )}
                                </tbody>
                            </table>
                        </div>

                        <div className="panel-total">
                            <span>Total Tunggakan Tertagih</span>
                            <strong>{formatRupiah(totalArrears)}</strong>
                        </div>
                    </article>

                    <article className="dashboard-panel">
                        <div className="panel-heading">
                            <h2>
                                Menunggu Verifikasi
                                <span className="panel-count">
                                    {pendingVerificationCount} Transaksi
                                </span>
                            </h2>
                            <button type="button" onClick={() => navigate('/owner/payments/verification')}>
                                Lihat Semua →
                            </button>
                        </div>

                        <div className="table-wrapper">
                            <table className="dashboard-table">
                                <thead>
                                    <tr>
                                        <th>Penghuni & Kamar</th>
                                        <th>Nominal</th>
                                        <th>Metode</th>
                                        <th>Aksi</th>
                                    </tr>
                                </thead>

                                <tbody>
                                    {pendingPayments.length === 0 ? (
                                        <tr>
                                            <td colSpan={4}>
                                                {loading
                                                    ? 'Memuat pembayaran...'
                                                    : 'Tidak ada pembayaran menunggu verifikasi.'}
                                            </td>
                                        </tr>
                                    ) : (
                                        pendingPayments.map((item) => (
                                            <tr key={item.paymentId}>
                                                <td>
                                                    <strong>{item.name}</strong>
                                                    <small>
                                                        {item.room} · {item.time}
                                                    </small>
                                                </td>
                                                <td>
                                                    <strong>{item.amount}</strong>
                                                    <small>{item.detail}</small>
                                                </td>
                                                <td>
                                                    <span className="method-pill">
                                                        {item.method}
                                                    </span>
                                                </td>
                                                <td>
                                                    <button
                                                        type="button"
                                                        className="detail-button"
                                                        onClick={() => {
                                                            window.location.href =
                                                                '/owner/payments/verification'
                                                        }}
                                                    >
                                                        Detail →
                                                    </button>
                                                </td>
                                            </tr>
                                        ))
                                    )}
                                </tbody>
                            </table>
                        </div>

                        <div className="panel-total">
                            <span>Menunggu Validasi Rekening</span>
                            <strong>
                                {formatRupiah(totalPendingPayments)}
                            </strong>
                        </div>
                    </article>

                </section>

                <section className="dashboard-panel expiring-panel">
                    <div className="panel-heading">
                        <h2>
                            Penghuni Mendekati Akhir Sewa
                            <span className="panel-count">
                                {expiringResidents.length} Terpantau
                            </span>
                        </h2>
                        <button type="button" onClick={() => navigate('/owner/continuations')}>
                            Lihat Semua →
                        </button>
                    </div>

                    <div className="table-wrapper">
                        <table className="dashboard-table">
                            <thead>
                                <tr>
                                    <th>Nama Penghuni</th>
                                    <th>No. Kamar</th>
                                    <th>Cabang</th>
                                    <th>Tanggal Berakhir</th>
                                    <th>Sisa Waktu</th>
                                    <th>Status Kelanjutan</th>
                                    <th>Aksi Kontak</th>
                                </tr>
                            </thead>

                            <tbody>
                                {expiringResidents.length === 0 ? (
                                    <tr>
                                        <td colSpan={7}>
                                            {loading
                                                ? 'Memuat data penghuni...'
                                                : 'Tidak ada penghuni yang mendekati akhir sewa dalam 30 hari.'}
                                        </td>
                                    </tr>
                                ) : (
                                    expiringResidents.map((item) => (
                                        <tr key={item.residentId}>
                                            <td>
                                                <strong>{item.name}</strong>
                                            </td>
                                            <td>{item.room}</td>
                                            <td>{item.branch}</td>
                                            <td>{item.date}</td>
                                            <td>{item.remaining}</td>
                                            <td>
                                                <span className="status-pill neutral">
                                                    {item.status}
                                                </span>
                                            </td>
                                            <td>
                                                {item.whatsapp ? (
                                                    <a
                                                        href={`https://wa.me/${item.whatsapp.replace(/\D/g, '')}`}
                                                        target="_blank"
                                                        rel="noreferrer"
                                                        className="detail-button"
                                                    >
                                                        Hubungi
                                                    </a>
                                                ) : (
                                                    <span>-</span>
                                                )}
                                            </td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                        </table>
                    </div>
                </section>

            </div>
        </OwnerLayout>
    )
}

export default DashboardPage
