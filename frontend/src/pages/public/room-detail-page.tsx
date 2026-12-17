import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import {
    ArrowLeft,
    ArrowRight,
    BedDouble,
    Bath,
    CalendarDays,
    Clock3,
    CheckCircle2,
    ChevronLeft,
    ChevronRight,
    Fan,
    House,
    Info,
    LockKeyhole,
    MapPin,
    MessageCircle,
    Package,
    Sofa,
    Sparkles,
    Wifi,
    X,
    Shirt,
    Armchair,
    Wind,
} from 'lucide-react'

import PublicLayout from '../../layouts/public-layout'
import {
    getPublicRoomByIdApi,
    getPublicRoomPhotoUrl,
    getPublicRoomWhatsAppApi,
    type PublicBoardingType,
    type PublicRoomDetailApi,
    type PublicRoomFacilityApi,
    type PublicRoomPhotoApi,
} from '../../services/public-catalog'

const PLACEHOLDER_IMAGE = '/rooms/room-placeholder.svg'
const MAX_GALLERY_PHOTOS = 5

type GalleryPhoto = {
    id: string
    url: string
    caption: string
    sortOrder: number
    isCover: boolean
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
        timeZone: 'Asia/Jakarta',
        day: '2-digit',
        month: 'long',
        year: 'numeric',
    })
}

const getBoardingLabel = (type: PublicBoardingType) => {
    switch (type) {
        case 'PUTRA':
            return 'Kost Khusus Putra'
        case 'PUTRI':
            return 'Kost Khusus Putri'
        case 'CAMPUR':
            return 'Kost Campur'
        default:
            return type
    }
}

const getFacilityCondition = (condition?: string | null) => {
    switch (String(condition || '').toUpperCase()) {
        case 'BAIK':
            return 'Kondisi baik'
        case 'RUSAK':
            return 'Rusak'
        case 'PERLU_PERBAIKAN':
            return 'Perlu perbaikan'
        default:
            return 'Kondisi belum dicatat'
    }
}

const getFacilityIcon = (name: string) => {
    const value = name.toLowerCase()

    if (value.includes('tidur') || value.includes('bed') || value.includes('kasur')) {
        return BedDouble
    }
    if (value.includes('lemari') || value.includes('pakaian')) {
        return Shirt
    }
    if (value.includes('meja') || value.includes('kursi')) {
        return Armchair
    }
    if (value.includes('ac') || value.includes('pendingin')) {
        return Wind
    }
    if (value.includes('mandi') || value.includes('bathroom')) {
        return Bath
    }
    if (value.includes('sofa') || value.includes('ruang')) {
        return Sofa
    }
    if (value.includes('wifi') || value.includes('internet')) {
        return Wifi
    }
    if (value.includes('kipas')) {
        return Fan
    }
    return Package
}

function mapGalleryPhotos(room: PublicRoomDetailApi): GalleryPhoto[] {
    const photos: PublicRoomPhotoApi[] = Array.isArray(room.photos)
        ? room.photos
        : []

    const sortedPhotos = photos
        .filter(photo => Boolean(photo.PhotoId))
        .slice()
        .sort((a, b) => {
            if (Boolean(a.IsCover) !== Boolean(b.IsCover)) {
                return a.IsCover ? -1 : 1
            }
            return Number(a.SortOrder) - Number(b.SortOrder)
        })
        .slice(0, MAX_GALLERY_PHOTOS)

    if (sortedPhotos.length > 0) {
        return sortedPhotos.map(photo => ({
            id: photo.PhotoId,
            url: getPublicRoomPhotoUrl(room.RoomId, photo.PhotoId),
            caption: photo.Caption?.trim() || `Foto Kamar ${room.RoomNo}`,
            sortOrder: Number(photo.SortOrder) || 0,
            isCover: Boolean(photo.IsCover),
        }))
    }

    // Gunakan foto sampul yang dikirim backend bila galeri belum berisi item.
    if (room.CoverPhotoId) {
        return [{
            id: room.CoverPhotoId,
            url: getPublicRoomPhotoUrl(room.RoomId, room.CoverPhotoId),
            caption: `Foto Kamar ${room.RoomNo}`,
            sortOrder: 0,
            isCover: true,
        }]
    }

    return [{
        id: `placeholder-${room.RoomId}`,
        url: PLACEHOLDER_IMAGE,
        caption: `Foto Kamar ${room.RoomNo} belum tersedia`,
        sortOrder: 0,
        isCover: true,
    }]
}

function getErrorMessage(error: unknown) {
    return error instanceof Error && error.message
        ? error.message
        : 'Detail kamar gagal dimuat. Periksa koneksi server lalu coba kembali.'
}

