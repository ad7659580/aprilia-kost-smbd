import {
    useCallback,
    useEffect,
    useMemo,
    useState,
    type FormEvent,
    type ChangeEvent,
} from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
    Plus,
    ClipboardList,
    Mail,
    Clock3,
    CheckCircle2,
    AlertTriangle,
    House,
    Paperclip,
    Trash2,
    Upload,
    X,
    Info,
    History,
    Wrench,
    FileImage,
    RefreshCw,
} from 'lucide-react'

import ResidentLayout from '../../layouts/resident-layout'
import { ApiError } from '../../services/api'
import {
    getMyFacilitiesApi,
    type ResidentFacilityApi,
} from '../../services/resident-portal'
import {
    createMyComplaintApi,
    getMyComplaintsApi,
    type ResidentComplaintApi,
    type ResidentComplaintStatus,
} from '../../services/resident-complaints'
import { getComplaintPhotoBlobApi } from '../../services/complaints'

// Batas file mengikuti kontrak backend.
const MAX_DESCRIPTION_LENGTH = 1500
const MAX_PHOTO_SIZE = 5 * 1024 * 1024
const ALLOWED_PHOTO_TYPES = ['image/jpeg', 'image/png']

type ComplaintTab = 'DAFTAR' | 'RIWAYAT'

type ViewComplaint = ResidentComplaintApi

const formatDate = (value: string) => {
    const date = new Date(value)

    if (Number.isNaN(date.getTime())) return '-'

    return new Intl.DateTimeFormat('id-ID', {
        timeZone: 'Asia/Jakarta',
        day: '2-digit',
        month: 'short',
        year: 'numeric',
    }).format(date)
}

const formatTime = (value: string) => {
    const date = new Date(value)

    if (Number.isNaN(date.getTime())) return '-'

    return new Intl.DateTimeFormat('id-ID', {
        timeZone: 'Asia/Jakarta',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
    }).format(date) + ' WIB'
}

