import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
    BedDouble,
    Shirt,
    Armchair,
    Wind,
    Bath,
    Package,
    CalendarDays,
    Wrench,
    CheckCircle2,
    Clock3,
    AlertTriangle,
    Info,
    House,
    Sofa,
    ChevronLeft,
    ChevronRight,
    RefreshCw,
} from 'lucide-react'

import ResidentLayout from '../../layouts/resident-layout'
import {
    getResidentRoomFacilitiesApi,
    getResidentRoomServicesApi,
    type ResidentRoomFacilityApi,
    type ResidentRoomServiceApi,
} from '../../services/resident-room-info'

import './room-info-page.css'

type ServiceFilter = 'ALL' | 'SELESAI' | 'DALAM_PERBAIKAN'

const ITEMS_PER_PAGE = 3

const formatDate = (value?: string) => {
    if (!value) return '-'

    const date = new Date(value)
    if (Number.isNaN(date.getTime())) return '-'

    return date.toLocaleDateString('id-ID', {
        day: '2-digit',
        month: 'long',
        year: 'numeric',
        timeZone: 'Asia/Jakarta',
    })
}

const normalizeServiceStatus = (value?: string) => {
    const status = String(value || '')
        .toUpperCase()
        .replace(/[\s-]+/g, '_')

    if (['SELESAI', 'COMPLETED', 'DONE'].includes(status)) {
        return 'SELESAI'
    }

    if (
        [
            'DALAM_PERBAIKAN',
            'DALAM_PROSES',
            'DIPROSES',
            'IN_PROGRESS',
            'PROCESS',
        ].includes(status)
    ) {
        return 'DALAM_PERBAIKAN'
    }

    return 'TIDAK_DIKETAHUI'
}

const getConditionLabel = (condition: string) => {
    switch (String(condition || '').toUpperCase()) {
        case 'BAIK':
            return 'Baik'
        case 'RUSAK':
            return 'Rusak'
        case 'PERLU_PERBAIKAN':
            return 'Perlu Perbaikan'
        default:
            return condition || 'Belum Dicatat'
    }
}

const getConditionClass = (condition: string) => {
    switch (String(condition || '').toUpperCase()) {
        case 'BAIK':
            return 'room-info-condition-good'
        case 'RUSAK':
            return 'room-info-condition-damaged'
        case 'PERLU_PERBAIKAN':
            return 'room-info-condition-repair'
        default:
            return 'room-info-condition-unknown'
    }
}

const getServiceStatusLabel = (status?: string) => {
    const normalized = normalizeServiceStatus(status)

    if (normalized === 'SELESAI') return 'Selesai'
    if (normalized === 'DALAM_PERBAIKAN') return 'Dalam Perbaikan'

    return status || 'Belum Diperbarui'
}

const getFacilityIcon = (name: string) => {
    const value = name.toLowerCase()

    if (
        value.includes('tidur') ||
        value.includes('bed') ||
        value.includes('kasur')
    ) {
        return BedDouble
    }

    if (value.includes('lemari') || value.includes('pakaian')) {
        return Shirt
    }

    if (value.includes('meja') || value.includes('kursi')) {
        return Armchair
    }

    if (
        value.includes('ac') ||
        value.includes('air conditioner') ||
        value.includes('pendingin')
    ) {
        return Wind
    }

    if (value.includes('mandi') || value.includes('bathroom')) {
        return Bath
    }

    if (value.includes('sofa') || value.includes('ruang')) {
        return Sofa
    }

    return Package
}

function getErrorMessage(error: unknown) {
    return error instanceof Error && error.message
        ? error.message
        : 'Terjadi kesalahan saat menghubungi server.'
}

