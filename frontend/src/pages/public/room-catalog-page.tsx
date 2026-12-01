import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
    CalendarDays,
    Clock3,
    BedDouble,
    ChevronLeft,
    ChevronRight,
    Filter,
    RotateCcw,
    MessageCircle,
    ArrowRight,
    AlertCircle,
    RefreshCw,
    Home,
} from 'lucide-react'

import PublicLayout from '../../layouts/public-layout'
import {
    getPublicRoomsApi,
    getPublicRoomPhotoUrl,
    getPublicRoomWhatsAppApi,
    type PublicCatalogRoomApi,
    type PublicBoardingType,
} from '../../services/public-catalog'

import './room-catalog-page.css'

const ITEMS_PER_PAGE = 6
const PLACEHOLDER_IMAGE = '/rooms/room-placeholder.svg'

type CatalogBranch = {
    BranchId: string
    Name: string
    Address: string
    BoardingType: PublicBoardingType
}

const formatCurrency = (value: number) =>
    new Intl.NumberFormat('id-ID', {
        style: 'currency',
        currency: 'IDR',
        maximumFractionDigits: 0,
    }).format(Number(value) || 0)

const formatDate = (value?: string | null) => {
    if (!value) return '-'

    const date = new Date(value)
    if (Number.isNaN(date.getTime())) return '-'

    return date.toLocaleDateString('id-ID', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        timeZone: 'Asia/Jakarta',
    })
}

const getBoardingLabel = (type: PublicBoardingType) => {
    switch (type) {
        case 'PUTRA': return 'Putra'
        case 'PUTRI': return 'Putri'
        case 'CAMPUR': return 'Campur'
        default: return type
    }
}

function parseFacilitySummary(value: string | null): string[] {
    if (!value?.trim()) return []

    try {
        const parsed: unknown = JSON.parse(value)
        if (Array.isArray(parsed)) {
            return parsed
                .filter((item): item is string => typeof item === 'string')
                .map(item => item.trim())
                .filter(Boolean)
                .slice(0, 3)
        }
    } catch {
        // FacilitySummary dapat berupa teks agregat, bukan JSON.
    }

    return value
        .split(/[,;|]/)
        .map(item => item.trim())
        .filter(Boolean)
        .slice(0, 3)
}

const isComingSoon = (room: PublicCatalogRoomApi) =>
    room.AvailabilityStatus === 'SEGERA_KOSONG' && Boolean(room.AvailableFrom)

const getRoomImage = (room: PublicCatalogRoomApi) =>
    room.CoverPhotoId
        ? getPublicRoomPhotoUrl(room.RoomId, room.CoverPhotoId)
        : PLACEHOLDER_IMAGE

function getErrorMessage(error: unknown): string {
    return error instanceof Error && error.message
        ? error.message
        : 'Data katalog kamar gagal dimuat. Periksa koneksi server lalu coba kembali.'
}