const formatFileSize = (bytes: number) => {
    if (bytes < 1024 * 1024) {
        return `${(bytes / 1024).toFixed(0)} KB`
    }

    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

const getErrorMessage = (error: unknown) => {
    if (error instanceof ApiError) return error.message
    if (error instanceof Error) return error.message
    return 'Terjadi kesalahan saat menghubungi server.'
}

const normalizeStatus = (status: ResidentComplaintStatus) => {
    switch (status) {
        case 'BARU':
            return 'Baru'
        case 'DIPROSES':
            return 'Diproses'
        case 'SELESAI':
            return 'Selesai'
        case 'DITOLAK':
            return 'Ditolak'
        default:
            return status
    }
}

const getStatusClass = (status: ResidentComplaintStatus) => {
    switch (status) {
        case 'BARU':
            return 'complaint-status-new'
        case 'DIPROSES':
            return 'complaint-status-progress'
        case 'SELESAI':
            return 'complaint-status-done'
        case 'DITOLAK':
            return 'complaint-status-rejected'
        default:
            return ''
    }
}

const getOpenStatus = (status: ResidentComplaintStatus) =>
    status === 'BARU' || status === 'DIPROSES'

function ComplaintsPage() {
    const [facilities, setFacilities] = useState<ResidentFacilityApi[]>([])
    const [complaints, setComplaints] = useState<ViewComplaint[]>([])
    const [loading, setLoading] = useState(true)
    const [loadError, setLoadError] = useState('')

    const [activeTab, setActiveTab] = useState<ComplaintTab>('DAFTAR')
    // Form dapat dibuka langsung dari tombol "Lapor Kerusakan" di halaman Fasilitas & Servis (?lapor=1).
    const [searchParams, setSearchParams] = useSearchParams()
    const [showForm, setShowForm] = useState(() => searchParams.get('lapor') === '1')
    const [facilityValue, setFacilityValue] = useState('')
    const [description, setDescription] = useState('')
    const [photoFile, setPhotoFile] = useState<File | null>(null)
    const [photoPreview, setPhotoPreview] = useState('')

    const [formError, setFormError] = useState('')
    const [pageMessage, setPageMessage] = useState('')
    const [submitting, setSubmitting] = useState(false)
    const [openingPhotoId, setOpeningPhotoId] = useState<string | null>(null)

    // Membuka kembali foto keluhan milik penghuni di tab baru.
    const handleOpenPhoto = async (complaintId: string) => {
        if (openingPhotoId) return
        // Buka tab lebih dulu (sinkron dengan klik) agar tidak diblokir popup blocker.
        const photoWindow = window.open('', '_blank')
        setOpeningPhotoId(complaintId)
        try {
            const blob = await getComplaintPhotoBlobApi(complaintId, 'preview', 'resident')
            const url = URL.createObjectURL(blob)
            if (photoWindow) {
                photoWindow.location.href = url
            } else {
                window.location.href = url
            }
            window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
        } catch (error) {
            photoWindow?.close()
            window.alert(error instanceof Error ? error.message : 'Foto keluhan gagal dibuka.')
        } finally {
            setOpeningPhotoId(null)
        }
    }

    const loadPageData = useCallback(async () => {
        setLoading(true)
        setLoadError('')

        try {
            const [complaintRows, facilityRows] = await Promise.all([
                getMyComplaintsApi(),
                getMyFacilitiesApi(),
            ])

            setComplaints(
                [...complaintRows].sort((a, b) =>
                    new Date(b.CreatedAt).getTime() - new Date(a.CreatedAt).getTime(),
                ),
            )
            setFacilities(facilityRows)
        } catch (error) {
            setLoadError(getErrorMessage(error))
        } finally {
            setLoading(false)
        }
    }, [])

    useEffect(() => {
        void loadPageData()
    }, [loadPageData])

    // Preview foto hanya untuk file yang baru dipilih, bukan foto dari server.
    useEffect(() => {
        if (!photoFile) {
            setPhotoPreview('')
            return
        }

        const url = URL.createObjectURL(photoFile)
        setPhotoPreview(url)

        return () => URL.revokeObjectURL(url)
    }, [photoFile])

    const roomNo =
        facilities[0]?.RoomNo || complaints[0]?.RoomNo || '-'
    const branchName = complaints[0]?.BranchName || 'Cabang kost Anda'

    // Fasilitas berasal dari endpoint portal dan otomatis dibatasi ke kamar aktif.
    const myFacilities = useMemo(() => {
        const unique = new Map<string, ResidentFacilityApi>()
        facilities.forEach((facility) => {
            unique.set(facility.FacilityId, facility)
        })
        return [...unique.values()].sort((a, b) =>
            a.FacilityType.localeCompare(b.FacilityType, 'id'),
        )
    }, [facilities])

    const totalComplaints = complaints.length
    const newComplaints = complaints.filter((item) => item.Status === 'BARU').length
    const processingComplaints = complaints.filter((item) => item.Status === 'DIPROSES').length
    const completedComplaints = complaints.filter((item) => item.Status === 'SELESAI').length

    const displayedComplaints = complaints.filter((item) => {
        if (activeTab === 'DAFTAR') return getOpenStatus(item.Status)
        return item.Status === 'SELESAI' || item.Status === 'DITOLAK'
    })

    const openForm = () => {
        setFacilityValue('')
        setDescription('')
        setPhotoFile(null)
        setFormError('')
        setShowForm(true)
    }

    const closeForm = () => {
        if (submitting) return
        setShowForm(false)
        if (searchParams.has('lapor')) setSearchParams({}, { replace: true })
        setFormError('')
        setPhotoFile(null)
    }

    const handlePhotoChange = (event: ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0]
        event.target.value = ''

        if (!file) return

        if (!ALLOWED_PHOTO_TYPES.includes(file.type)) {
            setFormError('Format foto tidak valid. Gunakan file JPG atau PNG.')
            return
        }

        if (file.size > MAX_PHOTO_SIZE) {
            setFormError('Ukuran foto maksimal 5 MB. Silakan pilih file yang lebih kecil.')
            return
        }

        setPhotoFile(file)
        setFormError('')
    }

    const handleRemovePhoto = () => setPhotoFile(null)

    const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault()
        setFormError('')
        setPageMessage('')

        if (!facilityValue) {
            setFormError('Pilih fasilitas yang mengalami kendala.')
            return
        }

        if (!description.trim()) {
            setFormError('Deskripsi keluhan wajib diisi.')
            return
        }

        if (description.trim().length > MAX_DESCRIPTION_LENGTH) {
            setFormError('Deskripsi keluhan maksimal 1.500 karakter.')
            return
        }

        const facilityId = facilityValue === 'OTHER' ? null : facilityValue
        const selectedFacility = facilityId
            ? myFacilities.find((item) => item.FacilityId === facilityId)
            : null

        if (facilityId && !selectedFacility) {
            setFormError('Fasilitas yang dipilih tidak ditemukan pada kamar Anda. Muat ulang halaman lalu coba lagi.')
            return
        }

        // Pemeriksaan awal untuk mengurangi pengajuan ganda; backend tetap menjadi validasi utama.
        if (facilityId) {
            const duplicateComplaint = complaints.find((item) =>
                item.FacilityId === facilityId && getOpenStatus(item.Status),
            )

            if (duplicateComplaint) {
                setFormError('Masih ada keluhan terbuka untuk fasilitas ini. Tunggu hingga keluhan sebelumnya selesai diproses.')
                return
            }
        }

        if (submitting) return
        setSubmitting(true)

        try {
            await createMyComplaintApi({
                facilityId,
                description: description.trim(),
                photo: photoFile,
            })

            setShowForm(false)
            if (searchParams.has('lapor')) setSearchParams({}, { replace: true })
            setFacilityValue('')
            setDescription('')
            setPhotoFile(null)
            setActiveTab('DAFTAR')
            setPageMessage('Keluhan berhasil dikirim. Status laporan saat ini BARU dan menunggu tindak lanjut pengelola.')

            // Refresh daftar setelah backend menyimpan keluhan.
            try {
                const refreshed = await getMyComplaintsApi()
                setComplaints(
                    [...refreshed].sort((a, b) =>
                        new Date(b.CreatedAt).getTime() - new Date(a.CreatedAt).getTime(),
                    ),
                )
            } catch {
                setPageMessage('Keluhan berhasil dikirim, tetapi daftar belum dapat dimuat ulang. Gunakan tombol Muat Ulang.')
            }
        } catch (error) {
            setFormError(getErrorMessage(error))
        } finally {
            setSubmitting(false)
        }
    }

    const openComplaintForm = () => {
        if (!loading) openForm()
    }

    if (loadError && complaints.length === 0 && facilities.length === 0) {
        return (
            <ResidentLayout>
                <div className="complaints-page">
                    <div className="complaints-breadcrumb">
                        <Link to="/resident/portal">Portal Penghuni</Link>
                        <span>›</span>
                        <strong>Lapor Keluhan</strong>
                    </div>

                    <div className="complaints-empty-page">
                        <AlertTriangle size={38} />
                        <h2>Data Keluhan Belum Dapat Dimuat</h2>
                        <p>{loadError}</p>
                        <button type="button" className="complaints-primary-btn" onClick={() => void loadPageData()}>
                            <RefreshCw size={15} /> Muat Ulang
                        </button>
                    </div>
                </div>
            </ResidentLayout>
        )
    }

    return (
        <ResidentLayout>
            <div className="complaints-page">
                <div className="complaints-breadcrumb">
                    <Link to="/resident/portal">Portal Penghuni</Link>
                    <span>›</span>
                    <Link to="/resident/room-info">Fasilitas & Servis</Link>
                    <span>›</span>
                    <strong>Lapor Keluhan</strong>
                </div>

                <div className="complaints-page-header">
                    <div className="complaints-title-group">
                        <h1>Lapor Keluhan</h1>
                        <span className="complaints-inventory-label">
                            <Wrench size={12} /> INVENTARIS
                        </span>
                    </div>

                    <div className="complaints-room-identity">
                        <div className="complaints-room-icon"><House size={20} /></div>
                        <div className="complaints-room-text">
                            <div>
                                <strong>{roomNo !== '-' ? `Kamar ${roomNo}` : 'Hunian Aktif'}</strong>
                                <span className="complaints-active-badge"><span /> Terhubung ke akun penghuni</span>
                            </div>
                            <p>{branchName}</p>
                        </div>
                    </div>
                </div>

                {pageMessage && (
                    <div className="complaints-feedback">
                        <Info size={15} />
                        <span>{pageMessage}</span>
                        <button type="button" onClick={() => setPageMessage('')} aria-label="Tutup pesan">
                            <X size={14} />
                        </button>
                    </div>
                )}

                {loadError && (
                    <div className="complaints-form-error">
                        <AlertTriangle size={15} />
                        <span>{loadError}</span>
                        <button type="button" onClick={() => void loadPageData()}>Coba lagi</button>
                    </div>
                )}

                <section className="complaints-summary-grid">
                    <article className="complaints-summary-card">
                        <div><span>Total Laporan</span><strong>{loading ? '—' : totalComplaints}</strong></div>
                        <div className="complaints-summary-icon total"><ClipboardList size={18} /></div>
                    </article>
                    <article className="complaints-summary-card">
                        <div><span>Keluhan Baru</span><strong className="new-count">{loading ? '—' : newComplaints}</strong></div>
                        <div className="complaints-summary-icon new"><Mail size={18} /></div>
                    </article>
                    <article className="complaints-summary-card">
                        <div><span>Sedang Diproses</span><strong className="progress-count">{loading ? '—' : processingComplaints}</strong></div>
                        <div className="complaints-summary-icon progress"><Clock3 size={18} /></div>
                    </article>
                    <article className="complaints-summary-card">
                        <div><span>Tuntas Terselesaikan</span><strong className="done-count">{loading ? '—' : completedComplaints}</strong></div>
                        <div className="complaints-summary-icon done"><CheckCircle2 size={18} /></div>
                    </article>
                </section>

                <section className="complaints-list-card">
                    <div className="complaints-list-toolbar">
                        <div className="complaints-list-tabs">
                            <button type="button" className={activeTab === 'DAFTAR' ? 'active' : ''} onClick={() => setActiveTab('DAFTAR')}>
                                Daftar Keluhan
                            </button>
                            <button type="button" className={activeTab === 'RIWAYAT' ? 'active' : ''} onClick={() => setActiveTab('RIWAYAT')}>
                                <History size={14} /> {totalComplaints} Riwayat Keluhan
                            </button>
                        </div>

                    </div>

                    {loading ? (
                        <div className="complaints-empty-list"><Clock3 size={34} /><strong>Memuat keluhan...</strong><p>Mengambil data dari server.</p></div>
                    ) : displayedComplaints.length === 0 ? (
                        <div className="complaints-empty-list">
                            <ClipboardList size={34} />
                            <strong>{activeTab === 'DAFTAR' ? 'Belum Ada Keluhan Aktif' : 'Belum Ada Riwayat Keluhan'}</strong>
                            <p>{activeTab === 'DAFTAR' ? 'Keluhan yang baru dikirim atau sedang diproses akan muncul di sini.' : 'Keluhan yang selesai atau ditolak akan muncul di bagian riwayat.'}</p>
                            {activeTab === 'DAFTAR' && (
                                <button type="button" onClick={openComplaintForm}><Plus size={15} /> Buat Laporan</button>
                            )}
                        </div>
                    ) : (
                        <div className="complaints-table-wrapper">
                            <table className="complaints-table">
                                <thead>
                                    <tr>
                                        <th>TANGGAL</th>
                                        <th>FASILITAS</th>
                                        <th>DESKRIPSI KELUHAN</th>
                                        <th>STATUS</th>
                                        <th>CATATAN PENGELOLA / TEKNISI</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {displayedComplaints.map((item) => (
                                        <tr key={item.ComplaintId}>
                                            <td>
                                                <div className="complaints-date">
                                                    <strong>{formatDate(item.CreatedAt)}</strong>
                                                    <span>{formatTime(item.CreatedAt)}</span>
                                                </div>
                                            </td>
                                            <td>
                                                <div className="complaints-facility">
                                                    <strong>{item.FacilityType || 'Lainnya'}</strong>
                                                    <span>{item.RoomNo ? `Kamar ${item.RoomNo}` : '-'}</span>
                                                </div>
                                            </td>
                                            <td>
                                                <div className="complaints-description">
                                                    <p>{item.Description}</p>
                                                    {item.PhotoPath && (
                                                        <button
                                                            type="button"
                                                            className="complaints-attachment"
                                                            title="Lihat foto keluhan"
                                                            onClick={() => void handleOpenPhoto(item.ComplaintId)}
                                                            disabled={openingPhotoId === item.ComplaintId}
                                                        >
                                                            <Paperclip size={13} /> {openingPhotoId === item.ComplaintId ? 'Membuka foto...' : 'Foto terlampir'}
                                                        </button>
                                                    )}
                                                </div>
                                            </td>
                                            <td>
                                                <span className={`complaints-status ${getStatusClass(item.Status)}`}>
                                                    {normalizeStatus(item.Status)}
                                                </span>
                                            </td>
                                            <td>
                                                {item.Status === 'BARU' ? (
                                                    <div className="complaints-owner-note note-new">
                                                        <span className="complaints-note-title"><Clock3 size={12} /> Menunggu Penugasan</span>
                                                        <p>Menunggu penugasan teknisi.</p>
                                                    </div>
                                                ) : item.Status === 'DIPROSES' ? (
                                                    <div className="complaints-owner-note note-progress">
                                                        <span className="complaints-note-title"><Clock3 size={12} /> Catatan Proses</span>
                                                        <p>{item.OwnerNote || 'Keluhan sedang ditangani pengelola.'}</p>
                                                    </div>
                                                ) : item.Status === 'SELESAI' ? (
                                                    <div className="complaints-owner-note note-done">
                                                        <span className="complaints-note-title"><CheckCircle2 size={12} /> Solusi Perbaikan</span>
                                                        <p>{item.OwnerNote || 'Perbaikan telah dinyatakan selesai oleh pengelola.'}</p>
                                                    </div>
                                                ) : (
                                                    <div className="complaints-owner-note note-rejected">
                                                        <span className="complaints-note-title"><AlertTriangle size={12} /> Alasan Penolakan</span>
                                                        <p>{item.OwnerNote || 'Alasan penolakan belum tersedia. Silakan hubungi pengelola.'}</p>
                                                    </div>
                                                )}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}

                    <div className="complaints-list-footer">
                        Menampilkan {displayedComplaints.length} dari {activeTab === 'DAFTAR'
                            ? complaints.filter((item) => getOpenStatus(item.Status)).length
                            : complaints.filter((item) => item.Status === 'SELESAI' || item.Status === 'DITOLAK').length} laporan
                    </div>
                </section>
            </div>

            {showForm && (
                <div className="complaints-modal-overlay" onClick={closeForm}>
                    <div className="complaints-form-modal" onClick={(event) => event.stopPropagation()}>
                        <div className="complaints-modal-header">
                            <div><span>PORTAL PENGHUNI</span><h2>Lapor Kerusakan</h2></div>
                            <button type="button" onClick={closeForm} disabled={submitting} aria-label="Tutup formulir"><X size={19} /></button>
                        </div>

                        <form onSubmit={handleSubmit} className="complaints-form">
                            <div className="complaints-form-group">
                                <label htmlFor="complaint-room">Kamar</label>
                                <div className="complaints-readonly-field">
                                    <House size={15} />
                                    <input id="complaint-room" type="text" value={roomNo !== '-' ? `Kamar ${roomNo}` : 'Kamar aktif pada akun penghuni'} readOnly />
                                </div>
                                <small>Kamar dan identitas penghuni ditentukan otomatis oleh sesi login.</small>
                            </div>

                            <div className="complaints-form-group">
                                <label htmlFor="complaint-facility">Fasilitas <span>*</span></label>
                                <select id="complaint-facility" value={facilityValue} onChange={(event) => setFacilityValue(event.target.value)} required>
                                    <option value="">Pilih fasilitas yang bermasalah</option>
                                    {myFacilities.map((facility) => (
                                        <option key={facility.FacilityId} value={facility.FacilityId}>
                                            {facility.FacilityType} ({facility.Condition}; jumlah {facility.Quantity})
                                        </option>
                                    ))}
                                    <option value="OTHER">Lainnya</option>
                                </select>
                                {myFacilities.length === 0 && <small>Belum ada fasilitas yang tercatat. Pilih Lainnya dan jelaskan kendalanya.</small>}
                            </div>

                            <div className="complaints-form-group">
                                <div className="complaints-label-counter">
                                    <label htmlFor="complaint-description">Deskripsi Keluhan <span>*</span></label>
                                    <small>{description.length}/{MAX_DESCRIPTION_LENGTH}</small>
                                </div>
                                <textarea id="complaint-description" rows={5} maxLength={MAX_DESCRIPTION_LENGTH} placeholder="Jelaskan kerusakan atau kendala fasilitas yang Anda alami secara rinci..." value={description} onChange={(event) => setDescription(event.target.value)} required />
                                <small>Maksimal 1.500 karakter.</small>
                            </div>

                            <div className="complaints-form-group">
                                <label>Foto Pendukung <small className="optional-label">(Opsional)</small></label>
                                {!photoFile ? (
                                    <label htmlFor="complaint-photo" className="complaints-upload-area">
                                        <input id="complaint-photo" type="file" accept=".jpg,.jpeg,.png,image/jpeg,image/png" onChange={handlePhotoChange} disabled={submitting} />
                                        <div className="complaints-upload-icon"><Upload size={20} /></div>
                                        <strong>Klik untuk memilih foto</strong>
                                        <span>Format JPG/PNG · Maksimal 5 MB</span>
                                    </label>
                                ) : (
                                    <div className="complaints-photo-preview">
                                        {photoPreview && <img src={photoPreview} alt="Pratinjau lampiran keluhan" />}
                                        <div className="complaints-photo-detail">
                                            <FileImage size={18} />
                                            <div><strong>{photoFile.name}</strong><span>{formatFileSize(photoFile.size)}</span></div>
                                            <button type="button" onClick={handleRemovePhoto} disabled={submitting} aria-label="Hapus foto"><Trash2 size={16} /></button>
                                        </div>
                                    </div>
                                )}
                            </div>

                            {formError && <div className="complaints-form-error"><AlertTriangle size={15} /><span>{formError}</span></div>}

                            <div className="complaints-form-actions">
                                <button type="button" className="complaints-cancel-btn" onClick={closeForm} disabled={submitting}>Batal</button>
                                <button type="submit" className="complaints-submit-btn" disabled={submitting}>
                                    {submitting ? <><Clock3 size={15} /> Mengirim...</> : <><Plus size={16} /> Kirim Keluhan</>}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </ResidentLayout>
    )
}

export default ComplaintsPage
