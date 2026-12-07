import PageBreadcrumb from '../../components/common/page-breadcrumb'
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
    AlertTriangle,
    BellRing,
    CheckCircle2,
    ChevronLeft,
    ChevronRight,
    ClipboardList,
    Download,
    Eye,
    FileImage,
    MessageCircle,
    RefreshCw,
    Save,
    Search,
    Users,
    Wrench,
    X,
} from 'lucide-react'

import OwnerLayout from '../../layouts/owner-layout'
import { getBranchesApi, type BranchApi } from '../../services/branches'
import {
    getComplaintsApi,
    getComplaintByIdApi,
    getComplaintWhatsAppApi,
    getComplaintPhotoBlobApi,
    updateComplaintApi,
    type ComplaintApi,
    type ComplaintStatusApi,
} from '../../services/complaints'
import { getRoomServicesApi, type RoomServiceApi } from '../../services/facilities'

const ACTIVE_BRANCH_KEY = 'aprilia_kost_active_branch'
const ALL_BRANCHES = 'ALL'
const ITEMS_PER_PAGE = 8

type EditableStatus = 'DIPROSES' | 'SELESAI' | 'DITOLAK'
type StatusFilter = 'ALL' | 'BARU' | 'DIPROSES' | 'SELESAI' | 'DITOLAK'

const STATUS_OPTIONS: { value: StatusFilter; label: string }[] = [
    { value: 'ALL', label: 'Semua Status' },
    { value: 'BARU', label: 'Baru' },
    { value: 'DIPROSES', label: 'Dalam Penanganan' },
    { value: 'SELESAI', label: 'Selesai' },
    { value: 'DITOLAK', label: 'Ditolak' },
]

const currency = (value: number) =>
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
        month: 'short',
        year: 'numeric',
    })
}

const formatTime = (value?: string | null) => {
    if (!value) return '-'
    const date = new Date(value)
    if (Number.isNaN(date.getTime())) return '-'
    return `${date.toLocaleTimeString('id-ID', {
        timeZone: 'Asia/Jakarta',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
    })} WIB`
}

const formatDateTime = (value?: string | null) =>
    value ? `${formatDate(value)} · ${formatTime(value)}` : '-'

const statusLabel = (status: ComplaintStatusApi) => {
    switch (status) {
        case 'BARU': return 'Baru'
        case 'DIPROSES': return 'Dalam Penanganan'
        case 'SELESAI': return 'Selesai'
        case 'DITOLAK': return 'Ditolak'
        default: return status || '-'
    }
}

const statusClass = (status: ComplaintStatusApi) => {
    switch (status) {
        case 'BARU': return 'owner-complaint-status-new'
        case 'DIPROSES': return 'owner-complaint-status-progress'
        case 'SELESAI': return 'owner-complaint-status-done'
        case 'DITOLAK': return 'owner-complaint-status-rejected'
        default: return ''
    }
}

const isFinalStatus = (status: ComplaintStatusApi) =>
    status === 'SELESAI' || status === 'DITOLAK'

const getErrorMessage = (error: unknown, fallback: string) =>
    error instanceof Error && error.message ? error.message : fallback

const escapeCsv = (value: unknown) =>
    `"${String(value ?? '').replace(/"/g, '""')}"`