function RoomDetailPage() {
    const { id } = useParams<{ id: string }>()

    const [room, setRoom] = useState<PublicRoomDetailApi | null>(null)
    const [galleryPhotos, setGalleryPhotos] = useState<GalleryPhoto[]>([])
    const [activePhotoIndex, setActivePhotoIndex] = useState(0)
    const [whatsappUrl, setWhatsappUrl] = useState('')
    const [chatNotice, setChatNotice] = useState('')
    const [isLoading, setIsLoading] = useState(true)
    const [loadError, setLoadError] = useState('')
    const [reloadKey, setReloadKey] = useState(0)

    useEffect(() => {
        let active = true

        async function loadRoom() {
            if (!id) {
                setRoom(null)
                setGalleryPhotos([])
                setLoadError('Identitas kamar tidak tersedia pada alamat halaman.')
                setIsLoading(false)
                return
            }

            setIsLoading(true)
            setLoadError('')
            setWhatsappUrl('')
            setChatNotice('')
            setRoom(null)
            setGalleryPhotos([])
            setActivePhotoIndex(0)

            try {
                // Parameter route dari katalog publik berisi RoomId UUID.
                const data = await getPublicRoomByIdApi(id)
                if (!active) return

                setRoom(data)
                setGalleryPhotos(mapGalleryPhotos(data))
            } catch (error) {
                if (!active) return
                setLoadError(getErrorMessage(error))
            } finally {
                if (active) setIsLoading(false)
            }
        }

        void loadRoom()
        return () => { active = false }
    }, [id, reloadKey])

    useEffect(() => {
        let active = true

        async function loadWhatsAppLink() {
            if (!room?.OwnerWhatsApp?.trim()) {
                setWhatsappUrl('')
                return
            }

            try {
                const result = await getPublicRoomWhatsAppApi(room.RoomId)
                if (active) setWhatsappUrl(result.whatsappUrl || '')
            } catch {
                if (active) {
                    setWhatsappUrl('')
                    setChatNotice('Tautan WhatsApp belum dapat dimuat. Silakan coba kembali atau gunakan kontak resmi pengelola.')
                }
            }
        }

        void loadWhatsAppLink()
        return () => { active = false }
    }, [room?.RoomId, room?.OwnerWhatsApp])

    const roomFacilities = useMemo<PublicRoomFacilityApi[]>(() => {
        if (!room || !Array.isArray(room.facilities)) return []
        return room.facilities.slice().sort((a, b) =>
            a.FacilityType.localeCompare(b.FacilityType),
        )
    }, [room])

    const safePhotoIndex = galleryPhotos.length > 0
        ? activePhotoIndex % galleryPhotos.length
        : 0
    const activePhoto = galleryPhotos[safePhotoIndex]

    const comingSoon = room?.AvailabilityStatus === 'SEGERA_KOSONG'
    const areaLabel = room && Number(room.Area) > 0
        ? `${Number(room.Area)} m²`
        : 'Belum tersedia'

    const handleNextPhoto = () => {
        if (galleryPhotos.length <= 1) return
        setActivePhotoIndex(current => (current + 1) % galleryPhotos.length)
    }

    const handlePreviousPhoto = () => {
        if (galleryPhotos.length <= 1) return
        setActivePhotoIndex(current =>
            (current - 1 + galleryPhotos.length) % galleryPhotos.length,
        )
    }

    const handleContactOwner = () => {
        if (!room?.OwnerWhatsApp?.trim()) {
            setChatNotice('Nomor WhatsApp pengelola untuk cabang ini belum dikonfigurasi. Silakan gunakan kontak resmi Aprilia Kost.')
            return
        }
        if (!whatsappUrl) {
            setChatNotice('Tautan WhatsApp belum tersedia. Silakan coba kembali beberapa saat lagi.')
        }
    }

    if (isLoading) {
        return (
            <PublicLayout>
                <div className="public-room-not-found">
                    <Clock3 size={34} />
                    <h1>Memuat Detail Kamar...</h1>
                    <p>Informasi kamar sedang diambil dari katalog publik Aprilia Kost.</p>
                </div>
            </PublicLayout>
        )
    }

    if (loadError || !room) {
        return (
            <PublicLayout>
                <div className="public-room-not-found">
                    <div className="public-room-not-found-icon">
                        <BedDouble size={37} />
                    </div>
                    <h1>Kamar Tidak Tersedia</h1>
                    <p>
                        {loadError || 'Kamar yang Anda cari tidak ditemukan atau sudah tidak tersedia untuk ditampilkan pada katalog publik.'}
                    </p>
                    <div className="public-room-error-actions">
                        <button type="button" onClick={() => setReloadKey(key => key + 1)}>
                            Muat Ulang
                        </button>
                        <Link to="/kamar" className="public-room-back-button">
                            <ArrowLeft size={15} />
                            Kembali ke Katalog Kamar
                        </Link>
                    </div>
                </div>
            </PublicLayout>
        )
    }

    const boardingLabel = getBoardingLabel(room.BoardingType)

    return (
        <PublicLayout>
            <div className="room-detail-page">
                <div className="room-detail-breadcrumb">
                    <Link to="/kamar">
                        <ArrowLeft size={13} />
                        Katalog Kamar
                    </Link>
                    <span>/</span>
                    <strong>Detail Kamar {room.RoomNo}</strong>
                </div>

                <div className="room-detail-layout">
                    <div className="room-detail-left">
                        <section className="room-detail-gallery-card">
                            <div className="room-detail-main-photo">
                                {activePhoto && (
                                    <img
                                        src={activePhoto.url}
                                        alt={activePhoto.caption || `Foto Kamar ${room.RoomNo}`}
                                        onError={event => {
                                            if (event.currentTarget.src !== window.location.origin + PLACEHOLDER_IMAGE) {
                                                event.currentTarget.src = PLACEHOLDER_IMAGE
                                            }
                                        }}
                                    />
                                )}

                                <div className="room-detail-photo-top">
                                    <span className="room-detail-availability available">
                                        <span />
                                        {comingSoon ? 'SEGERA KOSONG' : 'TERSEDIA'}
                                    </span>
                                    <span className="room-detail-photo-count">
                                        Foto {safePhotoIndex + 1} dari {galleryPhotos.length}
                                    </span>
                                </div>

                                {galleryPhotos.length > 1 && (
                                    <>
                                        <button type="button" className="room-detail-gallery-arrow previous" onClick={handlePreviousPhoto} aria-label="Foto sebelumnya">
                                            <ChevronLeft size={20} />
                                        </button>
                                        <button type="button" className="room-detail-gallery-arrow next" onClick={handleNextPhoto} aria-label="Foto berikutnya">
                                            <ChevronRight size={20} />
                                        </button>
                                    </>
                                )}

                                <div className="room-detail-photo-caption">
                                    {activePhoto?.caption || `Kamar ${room.RoomNo} · ${room.RoomType}`}
                                </div>
                            </div>

                            {galleryPhotos.length > 1 && (
                                <div className="room-detail-thumbnails">
                                    {galleryPhotos.map((photo, index) => (
                                        <button
                                            type="button"
                                            key={photo.id}
                                            className={safePhotoIndex === index ? 'active' : ''}
                                            onClick={() => setActivePhotoIndex(index)}
                                            aria-label={`Lihat foto ${index + 1}`}
                                        >
                                            <img
                                                src={photo.url}
                                                alt={photo.caption || `Foto ${index + 1}`}
                                                onError={event => { event.currentTarget.src = PLACEHOLDER_IMAGE }}
                                            />
                                        </button>
                                    ))}
                                </div>
                            )}
                        </section>

                        <section className="room-detail-identity-card">
                            <h1>Kamar {room.RoomNo} · {room.RoomType}</h1>
                            <p className="room-detail-description">
                                Informasi kamar ini ditampilkan berdasarkan data katalog publik Aprilia Kost.
                            </p>

                            <div className="room-detail-tags">
                                <span className="room-detail-tag purple"><House size={12} />{boardingLabel}</span>
                                <span className="room-detail-tag neutral"><BedDouble size={12} />Luas Kamar: {areaLabel}</span>
                                <span className="room-detail-tag green">
                                    <CheckCircle2 size={12} />
                                    {comingSoon && room.AvailableFrom
                                        ? `Tersedia ${formatDate(room.AvailableFrom)}`
                                        : 'Status: Tersedia Siap Huni'}
                                </span>
                            </div>

                            <div className="room-detail-branch-card">
                                <div className="room-detail-branch-icon"><MapPin size={20} /></div>
                                <div className="room-detail-branch-content">
                                    <div className="room-detail-branch-title">
                                        <strong>{room.BranchName}</strong>
                                        <span>Cabang Aprilia Kost</span>
                                    </div>
                                    <p>{room.BranchAddress || 'Alamat cabang belum tersedia.'}</p>
                                </div>
                            </div>
                        </section>

                        <section className="room-detail-section-card">
                            <div className="room-detail-section-heading">
                                <h2>Fasilitas Kamar</h2>
                                <p>Fasilitas yang tercatat untuk kamar ini.</p>
                            </div>

                            {roomFacilities.length > 0 ? (
                                <div className="room-detail-facility-grid">
                                    {roomFacilities.map(facility => {
                                        const Icon = getFacilityIcon(facility.FacilityType)
                                        return (
                                            <article className="room-detail-facility-item" key={facility.FacilityId}>
                                                <div className="room-detail-facility-icon"><Icon size={17} /></div>
                                                <div>
                                                    <strong>{facility.FacilityType}</strong>
                                                    <span>
                                                        {Number(facility.Quantity) > 0 ? `${facility.Quantity} unit · ` : ''}
                                                        {getFacilityCondition(facility.Condition)}
                                                    </span>
                                                </div>
                                            </article>
                                        )
                                    })}
                                </div>
                            ) : (
                                <div className="room-detail-empty-facilities">
                                    <Info size={17} />
                                    <span>Informasi fasilitas kamar belum tersedia pada katalog.</span>
                                </div>
                            )}
                        </section>
                    </div>

                    <aside className="room-detail-right">
                        <section className="room-detail-price-card">
                            <span className="room-detail-price-label">Harga Sewa Kamar</span>
                            <div className="room-detail-price">
                                <strong>{formatCurrency(Number(room.RentPrice))}</strong>
                                <span>/ bulan</span>
                            </div>
                            <p className="room-detail-price-note">
                                <CheckCircle2 size={13} />
                                Harga mengikuti informasi katalog. Ketentuan sewa dapat dikonfirmasi kepada pengelola.
                            </p>

                            <div className="room-detail-price-divider" />
                            <div className="room-detail-meta-row"><span>Tipe Unit</span><strong>{room.RoomType}</strong></div>
                            <div className="room-detail-meta-row"><span>Kategori Penghuni</span><strong className="highlight">{boardingLabel}</strong></div>
                            <div className="room-detail-meta-row">
                                <span>Status Ketersediaan</span>
                                <strong className="status-text">
                                    {comingSoon && room.AvailableFrom
                                        ? `Segera Kosong · ${formatDate(room.AvailableFrom)}`
                                        : 'Tersedia Siap Huni'}
                                </strong>
                            </div>
                            <div className="room-detail-meta-row">
                                <span>Periode Pembayaran</span>
                                <strong>Harian (1-6 hari), mingguan (1-3 minggu), bulanan (1, 3, 6 bulan)</strong>
                            </div>

                            {whatsappUrl ? (
                                <a href={whatsappUrl} target="_blank" rel="noreferrer" className="room-detail-whatsapp-button">
                                    <MessageCircle size={17} />Hubungi Pemilik via WhatsApp
                                </a>
                            ) : (
                                <button type="button" className="room-detail-whatsapp-button" onClick={handleContactOwner}>
                                    <MessageCircle size={17} />Hubungi Pemilik via WhatsApp
                                </button>
                            )}

                            <p className="room-detail-contact-hint">
                                Konfirmasikan ketersediaan kamar dan jadwal survei langsung dengan pengelola.
                            </p>

                            {chatNotice && (
                                <div className="room-detail-chat-notice">
                                    <Info size={14} />
                                    <span>{chatNotice}</span>
                                    <button type="button" onClick={() => setChatNotice('')} aria-label="Tutup pesan"><X size={13} /></button>
                                </div>
                            )}

                            <div className="room-detail-survey-card">
                                <h3><CalendarDays size={16} />Jadwalkan Survei Kamar Langsung</h3>
                                <p>Jadwal survei dapat dikonfirmasi terlebih dahulu kepada pengelola melalui WhatsApp.</p>
                                <span><CheckCircle2 size={12} />Tanpa biaya perantara / biaya agen</span>
                            </div>

                            <div className="room-detail-assurance-list">
                                <div><CheckCircle2 size={14} /><span>Foto dan fasilitas mengikuti informasi katalog publik</span></div>
                                <div><Sparkles size={14} /><span>Informasi kondisi fasilitas ditampilkan sesuai data</span></div>
                                <div><LockKeyhole size={14} /><span>Detail akses dan keamanan dapat dikonfirmasi saat survei</span></div>
                            </div>
                        </section>

                        <section className="room-detail-special-card">
                            <div className="room-detail-special-icon"><MessageCircle size={19} /></div>
                            <div>
                                <h3>Punya Kebutuhan Khusus?</h3>
                                <p>Konsultasikan kebutuhan fasilitas atau jadwal survei langsung dengan pengelola.</p>
                                {whatsappUrl && (
                                    <a href={whatsappUrl} target="_blank" rel="noreferrer">
                                        Konsultasi dengan Pengelola <ArrowRight size={13} />
                                    </a>
                                )}
                            </div>
                        </section>
                    </aside>
                </div>
            </div>
        </PublicLayout>
    )
}

export default RoomDetailPage