function RoomInfoPage() {
    const [facilities, setFacilities] = useState<ResidentRoomFacilityApi[]>([])
    const [services, setServices] = useState<ResidentRoomServiceApi[]>([])
    const [serviceFilter, setServiceFilter] = useState<ServiceFilter>('ALL')
    const [currentPage, setCurrentPage] = useState(1)
    const [loading, setLoading] = useState(true)
    const [loadError, setLoadError] = useState('')

    const loadRoomInfo = useCallback(async () => {
        setLoading(true)
        setLoadError('')

        try {
            const [facilityData, serviceData] = await Promise.all([
                getResidentRoomFacilitiesApi(),
                getResidentRoomServicesApi(),
            ])

            setFacilities(facilityData)
            setServices(serviceData)
        } catch (error) {
            setLoadError(getErrorMessage(error))
        } finally {
            setLoading(false)
        }
    }, [])

    useEffect(() => {
        void loadRoomInfo()
    }, [loadRoomInfo])

    // Backend hanya mengirim nomor kamar pada data penghuni yang sedang login.
    const roomNumber =
        facilities[0]?.RoomNo || services[0]?.RoomNo || 'Hunian Aktif'

    const myFacilities = useMemo(
        () => [...facilities].sort((a, b) =>
            a.FacilityType.localeCompare(b.FacilityType),
        ),
        [facilities],
    )

    const myServices = useMemo(
        () => [...services].sort((a, b) =>
            new Date(b.ServiceDate).getTime() - new Date(a.ServiceDate).getTime(),
        ),
        [services],
    )

    const completedCount = myServices.filter(
        item => normalizeServiceStatus(item.Status) === 'SELESAI',
    ).length

    const inProgressCount = myServices.filter(
        item => normalizeServiceStatus(item.Status) === 'DALAM_PERBAIKAN',
    ).length

    const filteredServices = useMemo(() => {
        if (serviceFilter === 'ALL') return myServices

        return myServices.filter(
            item => normalizeServiceStatus(item.Status) === serviceFilter,
        )
    }, [myServices, serviceFilter])

    const totalPages = Math.max(
        1,
        Math.ceil(filteredServices.length / ITEMS_PER_PAGE),
    )
    const safePage = Math.min(currentPage, totalPages)
    const displayedServices = filteredServices.slice(
        (safePage - 1) * ITEMS_PER_PAGE,
        safePage * ITEMS_PER_PAGE,
    )

    return (
        <ResidentLayout>
            <div className="room-info-page">
                <div className="room-info-breadcrumb">
                    <Link to="/resident/portal">Portal Penghuni</Link>
                    <span className="room-info-breadcrumb-arrow">›</span>
                    <strong>Fasilitas & Servis</strong>
                </div>

                <div className="room-info-top">
                    <div className="room-info-title">
                        <h1>Fasilitas & Servis</h1>
                        <p>
                            Lihat fasilitas kamar Anda dan pantau riwayat
                            perawatannya.
                        </p>
                    </div>

                    <div className="room-info-top-actions">
                        <Link
                            to="/resident/complaints"
                            className="room-info-report-btn"
                        >
                            <Wrench size={15} />
                            Lapor Kerusakan
                        </Link>

                        <div className="room-info-room-card">
                            <div className="room-info-room-icon">
                                <House size={20} />
                            </div>
                            <div className="room-info-room-text">
                                <div className="room-info-room-title">
                                    <strong>
                                        {roomNumber === 'Hunian Aktif'
                                            ? roomNumber
                                            : `Kamar ${roomNumber}`}
                                    </strong>
                                    <span className="room-info-active-badge">
                                        <span />
                                        Terhubung ke akun penghuni
                                    </span>
                                </div>
                                <p>Data kamar berdasarkan sesi login Anda</p>
                            </div>
                        </div>
                    </div>
                </div>

                {loadError && (
                    <div className="room-info-contact-notice" role="alert">
                        <AlertTriangle size={15} />
                        <span>{loadError}</span>
                        <button
                            type="button"
                            onClick={() => void loadRoomInfo()}
                            aria-label="Muat ulang data"
                        >
                            <RefreshCw size={14} /> Muat ulang
                        </button>
                    </div>
                )}

                {loading ? (
                    <div className="room-info-empty-list" role="status">
                        <RefreshCw size={28} />
                        <strong>Memuat Fasilitas & Riwayat Servis</strong>
                        <p>Data sedang diambil dari server.</p>
                    </div>
                ) : (
                    <>
                        <section className="room-info-section">
                            <div className="room-info-section-heading">
                                <div>
                                    <h2>Fasilitas Kamar Saya</h2>
                                    <p>
                                        Daftar fasilitas yang tercatat untuk kamar Anda.
                                    </p>
                                </div>
                                <span className="room-info-count-badge">
                                    <Package size={13} />
                                    {myFacilities.length} Fasilitas Terdaftar
                                </span>
                            </div>

                            {myFacilities.length === 0 ? (
                                <div className="room-info-empty-list">
                                    <Package size={32} />
                                    <strong>Belum Ada Fasilitas Terdaftar</strong>
                                    <p>
                                        Data fasilitas kamar Anda belum dicatat
                                        oleh pengelola kost.
                                    </p>
                                </div>
                            ) : (
                                <div className="room-info-facility-grid">
                                    {myFacilities.map(facility => {
                                        const Icon = getFacilityIcon(facility.FacilityType)
                                        return (
                                            <article
                                                className="room-info-facility-card"
                                                key={facility.FacilityId}
                                            >
                                                <div className="room-info-facility-top">
                                                    <div className="room-info-facility-icon">
                                                        <Icon size={20} />
                                                    </div>
                                                    <span
                                                        className={`room-info-condition ${getConditionClass(facility.Condition)}`}
                                                    >
                                                        {getConditionLabel(facility.Condition)}
                                                    </span>
                                                </div>
                                                <div className="room-info-facility-name-row">
                                                    <h3>{facility.FacilityType}</h3>
                                                    <span className="room-info-quantity">
                                                        {Number(facility.Quantity) || 0} Unit
                                                    </span>
                                                </div>
                                                <p className="room-info-facility-description">
                                                    Fasilitas inventaris kamar {facility.RoomNo}.
                                                </p>
                                                <div className="room-info-facility-footer">
                                                    <span>
                                                        Kode data: <code>{facility.FacilityId.slice(0, 8)}…</code>
                                                    </span>
                                                </div>
                                            </article>
                                        )
                                    })}
                                </div>
                            )}

                            <div className="room-info-inventory-note">
                                <Info size={15} />
                                <p>
                                    <strong>
                                        Seluruh fasilitas di atas merupakan inventaris
                                        yang tercatat untuk kamar Anda.
                                    </strong>
                                    {' '}Jika terdapat ketidaksesuaian jumlah atau fungsi
                                    fasilitas, silakan laporkan melalui menu Lapor Kerusakan.
                                </p>
                            </div>
                        </section>

                        <section className="room-info-section room-info-history-section">
                            <div className="room-info-history-heading">
                                <div>
                                    <h2>Riwayat Servis Kamar</h2>
                                    <p>
                                        Catatan perawatan, pemeliharaan, dan perbaikan
                                        fasilitas kamar Anda.
                                    </p>
                                </div>

                                <div className="room-info-service-filters">
                                    <button
                                        type="button"
                                        className={serviceFilter === 'ALL' ? 'active' : ''}
                                        onClick={() => {
                                            setServiceFilter('ALL')
                                            setCurrentPage(1)
                                        }}
                                    >
                                        Semua Servis
                                        <span>{myServices.length}</span>
                                    </button>
                                    <button
                                        type="button"
                                        className={serviceFilter === 'SELESAI' ? 'active' : ''}
                                        onClick={() => {
                                            setServiceFilter('SELESAI')
                                            setCurrentPage(1)
                                        }}
                                    >
                                        Selesai
                                        <span>{completedCount}</span>
                                    </button>
                                    <button
                                        type="button"
                                        className={serviceFilter === 'DALAM_PERBAIKAN' ? 'active' : ''}
                                        onClick={() => {
                                            setServiceFilter('DALAM_PERBAIKAN')
                                            setCurrentPage(1)
                                        }}
                                    >
                                        Dalam Perbaikan
                                        <span>{inProgressCount}</span>
                                    </button>
                                </div>
                            </div>

                            {filteredServices.length === 0 ? (
                                <div className="room-info-empty-list">
                                    <CalendarDays size={32} />
                                    <strong>
                                        {myServices.length === 0
                                            ? 'Belum Ada Riwayat Servis'
                                            : 'Tidak Ada Data pada Filter Ini'}
                                    </strong>
                                    <p>
                                        {myServices.length === 0
                                            ? 'Riwayat perawatan kamar akan ditampilkan setelah dicatat oleh pengelola kost.'
                                            : 'Tidak ditemukan catatan servis dengan status yang dipilih.'}
                                    </p>
                                </div>
                            ) : (
                                <div className="room-info-table-wrapper">
                                    <table className="room-info-table">
                                        <thead>
                                            <tr>
                                                <th>TANGGAL SERVIS</th>
                                                <th>FASILITAS / ITEM</th>
                                                <th>DESKRIPSI PERAWATAN & TINDAKAN</th>
                                                <th>BIAYA SERVIS</th>
                                                <th>STATUS</th>
                                                <th>CATATAN PENGELOLA</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {displayedServices.map(service => {
                                                const status = normalizeServiceStatus(service.Status)
                                                return (
                                                    <tr key={service.ServiceId}>
                                                        <td>
                                                            <strong className="room-info-service-date">
                                                                {formatDate(service.ServiceDate)}
                                                            </strong>
                                                        </td>
                                                        <td>
                                                            <strong className="room-info-service-name">
                                                                Servis Kamar {service.RoomNo}
                                                            </strong>
                                                        </td>
                                                        <td className="room-info-service-description">
                                                            {service.Description || '-'}
                                                        </td>
                                                        <td>
                                                            <strong className="room-info-service-cost">
                                                                Tidak dicatat
                                                            </strong>
                                                        </td>
                                                        <td>
                                                            <span
                                                                className={`room-info-service-status ${status === 'SELESAI'
                                                                    ? 'completed'
                                                                    : status === 'DALAM_PERBAIKAN'
                                                                        ? 'in-progress'
                                                                        : 'unknown'
                                                                    }`}
                                                            >
                                                                {status === 'SELESAI' ? (
                                                                    <CheckCircle2 size={12} />
                                                                ) : status === 'DALAM_PERBAIKAN' ? (
                                                                    <Clock3 size={12} />
                                                                ) : (
                                                                    <Info size={12} />
                                                                )}
                                                                {getServiceStatusLabel(service.Status)}
                                                            </span>
                                                        </td>
                                                        <td className="room-info-service-notes">
                                                            {service.Note || '-'}
                                                        </td>
                                                    </tr>
                                                )
                                            })}
                                        </tbody>
                                    </table>
                                </div>
                            )}

                            <div className="room-info-table-footer">
                                <div>
                                    <Info size={13} />
                                    Status pemeliharaan mengikuti pembaruan terakhir
                                    dari pengelola kost.
                                </div>
                                <div className="room-info-pagination">
                                    <span>
                                        Menampilkan {filteredServices.length === 0
                                            ? 0
                                            : (safePage - 1) * ITEMS_PER_PAGE + 1}
                                        –{Math.min(
                                            safePage * ITEMS_PER_PAGE,
                                            filteredServices.length,
                                        )}
                                        {' '}dari {filteredServices.length} catatan
                                    </span>
                                    <button
                                        type="button"
                                        disabled={safePage <= 1}
                                        onClick={() => setCurrentPage(page => Math.max(1, page - 1))}
                                        aria-label="Halaman sebelumnya"
                                    >
                                        <ChevronLeft size={14} />
                                    </button>
                                    <button
                                        type="button"
                                        disabled={safePage >= totalPages}
                                        onClick={() => setCurrentPage(page => Math.min(totalPages, page + 1))}
                                        aria-label="Halaman berikutnya"
                                    >
                                        <ChevronRight size={14} />
                                    </button>
                                </div>
                            </div>
                        </section>
                    </>
                )}

                <section className="room-info-policy-card">
                    <div className="room-info-policy-mark" />
                    <div className="room-info-policy-content">
                        <h3>Kebijakan Pemeliharaan Kamar</h3>
                        <p>
                            Seluruh biaya pemeliharaan yang merupakan inventaris
                            kost ditanggung oleh pengelola sesuai ketentuan yang berlaku.
                        </p>
                        <span>
                            Jika terdapat fasilitas yang rusak atau tidak berfungsi
                            dengan baik, segera laporkan melalui menu Lapor Kerusakan.
                        </span>
                    </div>
                    <Link
                        to="/resident/complaints"
                        className="room-info-whatsapp-btn"
                    >
                        <Wrench size={17} />
                        Lapor Kerusakan
                    </Link>
                </section>
            </div>
        </ResidentLayout>
    )
}

export default RoomInfoPage