function ComplaintsPage() {
    const [branches, setBranches] = useState<BranchApi[]>([])
    const [branchesLoaded, setBranchesLoaded] = useState(false)
    const [activeBranch, setActiveBranch] = useState(
        () => localStorage.getItem(ACTIVE_BRANCH_KEY) || ALL_BRANCHES,
    )
    const [branchFilter, setBranchFilter] = useState(
        () => localStorage.getItem(ACTIVE_BRANCH_KEY) || ALL_BRANCHES,
    )
    const [complaints, setComplaints] = useState<ComplaintApi[]>([])
    const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL')
    const [search, setSearch] = useState('')
    const [currentPage, setCurrentPage] = useState(1)
    const [reloadKey, setReloadKey] = useState(0)

    const [loading, setLoading] = useState(true)
    const [loadError, setLoadError] = useState('')
    const [feedback, setFeedback] = useState('')

    const [selectedComplaintId, setSelectedComplaintId] = useState<string | null>(null)
    const [detail, setDetail] = useState<ComplaintApi | null>(null)
    const [detailLoading, setDetailLoading] = useState(false)
    const [detailError, setDetailError] = useState('')
    const [roomServices, setRoomServices] = useState<RoomServiceApi[]>([])
    const [editStatus, setEditStatus] = useState<EditableStatus | ''>('')
    const [editNote, setEditNote] = useState('')
    const [editServiceId, setEditServiceId] = useState('')
    const [saving, setSaving] = useState(false)
    const [whatsappUrl, setWhatsappUrl] = useState('')
    const [whatsappLoading, setWhatsappLoading] = useState(false)
    const [whatsappError, setWhatsappError] = useState('')
    const [complaintPhotoUrl, setComplaintPhotoUrl] = useState('')
    const [complaintPhotoMimeType, setComplaintPhotoMimeType] = useState('')
    const [photoLoading, setPhotoLoading] = useState(false)
    const [photoError, setPhotoError] = useState('')
    const [photoDownloading, setPhotoDownloading] = useState(false)
    const [photoDownloadError, setPhotoDownloadError] = useState('')

    useEffect(() => {
        let cancelled = false
        getBranchesApi()
            .then((data) => {
                if (!cancelled) setBranches(data)
            })
            .catch((error: unknown) => {
                if (!cancelled) {
                    setLoadError(getErrorMessage(error, 'Daftar cabang gagal dimuat dari server.'))
                }
            })
            .finally(() => {
                if (!cancelled) setBranchesLoaded(true)
            })

        return () => { cancelled = true }
    }, [])

    useEffect(() => {
        const handleBranchChange = (event: Event) => {
            const customEvent = event as CustomEvent<{ branchCode?: string }>
            const nextBranch =
                customEvent.detail?.branchCode ||
                localStorage.getItem(ACTIVE_BRANCH_KEY) ||
                ALL_BRANCHES
            setActiveBranch(nextBranch)
            setBranchFilter(nextBranch)
            setCurrentPage(1)
            setSelectedComplaintId(null)
        }

        const handleStorageChange = (event: StorageEvent) => {
            if (event.key === ACTIVE_BRANCH_KEY || event.key === null) {
                const nextBranch = localStorage.getItem(ACTIVE_BRANCH_KEY) || ALL_BRANCHES
                setActiveBranch(nextBranch)
                setBranchFilter(nextBranch)
                setCurrentPage(1)
                setSelectedComplaintId(null)
            }
        }

        window.addEventListener('aprilia-kost-branch-change', handleBranchChange)
        window.addEventListener('storage', handleStorageChange)
        return () => {
            window.removeEventListener('aprilia-kost-branch-change', handleBranchChange)
            window.removeEventListener('storage', handleStorageChange)
        }
    }, [])

    useEffect(() => {
        if (!branchesLoaded) return
        let cancelled = false

        const loadComplaints = async () => {
            setLoading(true)
            setLoadError('')
            try {
                let branchId: string | undefined
                const selectedBranchCode = activeBranch !== ALL_BRANCHES
                    ? activeBranch
                    : branchFilter

                if (selectedBranchCode !== ALL_BRANCHES) {
                    const branch = branches.find(item => item.BranchCode === selectedBranchCode)
                    if (!branch) {
                        throw new Error('Cabang yang dipilih tidak ditemukan pada data server. Pilih ulang cabang dari menu cabang.')
                    }
                    branchId = branch.BranchId
                }

                const data = await getComplaintsApi({ branchId })
                if (!cancelled) setComplaints(data)
            } catch (error) {
                if (!cancelled) {
                    setLoadError(getErrorMessage(error, 'Data keluhan gagal dimuat dari server.'))
                    setComplaints([])
                }
            } finally {
                if (!cancelled) setLoading(false)
            }
        }

        void loadComplaints()
        return () => { cancelled = true }
    }, [branchesLoaded, branches, activeBranch, branchFilter, reloadKey])

    useEffect(() => {
        setCurrentPage(1)
    }, [statusFilter, search, branchFilter])

    useEffect(() => {
        if (!selectedComplaintId) {
            setDetail(null)
            setRoomServices([])
            setDetailError('')
            setWhatsappUrl('')
            setWhatsappError('')
            return
        }

        let cancelled = false
        const loadDetail = async () => {
            setDetailLoading(true)
            setDetailError('')
            setWhatsappUrl('')
            setWhatsappError('')
            try {
                const result = await getComplaintByIdApi(selectedComplaintId)
                if (cancelled) return
                setDetail(result)
                setEditStatus(result.Status === 'BARU' ? '' : result.Status as EditableStatus)
                setEditNote(result.OwnerNote || '')
                setEditServiceId(result.ServiceId || '')
                const services = await getRoomServicesApi(result.RoomId)
                if (!cancelled) setRoomServices(services)
            } catch (error) {
                if (!cancelled) {
                    setDetailError(getErrorMessage(error, 'Detail keluhan gagal dimuat.'))
                }
            } finally {
                if (!cancelled) setDetailLoading(false)
            }
        }

        void loadDetail()
        return () => { cancelled = true }
    }, [selectedComplaintId])

    useEffect(() => {
        if (!detail?.PhotoPath) {
            setComplaintPhotoUrl('')
            setComplaintPhotoMimeType('')
            setPhotoLoading(false)
            setPhotoError('')
            setPhotoDownloadError('')
            return
        }

        let cancelled = false
        let objectUrl = ''

        setComplaintPhotoUrl('')
        setComplaintPhotoMimeType('')
        setPhotoLoading(true)
        setPhotoError('')
        setPhotoDownloadError('')

        const loadPhoto = async () => {
            try {
                const blob = await getComplaintPhotoBlobApi(
                    detail.ComplaintId,
                    'preview',
                )

                if (cancelled) return

                objectUrl = URL.createObjectURL(blob)

                setComplaintPhotoUrl(objectUrl)
                setComplaintPhotoMimeType(blob.type)
            } catch (error) {
                if (!cancelled) {
                    setPhotoError(
                        getErrorMessage(
                            error,
                            'Dokumentasi foto keluhan gagal dimuat.',
                        ),
                    )
                }
            } finally {
                if (!cancelled) {
                    setPhotoLoading(false)
                }
            }
        }

        void loadPhoto()

        return () => {
            cancelled = true

            if (objectUrl) {
                URL.revokeObjectURL(objectUrl)
            }
        }
    }, [detail?.ComplaintId, detail?.PhotoPath])

    const handleDownloadComplaintPhoto = async () => {
        if (!detail?.PhotoPath) return

        setPhotoDownloading(true)
        setPhotoDownloadError('')

        try {
            const blob = await getComplaintPhotoBlobApi(
                detail.ComplaintId,
                'download',
            )

            const extensions: Record<string, string> = {
                'image/jpeg': 'jpg',
                'image/png': 'png',
                'application/pdf': 'pdf',
            }

            const extension = extensions[blob.type] || 'bin'
            const downloadUrl = URL.createObjectURL(blob)

            const link = document.createElement('a')
            link.href = downloadUrl
            link.download = `dokumentasi-keluhan-${detail.ComplaintId}.${extension}`

            document.body.appendChild(link)
            link.click()
            link.remove()

            window.setTimeout(() => {
                URL.revokeObjectURL(downloadUrl)
            }, 1000)
        } catch (error) {
            setPhotoDownloadError(
                getErrorMessage(
                    error,
                    'Dokumentasi foto gagal diunduh.',
                ),
            )
        } finally {
            setPhotoDownloading(false)
        }
    }

    const visibleBranches = useMemo(() => {
        if (activeBranch !== ALL_BRANCHES) {
            return branches.filter(item => item.BranchCode === activeBranch)
        }
        return branches
    }, [branches, activeBranch])

    const filteredComplaints = useMemo(() => {
        const keyword = search.trim().toLocaleLowerCase('id-ID')
        return complaints.filter(item => {
            const matchStatus = statusFilter === 'ALL' || item.Status === statusFilter
            const searchable = [
                item.RoomNo,
                item.BranchName,
                item.ResidentName,
                item.FacilityType || 'Lainnya',
                item.Description,
            ].join(' ').toLocaleLowerCase('id-ID')
            return matchStatus && (!keyword || searchable.includes(keyword))
        }).sort((a, b) => b.CreatedAt.localeCompare(a.CreatedAt))
    }, [complaints, statusFilter, search])

    const totalPages = Math.max(1, Math.ceil(filteredComplaints.length / ITEMS_PER_PAGE))
    const safePage = Math.min(currentPage, totalPages)
    const displayedComplaints = filteredComplaints.slice(
        (safePage - 1) * ITEMS_PER_PAGE,
        safePage * ITEMS_PER_PAGE,
    )

    const totalCount = complaints.length
    const newCount = complaints.filter(item => item.Status === 'BARU').length
    const processingCount = complaints.filter(item => item.Status === 'DIPROSES').length
    const completedCount = complaints.filter(item => item.Status === 'SELESAI').length

    const selectedIsFinal = detail ? isFinalStatus(detail.Status) : false
    const allowedStatuses: EditableStatus[] = detail?.Status === 'BARU'
        ? ['DIPROSES', 'DITOLAK']
        : detail?.Status === 'DIPROSES'
            ? ['DIPROSES', 'SELESAI', 'DITOLAK']
            : []

    const handleOpenDetail = (item: ComplaintApi) => {
        setSelectedComplaintId(item.ComplaintId)
        setDetail(item)
        setEditStatus(item.Status === 'BARU' ? '' : item.Status as EditableStatus)
        setEditNote(item.OwnerNote || '')
        setEditServiceId(item.ServiceId || '')
        setDetailError('')
        setWhatsappUrl('')
    }

    const handleCloseDetail = () => {
        if (saving) return
        setSelectedComplaintId(null)
    }

    const handleSave = async () => {
        if (!detail || saving || selectedIsFinal) return
        if (!editStatus) {
            setDetailError('Pilih status penanganan sebelum menyimpan perubahan.')
            return
        }
        if (editStatus === 'DITOLAK' && !editNote.trim()) {
            setDetailError('Alasan penolakan wajib diisi sebelum menyimpan status Ditolak.')
            return
        }
        if (editNote.length > 500) {
            setDetailError('Catatan pengelola maksimal 500 karakter.')
            return
        }
        if (editServiceId && !roomServices.some(item => item.ServiceId === editServiceId)) {
            setDetailError('Catatan servis yang dipilih bukan milik kamar keluhan ini.')
            return
        }

        setSaving(true)
        setDetailError('')
        try {
            const result = await updateComplaintApi(detail.ComplaintId, {
                status: editStatus,
                note: editNote.trim() || null,
                serviceId: editServiceId || null,
            })
            setFeedback(result.message || `Status keluhan berhasil diperbarui menjadi ${statusLabel(editStatus)}.`)
            setSelectedComplaintId(null)
            setReloadKey(value => value + 1)
        } catch (error) {
            setDetailError(getErrorMessage(error, 'Perubahan keluhan gagal disimpan.'))
        } finally {
            setSaving(false)
        }
    }

    const handleGetWhatsapp = async () => {
        if (!detail || whatsappLoading) return
        setWhatsappLoading(true)
        setWhatsappError('')
        try {
            const result = await getComplaintWhatsAppApi(detail.ComplaintId)
            setWhatsappUrl(result.whatsappUrl)
        } catch (error) {
            setWhatsappError(getErrorMessage(error, 'Tautan WhatsApp gagal dibuat.'))
        } finally {
            setWhatsappLoading(false)
        }
    }

    const handleExport = () => {
        const headers = [
            'ID Keluhan', 'Tanggal Masuk', 'Cabang', 'Nomor Kamar',
            'Nama Penghuni', 'WhatsApp', 'Fasilitas', 'Deskripsi',
            'Status', 'Catatan Pengelola', 'Tanggal Pembaruan',
        ]
        const rows = filteredComplaints.map(item => [
            item.ComplaintId,
            item.CreatedAt,
            item.BranchName,
            item.RoomNo,
            item.ResidentName,
            item.ResidentWhatsApp || '-',
            item.FacilityType || 'Lainnya',
            item.Description,
            statusLabel(item.Status),
            item.OwnerNote || '',
            item.UpdatedAt || '-',
        ])
        const csv = [headers, ...rows].map(row => row.map(escapeCsv).join(',')).join('\r\n')
        const blob = new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8;' })
        const url = URL.createObjectURL(blob)
        const link = document.createElement('a')
        link.href = url
        link.download = `rekap-keluhan-${new Date().toISOString().slice(0, 10)}.csv`
        document.body.appendChild(link)
        link.click()
        link.remove()
        URL.revokeObjectURL(url)
    }

    return (
        <OwnerLayout>
            <div className="owner-complaints-page">
                <PageBreadcrumb items={['Operasional', 'Keluhan Penghuni']} />

                <div className="owner-complaints-heading">
                    <div>
                        <h1>Keluhan</h1>
                        <p>Pantau laporan keluhan penghuni, perbarui status penanganan, dan hubungi penghuni melalui WhatsApp.</p>
                    </div>
                    <div className="owner-complaints-heading-actions">
                        <button type="button" className="owner-complaints-export-btn" onClick={handleExport} disabled={filteredComplaints.length === 0}>
                            <Download size={15} /> Unduh Rekap
                        </button>
                    </div>
                </div>

                {feedback && (
                    <div className="owner-complaints-feedback success" role="status">
                        <CheckCircle2 size={16} />
                        <span>{feedback}</span>
                        <button type="button" onClick={() => setFeedback('')} aria-label="Tutup pesan"><X size={14} /></button>
                    </div>
                )}

                {loadError && (
                    <div className="owner-complaints-update-error" role="alert">
                        <AlertTriangle size={15} /> <span>{loadError}</span>
                    </div>
                )}

                <section className="owner-complaints-summary">
                    <article className="owner-complaints-summary-card">
                        <div><span>TOTAL KELUHAN</span><strong>{totalCount} Keluhan</strong><p>Sesuai cabang yang dipilih</p></div>
                        <div className="owner-complaints-summary-icon total"><ClipboardList size={19} /></div>
                    </article>
                    <article className="owner-complaints-summary-card">
                        <div><span>KELUHAN BARU</span><strong className="text-new">{newCount} Keluhan</strong><p>Menunggu tindakan pemilik</p></div>
                        <div className="owner-complaints-summary-icon new"><BellRing size={19} /></div>
                    </article>
                    <article className="owner-complaints-summary-card">
                        <div><span>DALAM PENANGANAN</span><strong className="text-progress">{processingCount} Keluhan</strong><p>Sedang ditindaklanjuti</p></div>
                        <div className="owner-complaints-summary-icon progress"><Users size={19} /></div>
                    </article>
                    <article className="owner-complaints-summary-card">
                        <div><span>TUNTAS SELESAI</span><strong className="text-done">{completedCount} Keluhan</strong><p>Sudah ditandai selesai</p></div>
                        <div className="owner-complaints-summary-icon done"><CheckCircle2 size={19} /></div>
                    </article>
                </section>

                <section className="owner-complaints-filters">
                    <div className="owner-complaints-filter-item">
                        <label htmlFor="complaint-branch-filter">Cabang:</label>
                        <select
                            id="complaint-branch-filter"
                            value={activeBranch !== ALL_BRANCHES ? activeBranch : branchFilter}
                            disabled={activeBranch !== ALL_BRANCHES}
                            onChange={event => setBranchFilter(event.target.value)}
                        >
                            <option value={ALL_BRANCHES}>Semua Cabang</option>
                            {visibleBranches.map(branch => <option key={branch.BranchId} value={branch.BranchCode}>{branch.Name}</option>)}
                        </select>
                    </div>
                    <div className="owner-complaints-filter-item">
                        <label htmlFor="complaint-status-filter">Status:</label>
                        <select id="complaint-status-filter" value={statusFilter} onChange={event => setStatusFilter(event.target.value as StatusFilter)}>
                            {STATUS_OPTIONS.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
                        </select>
                    </div>
                    <div className="owner-complaints-room-search">
                        <Search size={16} />
                        <input value={search} onChange={event => setSearch(event.target.value)} placeholder="Cari kamar, penghuni, atau keluhan..." />
                        {search && <button type="button" onClick={() => setSearch('')} aria-label="Hapus pencarian"><X size={14} /></button>}
                    </div>
                    <button type="button" className="owner-complaints-reset-btn" onClick={() => { setBranchFilter(activeBranch); setStatusFilter('ALL'); setSearch('') }}>
                        <RefreshCw size={14} /> Reset Filter
                    </button>
                </section>

                <section className="owner-complaints-table-card">
                    <div className="owner-complaints-table-heading">
                        <div>
                            <h2>Daftar Keluhan</h2>
                            <span>{filteredComplaints.length} keluhan ditemukan</span>
                        </div>
                    </div>

                    {loading ? (
                        <div className="owner-complaints-empty"><RefreshCw size={24} /><strong>Memuat data keluhan...</strong></div>
                    ) : filteredComplaints.length === 0 ? (
                        <div className="owner-complaints-empty">
                            <ClipboardList size={38} />
                            <strong>Tidak Ada Keluhan Ditemukan</strong>
                            <p>Belum ada keluhan yang cocok dengan cabang, status, atau kata kunci yang dipilih.</p>
                            <button type="button" onClick={() => { setStatusFilter('ALL'); setSearch(''); setBranchFilter(activeBranch) }}>Reset Filter</button>
                        </div>
                    ) : (
                        <div className="owner-complaints-table-wrapper">
                            <table className="owner-complaints-table">
                                <thead><tr>
                                    <th>TANGGAL MASUK</th><th>KAMAR &amp; CABANG</th><th>PENGHUNI</th><th>FASILITAS</th><th>DESKRIPSI KELUHAN</th><th>STATUS</th><th>LAMPIRAN</th><th>TINDAKAN</th>
                                </tr></thead>
                                <tbody>
                                    {displayedComplaints.map(item => (
                                        <tr key={item.ComplaintId}>
                                            <td><div className="owner-complaints-date"><strong>{formatDate(item.CreatedAt)}</strong><span>{formatTime(item.CreatedAt)}</span></div></td>
                                            <td><div className="owner-complaints-room"><strong>Kamar {item.RoomNo}</strong><span>{item.BranchName}</span></div></td>
                                            <td><div className="owner-complaints-resident"><strong>{item.ResidentName}</strong><span>{item.ResidentWhatsApp || '-'}</span></div></td>
                                            <td><div className="owner-complaints-facility"><Wrench size={13} /><strong>{item.FacilityType || 'Lainnya'}</strong></div></td>
                                            <td><div className="owner-complaints-description"><p>{item.Description}</p>
                                                {item.Status === 'SELESAI' && <span className="owner-complaints-resolution done"><CheckCircle2 size={11} /> Selesai: {formatDate(item.ResolvedAt || item.UpdatedAt)}</span>}
                                                {item.Status === 'DITOLAK' && <span className="owner-complaints-resolution rejected"><AlertTriangle size={11} /> Ditolak: {item.OwnerNote || 'Tanpa catatan'}</span>}
                                            </div></td>
                                            <td><span className={`owner-complaints-status ${statusClass(item.Status)}`}>{statusLabel(item.Status)}</span></td>
                                            <td>{item.PhotoPath ? <span className="owner-complaints-photo-tag"><FileImage size={11} /> Ada foto</span> : '-'}</td>
                                            <td><button type="button" className="owner-complaints-detail-btn" onClick={() => handleOpenDetail(item)}><Eye size={14} /> Detail</button></td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}

                    {!loading && filteredComplaints.length > 0 && (
                        <div className="owner-complaints-pagination">
                            <span>Menampilkan {(safePage - 1) * ITEMS_PER_PAGE + 1}–{Math.min(safePage * ITEMS_PER_PAGE, filteredComplaints.length)} dari {filteredComplaints.length} keluhan</span>
                            <div>
                                <button type="button" disabled={safePage <= 1} onClick={() => setCurrentPage(page => Math.max(1, page - 1))} aria-label="Halaman sebelumnya"><ChevronLeft size={15} /></button>
                                {Array.from({ length: totalPages }, (_, index) => index + 1).map(page => (
                                    <button type="button" key={page} className={safePage === page ? 'active' : ''} onClick={() => setCurrentPage(page)}>{page}</button>
                                ))}
                                <button type="button" disabled={safePage >= totalPages} onClick={() => setCurrentPage(page => Math.min(totalPages, page + 1))} aria-label="Halaman berikutnya"><ChevronRight size={15} /></button>
                            </div>
                        </div>
                    )}
                </section>

                <section className="owner-complaints-bottom-banner">
                    <div className="owner-complaints-banner-icon"><Wrench size={20} /></div>
                    <div><p>Keluhan yang memerlukan perbaikan teknis dapat ditindaklanjuti melalui menu <strong>Fasilitas &amp; Servis</strong>.</p></div>
                    <Link to="/owner/facilities"><Wrench size={14} /> Buka Fasilitas &amp; Servis</Link>
                </section>
            </div>

            {selectedComplaintId && (
                <div className="owner-complaints-modal-overlay" onClick={handleCloseDetail}>
                    <div className="owner-complaints-detail-modal" onClick={event => event.stopPropagation()}>
                        <div className="owner-complaints-modal-header">
                            <div><span>DETAIL LAPORAN KELUHAN</span><h2>{detail?.ComplaintId || selectedComplaintId}</h2></div>
                            <button type="button" onClick={handleCloseDetail} disabled={saving} aria-label="Tutup detail"><X size={19} /></button>
                        </div>
                        <div className="owner-complaints-modal-body">
                            {detailLoading && <p>Memuat detail keluhan...</p>}
                            {detailError && <div className="owner-complaints-update-error" role="alert"><AlertTriangle size={15} /><span>{detailError}</span></div>}
                            {detail && (
                                <>
                                    <div className="owner-complaints-detail-identity">
                                        <div><span>Penghuni</span><strong>{detail.ResidentName}</strong></div>
                                        <div><span>Kamar &amp; Cabang</span><strong>Kamar {detail.RoomNo} · {detail.BranchName}</strong></div>
                                        <div><span>Tanggal Masuk</span><strong>{formatDateTime(detail.CreatedAt)}</strong></div>
                                        <div><span>Fasilitas</span><strong>{detail.FacilityType || 'Lainnya'}</strong></div>
                                    </div>

                                    <section className="owner-complaints-detail-section">
                                        <h3>Deskripsi Keluhan</h3>
                                        <p className="owner-complaints-detail-description">{detail.Description}</p>
                                    </section>

                                    <section className="owner-complaints-detail-section">
                                        <h3><FileImage size={15} /> Dokumentasi Foto</h3>

                                        {!detail.PhotoPath && (
                                            <p className="owner-complaints-photo-loading">
                                                Tidak ada lampiran foto.
                                            </p>
                                        )}

                                        {detail.PhotoPath && photoLoading && (
                                            <p className="owner-complaints-photo-loading">
                                                Memuat dokumentasi foto...
                                            </p>
                                        )}

                                        {photoError && (
                                            <p className="owner-complaints-photo-error">
                                                {photoError}
                                            </p>
                                        )}

                                        {complaintPhotoUrl && complaintPhotoMimeType.startsWith('image/') && (
                                            <img
                                                src={complaintPhotoUrl}
                                                alt="Dokumentasi foto keluhan penghuni"
                                                style={{
                                                    display: 'block',
                                                    maxWidth: '100%',
                                                    maxHeight: '420px',
                                                    objectFit: 'contain',
                                                    borderRadius: '10px',
                                                    marginTop: '12px',
                                                }}
                                            />
                                        )}

                                        {complaintPhotoUrl && complaintPhotoMimeType === 'application/pdf' && (
                                            <iframe
                                                src={complaintPhotoUrl}
                                                title="Dokumentasi keluhan"
                                                style={{
                                                    display: 'block',
                                                    width: '100%',
                                                    height: '480px',
                                                    border: 'none',
                                                    borderRadius: '10px',
                                                    marginTop: '12px',
                                                }}
                                            />
                                        )}

                                        {complaintPhotoUrl && (
                                            <button
                                                type="button"
                                                className="owner-complaints-detail-btn"
                                                onClick={() => void handleDownloadComplaintPhoto()}
                                                disabled={photoDownloading}
                                            >
                                                <Download size={14} />
                                                {photoDownloading ? 'Menyiapkan unduhan...' : 'Unduh Dokumentasi'}
                                            </button>
                                        )}

                                        {photoDownloadError && (
                                            <p className="owner-complaints-photo-error">
                                                {photoDownloadError}
                                            </p>
                                        )}

                                        {complaintPhotoUrl &&
                                            !complaintPhotoMimeType.startsWith('image/') &&
                                            complaintPhotoMimeType !== 'application/pdf' && (
                                                <p className="owner-complaints-photo-error">
                                                    Format file ini belum mendukung pratinjau. Silakan unduh dokumentasinya.
                                                </p>
                                            )}
                                    </section>
                                    <section className="owner-complaints-detail-section">
                                        <h3><Wrench size={15} /> Tindak Lanjut Pengelola</h3>
                                        {selectedIsFinal && <div className="owner-complaints-final-notice"><InfoIcon /> <span>Keluhan berstatus akhir ({statusLabel(detail.Status)}) dan tidak dapat diubah kembali.</span></div>}
                                        <div className="owner-complaints-edit-field">
                                            <label htmlFor="complaint-update-status">Status Penanganan</label>
                                            <select id="complaint-update-status" value={editStatus} disabled={selectedIsFinal || detailLoading} onChange={event => setEditStatus(event.target.value as EditableStatus | '')}>
                                                <option value="">Pilih status tindakan</option>
                                                {allowedStatuses.map(status => <option key={status} value={status}>{statusLabel(status)}</option>)}
                                            </select>
                                            <small>Alur penanganan: Baru → Diproses → Selesai, atau Ditolak.</small>
                                        </div>
                                        <div className="owner-complaints-edit-field">
                                            <div className="owner-complaints-note-label"><label htmlFor="complaint-owner-note">Catatan Pengelola / Teknisi</label><span>{editNote.length}/500</span></div>
                                            <textarea id="complaint-owner-note" rows={4} maxLength={500} value={editNote} disabled={selectedIsFinal || detailLoading} onChange={event => setEditNote(event.target.value)} placeholder={editStatus === 'DITOLAK' ? 'Wajib isi alasan penolakan...' : 'Tuliskan tindakan, solusi, atau informasi kepada penghuni...'} />
                                            {editStatus === 'DITOLAK' && <small className="owner-complaints-required-note">Alasan penolakan wajib diisi.</small>}
                                        </div>
                                        <div className="owner-complaints-edit-field">
                                            <label htmlFor="complaint-service-link">Tautkan ke Catatan Servis</label>
                                            <select id="complaint-service-link" value={editServiceId} disabled={selectedIsFinal || detailLoading} onChange={event => setEditServiceId(event.target.value)}>
                                                <option value="">Tidak ditautkan</option>
                                                {roomServices.map(service => <option key={service.ServiceId} value={service.ServiceId}>{formatDate(service.ServiceDate)} · {service.Description} · {currency(Number(service.Cost) || 0)}</option>)}
                                            </select>
                                            <small>{roomServices.length > 0 ? 'Hanya catatan servis dari kamar yang sama yang dapat ditautkan.' : 'Belum ada catatan servis untuk kamar ini.'}</small>
                                        </div>
                                        {!selectedIsFinal && (
                                            <button type="button" className="owner-complaints-save-update" onClick={handleSave} disabled={saving || detailLoading}>
                                                <Save size={15} /> {saving ? 'Menyimpan...' : 'Simpan Perubahan'}
                                            </button>
                                        )}
                                    </section>

                                    <section className="owner-complaints-whatsapp-section">
                                        <div><h3><MessageCircle size={16} /> Komunikasi Penghuni</h3><p>Buat tautan pesan tindak lanjut melalui backend.</p></div>
                                        {whatsappUrl ? (
                                            <a href={whatsappUrl} target="_blank" rel="noreferrer"><MessageCircle size={15} /> Buka WhatsApp</a>
                                        ) : (
                                            <button type="button" onClick={handleGetWhatsapp} disabled={whatsappLoading || !detail.ResidentWhatsApp}>
                                                <MessageCircle size={15} /> {whatsappLoading ? 'Menyiapkan...' : 'Siapkan tautan WhatsApp'}
                                            </button>
                                        )}
                                        {whatsappError && <small className="owner-complaints-photo-error">{whatsappError}</small>}
                                        {!detail.ResidentWhatsApp && <span className="owner-complaints-no-phone">Nomor WhatsApp penghuni tidak tersedia.</span>}
                                    </section>
                                </>
                            )}
                        </div>
                    </div>
                </div>
            )}
        </OwnerLayout>
    )
}

function InfoIcon() {
    return <AlertTriangle size={15} />
}

export default ComplaintsPage