function RoomCatalogPage() {
    const [searchParams, setSearchParams] = useSearchParams()

    const [rooms, setRooms] = useState<PublicCatalogRoomApi[]>([])
    const [isLoading, setIsLoading] = useState(true)
    const [loadError, setLoadError] = useState('')
    const [reloadKey, setReloadKey] = useState(0)

    const [branchInput, setBranchInput] = useState(searchParams.get('branch') || 'ALL')
    const [typeInput, setTypeInput] = useState(searchParams.get('type') || 'ALL')
    const [minPriceInput, setMinPriceInput] = useState(searchParams.get('min') || '')
    const [maxPriceInput, setMaxPriceInput] = useState(searchParams.get('max') || '')
    const [sortInput, setSortInput] = useState(searchParams.get('sort') || 'PRICE_ASC')

    const [filterError, setFilterError] = useState('')
    const [chatNotice, setChatNotice] = useState('')
    const [isOpeningChat, setIsOpeningChat] = useState(false)

    useEffect(() => {
        let active = true

        async function loadCatalog() {
            setIsLoading(true)
            setLoadError('')

            try {
                // Backend hanya mengirim kamar yang boleh tampil di katalog publik.
                const data = await getPublicRoomsApi()
                if (active) setRooms(data)
            } catch (error) {
                if (active) setLoadError(getErrorMessage(error))
            } finally {
                if (active) setIsLoading(false)
            }
        }

        void loadCatalog()
        return () => { active = false }
    }, [reloadKey])

    useEffect(() => {
        setBranchInput(searchParams.get('branch') || 'ALL')
        setTypeInput(searchParams.get('type') || 'ALL')
        setMinPriceInput(searchParams.get('min') || '')
        setMaxPriceInput(searchParams.get('max') || '')
        setSortInput(searchParams.get('sort') || 'PRICE_ASC')
    }, [searchParams])

    const branches = useMemo<CatalogBranch[]>(() => {
        const unique = new Map<string, CatalogBranch>()
        rooms.forEach(room => {
            if (!unique.has(room.BranchId)) {
                unique.set(room.BranchId, {
                    BranchId: room.BranchId,
                    Name: room.BranchName,
                    Address: room.BranchAddress,
                    BoardingType: room.BoardingType,
                })
            }
        })
        return Array.from(unique.values()).sort((a, b) => a.Name.localeCompare(b.Name))
    }, [rooms])

    const availableBranchCount = branches.length
    const branchFilter = searchParams.get('branch') || 'ALL'
    const typeFilter = searchParams.get('type') || 'ALL'
    const minPrice = Number(searchParams.get('min') || 0)
    const maxPrice = Number(searchParams.get('max') || 0)
    const sortOrder = searchParams.get('sort') || 'PRICE_ASC'
    const currentPage = Math.max(1, Number(searchParams.get('page') || 1))

    const filteredRooms = useMemo(() => {
        const result = rooms.filter(room => {
            const matchBranch = branchFilter === 'ALL' || room.BranchId === branchFilter
            const matchType = typeFilter === 'ALL' || room.BoardingType === typeFilter
            const price = Number(room.RentPrice) || 0
            const matchMin = minPrice <= 0 || price >= minPrice
            const matchMax = maxPrice <= 0 || price <= maxPrice
            return matchBranch && matchType && matchMin && matchMax
        })

        return result.sort((a, b) => {
            if (sortOrder === 'PRICE_DESC') return Number(b.RentPrice) - Number(a.RentPrice)
            if (sortOrder === 'NAME_ASC') return a.RoomNo.localeCompare(b.RoomNo)
            return Number(a.RentPrice) - Number(b.RentPrice)
        })
    }, [rooms, branchFilter, typeFilter, minPrice, maxPrice, sortOrder])

    const totalPages = Math.max(1, Math.ceil(filteredRooms.length / ITEMS_PER_PAGE))
    const safePage = Math.min(currentPage, totalPages)
    const displayedRooms = filteredRooms.slice(
        (safePage - 1) * ITEMS_PER_PAGE,
        safePage * ITEMS_PER_PAGE,
    )

    const updatePage = (page: number) => {
        const next = new URLSearchParams(searchParams)
        if (page <= 1) next.delete('page')
        else next.set('page', String(page))
        setSearchParams(next, { replace: true })
    }

    const handleApplyFilter = () => {
        setFilterError('')
        const min = minPriceInput ? Number(minPriceInput) : 0
        const max = maxPriceInput ? Number(maxPriceInput) : 0

        if ((minPriceInput && (!Number.isFinite(min) || min <= 0)) ||
            (maxPriceInput && (!Number.isFinite(max) || max <= 0))) {
            setFilterError('Rentang harga harus menggunakan nominal positif.')
            return
        }
        if (min > 0 && max > 0 && min > max) {
            setFilterError('Harga minimum tidak boleh lebih besar dari harga maksimum.')
            return
        }

        const next = new URLSearchParams()
        if (branchInput !== 'ALL') next.set('branch', branchInput)
        if (typeInput !== 'ALL') next.set('type', typeInput)
        if (min > 0) next.set('min', String(min))
        if (max > 0) next.set('max', String(max))
        if (sortInput !== 'PRICE_ASC') next.set('sort', sortInput)
        setSearchParams(next, { replace: true })
    }

    const handleResetFilter = () => {
        setBranchInput('ALL')
        setTypeInput('ALL')
        setMinPriceInput('')
        setMaxPriceInput('')
        setSortInput('PRICE_ASC')
        setFilterError('')
        setSearchParams({}, { replace: true })
    }

    const getRoomBranch = (room: PublicCatalogRoomApi) =>
        branches.find(branch => branch.BranchId === room.BranchId)

    const getDetailPath = (room: PublicCatalogRoomApi) =>
        `/kamar/${encodeURIComponent(room.RoomId)}`

    const handleChatClick = async () => {
        setChatNotice('')
        const targetRoom = filteredRooms[0] || rooms[0]

        if (!targetRoom) {
            setChatNotice('Informasi kontak pengelola belum tersedia karena belum ada kamar publik yang ditampilkan.')
            return
        }

        setIsOpeningChat(true)
        try {
            const result = await getPublicRoomWhatsAppApi(targetRoom.RoomId)
            window.open(result.whatsappUrl, '_blank', 'noopener,noreferrer')
        } catch (error) {
            setChatNotice(getErrorMessage(error))
        } finally {
            setIsOpeningChat(false)
        }
    }

    return (
        <PublicLayout>
            <div className="room-catalog-page">
                <section className="catalog-hero">
                    <div className="catalog-count-label">
                        <span />
                        {isLoading ? 'Memuat Kamar...' : `${rooms.length} Kamar Ditampilkan`}
                        <span className="catalog-count-separator">·</span>
                        {availableBranchCount} Cabang
                    </div>
                    <h1>Temukan Kamar Kost</h1>
                    <p>Pilih “rumah” versi kamu. Hangat, Nyaman, dan Menenangkan.</p>
                </section>

                <section className="catalog-filter-panel">
                    <div className="catalog-filter-field">
                        <label htmlFor="catalog-branch">Filter Cabang</label>
                        <div className="catalog-select-wrapper">
                            <select id="catalog-branch" value={branchInput} onChange={event => setBranchInput(event.target.value)}>
                                <option value="ALL">Semua Cabang</option>
                                {branches.map(branch => (
                                    <option key={branch.BranchId} value={branch.BranchId}>{branch.Name}</option>
                                ))}
                            </select>
                        </div>
                    </div>

                    <div className="catalog-filter-field">
                        <label htmlFor="catalog-type">Jenis Kost</label>
                        <div className="catalog-select-wrapper">
                            <select id="catalog-type" value={typeInput} onChange={event => setTypeInput(event.target.value)}>
                                <option value="ALL">Semua Jenis</option>
                                <option value="PUTRA">Putra</option>
                                <option value="PUTRI">Putri</option>
                                <option value="CAMPUR">Campur</option>
                            </select>
                        </div>
                    </div>

                    <div className="catalog-price-filter">
                        <label htmlFor="catalog-min-price">Rentang Harga per Bulan</label>
                        <div>
                            <input id="catalog-min-price" type="number" min="0" placeholder="Rp 1.000.000" aria-label="Harga minimum per bulan" value={minPriceInput} onChange={event => setMinPriceInput(event.target.value)} />
                            <input id="catalog-max-price" type="number" min="0" placeholder="Rp 3.500.000" aria-label="Harga maksimum per bulan" value={maxPriceInput} onChange={event => setMaxPriceInput(event.target.value)} />
                        </div>
                    </div>

                    <button type="button" className="catalog-apply-btn" onClick={handleApplyFilter}>
                        <Filter size={14} /> Terapkan Filter
                    </button>
                    <button type="button" className="catalog-reset-btn" onClick={handleResetFilter}>
                        <RotateCcw size={13} /> Reset
                    </button>
                </section>

                {filterError && <div className="catalog-filter-error"><AlertCircle size={14} /><span>{filterError}</span></div>}

                <section className="catalog-result-heading">
                    <div>
                        <h2>Pilihan Kamar</h2>
                        <span>{filteredRooms.length} Kamar Ditemukan</span>
                    </div>
                    <div className="catalog-sort-field">
                        <label htmlFor="catalog-sort">Urutkan:</label>
                        <select id="catalog-sort" value={sortInput} onChange={event => {
                            const value = event.target.value
                            setSortInput(value)
                            const next = new URLSearchParams(searchParams)
                            if (value === 'PRICE_ASC') next.delete('sort')
                            else next.set('sort', value)
                            next.delete('page')
                            setSearchParams(next, { replace: true })
                        }}>
                            <option value="PRICE_ASC">Harga Terendah</option>
                            <option value="PRICE_DESC">Harga Tertinggi</option>
                            <option value="NAME_ASC">Nomor Kamar</option>
                        </select>
                    </div>
                </section>

                {isLoading && (
                    <div className="catalog-grid">
                        {Array.from({ length: 6 }).map((_, index) => (
                            <div className="catalog-skeleton-card" key={index}>
                                <div className="catalog-skeleton-image" />
                                <div className="catalog-skeleton-body">
                                    <div className="catalog-skeleton-line wide" />
                                    <div className="catalog-skeleton-line medium" />
                                    <div className="catalog-skeleton-line short" />
                                    <div className="catalog-skeleton-price" />
                                </div>
                            </div>
                        ))}
                    </div>
                )}

                {!isLoading && loadError && (
                    <div className="catalog-state-card error">
                        <AlertCircle size={36} />
                        <h3>Gagal Memuat Katalog</h3>
                        <p>{loadError}</p>
                        <button type="button" onClick={() => setReloadKey(key => key + 1)}>
                            <RefreshCw size={15} /> Coba Lagi
                        </button>
                    </div>
                )}

                {!isLoading && !loadError && filteredRooms.length === 0 && (
                    <div className="catalog-state-card">
                        <BedDouble size={40} />
                        <h3>Belum Ada Kamar Tersedia</h3>
                        <p>Belum ada kamar yang sesuai dengan filter pilihan. Silakan ubah filter atau hubungi pengelola kost.</p>
                        <button type="button" onClick={handleResetFilter}>
                            <RotateCcw size={14} /> Reset Filter
                        </button>
                    </div>
                )}

                {!isLoading && !loadError && displayedRooms.length > 0 && (
                    <div className="catalog-grid">
                        {displayedRooms.map(room => {
                            const branch = getRoomBranch(room)
                            if (!branch) return null

                            const amenities = parseFacilitySummary(room.FacilitySummary)
                            const comingSoon = isComingSoon(room)
                            const floorSubtitle = `${getBoardingLabel(room.BoardingType)} · ${Number(room.Area) || 0} m²`

                            return (
                                <article className="catalog-room-card" key={room.RoomId}>
                                    <div className="catalog-room-image">
                                        <img
                                            src={getRoomImage(room)}
                                            alt={`Foto Kamar ${room.RoomNo}`}
                                            loading="lazy"
                                            onError={event => {
                                                if (!event.currentTarget.src.endsWith('room-placeholder.svg')) {
                                                    event.currentTarget.src = PLACEHOLDER_IMAGE
                                                }
                                            }}
                                        />
                                        <span className="catalog-branch-badge">Cabang {branch.Name}</span>
                                        {comingSoon ? (
                                            <span className="catalog-availability-badge soon"><Clock3 size={12} /> SEGERA KOSONG</span>
                                        ) : (
                                            <span className="catalog-availability-badge available"><span /> TERSEDIA</span>
                                        )}
                                    </div>

                                    <div className="catalog-room-body">
                                        <div className="catalog-room-title">
                                            <h3>Kamar {room.RoomNo} · {room.RoomType}</h3>
                                            <p>{floorSubtitle}</p>
                                        </div>
                                        {comingSoon && room.AvailableFrom && (
                                            <div className="catalog-available-date"><CalendarDays size={13} /> Tersedia mulai {formatDate(room.AvailableFrom)}</div>
                                        )}
                                        <div className="catalog-amenity-list">
                                            {amenities.length > 0
                                                ? amenities.map((amenity, index) => <span key={`${amenity}-${index}`}>{amenity}</span>)
                                                : <span>Fasilitas belum dicatat</span>}
                                        </div>
                                        <div className="catalog-room-price">
                                            <div>
                                                <span>Harga Sewa</span>
                                                <strong>{formatCurrency(Number(room.RentPrice))}<small>/ bln</small></strong>
                                            </div>
                                            <Link to={getDetailPath(room)} className="catalog-detail-btn">
                                                Lihat Detail <ArrowRight size={13} />
                                            </Link>
                                        </div>
                                    </div>
                                </article>
                            )
                        })}
                    </div>
                )}

                {!isLoading && !loadError && filteredRooms.length > ITEMS_PER_PAGE && (
                    <div className="catalog-pagination">
                        <span>Halaman {safePage} dari {totalPages}</span>
                        <div>
                            <button type="button" disabled={safePage === 1} onClick={() => updatePage(safePage - 1)} aria-label="Halaman sebelumnya"><ChevronLeft size={17} /></button>
                            {Array.from({ length: totalPages }, (_, index) => index + 1).map(page => (
                                <button type="button" key={page} className={safePage === page ? 'active' : ''} onClick={() => updatePage(page)}>{page}</button>
                            ))}
                            <button type="button" disabled={safePage === totalPages} onClick={() => updatePage(safePage + 1)} aria-label="Halaman berikutnya"><ChevronRight size={17} /></button>
                        </div>
                    </div>
                )}

                <section className="catalog-help-banner" id="kontak-pengelola">
                    <div className="catalog-help-icon"><Home size={21} /></div>
                    <div className="catalog-help-copy">
                        <h3>Butuh Bantuan Menemukan Kamar?</h3>
                        <p>Konsultasikan preferensi kamar, fasilitas tambahan, atau jadwal survei langsung dengan pengelola kost.</p>
                    </div>
                    <button type="button" className="catalog-chat-btn" onClick={() => void handleChatClick()} disabled={isOpeningChat}>
                        <MessageCircle size={15} /> {isOpeningChat ? 'Membuka WhatsApp...' : 'Chat Pengelola'}
                    </button>
                </section>

                {chatNotice && <div className="catalog-chat-notice"><AlertCircle size={14} /><span>{chatNotice}</span></div>}
            </div>
        </PublicLayout>
    )
}

export default RoomCatalogPage
