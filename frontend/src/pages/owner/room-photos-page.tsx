import { useEffect, useMemo, useRef, useState } from 'react'
import type { ChangeEvent, DragEvent } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import {
    ArrowLeft,
    BedDouble,
    Building2,
    CloudUpload,
    Eye,
    Image as ImageIcon,
    Lightbulb,
    MapPin,
    Save,
    Trash2,
    X,
    RefreshCw,
    Images,
    Wallet,
    AlertTriangle,
} from 'lucide-react'

import OwnerLayout from '../../layouts/owner-layout'
import { getOwnerSession } from '../../utils/kost-storage'
import { getBranchesApi, type BranchApi } from '../../services/branches'
import { getRoomsApi, type RoomApi } from '../../services/rooms'
import {
    deleteRoomPhotoApi,
    getRoomPhotoImageUrl,
    getRoomPhotosApi,
    updateRoomPhotoApi,
    uploadRoomPhotoApi,
    type RoomPhotoApi,
} from '../../services/room-photos'

import './room-photos-page.css'

const MAX_PHOTOS = 5
const MAX_FILE_SIZE = 5 * 1024 * 1024
const MAX_CAPTION_LENGTH = 1500

const ACTIVE_BRANCH_KEY = 'aprilia_kost_active_branch'
const ALL_BRANCHES = 'ALL'
const BRANCH_CHANGE_EVENT = 'aprilia-kost-branch-change'

type PendingPhoto = {
    id: string
    file: File
    preview: string
}

function formatRupiah(value: number) {
    return `Rp ${new Intl.NumberFormat('id-ID').format(Number(value) || 0)}`
}

function formatDate(value: string) {
    const date = new Date(value)
    if (Number.isNaN(date.getTime())) return '-'
    return date.toLocaleDateString('id-ID', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        timeZone: 'Asia/Jakarta',
    })
}

function getErrorMessage(error: unknown) {
    return error instanceof Error && error.message
        ? error.message
        : 'Terjadi kesalahan saat menghubungi server.'
}

function RoomPhotosPage() {
    // Hanya Super Admin (label OWNER) yang boleh menghapus foto.
    const isSuperAdmin = getOwnerSession()?.role === 'super_admin'
    const { id } = useParams()
    const [searchParams] = useSearchParams()
    const fileInputRef = useRef<HTMLInputElement>(null)

    const [branches, setBranches] = useState<BranchApi[]>([])
    const [rooms, setRooms] = useState<RoomApi[]>([])
    const [photos, setPhotos] = useState<RoomPhotoApi[]>([])
    const [originalPhotos, setOriginalPhotos] = useState<RoomPhotoApi[]>([])

    const [activeBranch, setActiveBranch] = useState(
        () => localStorage.getItem(ACTIVE_BRANCH_KEY) || ALL_BRANCHES,
    )
    const [pendingPhotos, setPendingPhotos] = useState<PendingPhoto[]>([])
    const [selectedPreview, setSelectedPreview] = useState<string | null>(null)
    const [pageLoading, setPageLoading] = useState(true)
    const [photosLoading, setPhotosLoading] = useState(false)
    const [saving, setSaving] = useState(false)
    const [isDragging, setIsDragging] = useState(false)
    const [pageError, setPageError] = useState('')
    const [feedback, setFeedback] = useState('')

    const pendingPhotosRef = useRef<PendingPhoto[]>([])
    pendingPhotosRef.current = pendingPhotos

    // Cabang dan kamar diambil dari backend, bukan kost-storage/localStorage.
    useEffect(() => {
        let cancelled = false

        async function loadMasterData() {
            setPageLoading(true)
            setPageError('')
            try {
                const [branchData, roomData] = await Promise.all([
                    getBranchesApi(),
                    getRoomsApi(),
                ])
                if (!cancelled) {
                    setBranches(branchData)
                    setRooms(roomData)
                }
            } catch (error) {
                if (!cancelled) setPageError(getErrorMessage(error))
            } finally {
                if (!cancelled) setPageLoading(false)
            }
        }

        void loadMasterData()
        return () => {
            cancelled = true
        }
    }, [])

    // Ikuti selector cabang global pada OwnerLayout.
    useEffect(() => {
        const handleBranchChange = (event: Event) => {
            const customEvent = event as CustomEvent<{ branchCode?: string }>
            setActiveBranch(
                customEvent.detail?.branchCode ||
                localStorage.getItem(ACTIVE_BRANCH_KEY) ||
                ALL_BRANCHES,
            )
            setFeedback('')
            setPageError('')
        }

        const handleStorageChange = (event: StorageEvent) => {
            if (event.key === ACTIVE_BRANCH_KEY || event.key === null) {
                setActiveBranch(
                    localStorage.getItem(ACTIVE_BRANCH_KEY) || ALL_BRANCHES,
                )
            }
        }

        window.addEventListener(BRANCH_CHANGE_EVENT, handleBranchChange)
        window.addEventListener('storage', handleStorageChange)
        return () => {
            window.removeEventListener(BRANCH_CHANGE_EVENT, handleBranchChange)
            window.removeEventListener('storage', handleStorageChange)
        }
    }, [])

    const branchCodeFromUrl = searchParams.get('branch') ?? ''
    const effectiveBranchCode = activeBranch !== ALL_BRANCHES
        ? activeBranch
        : branchCodeFromUrl
    const decodedRoomNo = id ? decodeURIComponent(id) : ''

    // Route halaman lama memakai nomor kamar sebagai :id. RoomId UUID diambil
    // dari GET /rooms untuk request foto.
    const selectedRoom = useMemo(() => rooms.find(room =>
        room.RoomNo === decodedRoomNo &&
        (!effectiveBranchCode || branches.some(branch =>
            branch.BranchId === room.BranchId &&
            branch.BranchCode === effectiveBranchCode
        )),
    ), [rooms, branches, decodedRoomNo, effectiveBranchCode])

    const selectedBranch = useMemo(
        () => branches.find(branch => branch.BranchId === selectedRoom?.BranchId),
        [branches, selectedRoom?.BranchId],
    )

    const roomPhotos = useMemo(
        () => [...photos].sort((a, b) =>
            a.SortOrder - b.SortOrder ||
            a.CreatedAt.localeCompare(b.CreatedAt),
        ),
        [photos],
    )

    const totalPhotos = roomPhotos.length
    const remainingSlots = Math.max(0, MAX_PHOTOS - totalPhotos)

    const refreshPhotos = async (roomId: string) => {
        const data = await getRoomPhotosApi(roomId)
        setPhotos(data)
        setOriginalPhotos(data.map(photo => ({ ...photo })))
    }

    // Ambil daftar foto saat kamar terpilih berubah.
    useEffect(() => {
        const roomId = selectedRoom?.RoomId
        if (!roomId) {
            setPhotos([])
            setOriginalPhotos([])
            return
        }

        let cancelled = false
        setPhotosLoading(true)
        setPageError('')

        getRoomPhotosApi(roomId)
            .then(data => {
                if (cancelled) return
                setPhotos(data)
                setOriginalPhotos(data.map(photo => ({ ...photo })))
            })
            .catch(error => {
                if (!cancelled) {
                    setPhotos([])
                    setOriginalPhotos([])
                    setPageError(getErrorMessage(error))
                }
            })
            .finally(() => {
                if (!cancelled) setPhotosLoading(false)
            })

        return () => {
            cancelled = true
        }
    }, [selectedRoom?.RoomId])

    // Bersihkan antrean file sementara saat berpindah kamar.
    useEffect(() => {
        setPendingPhotos(previous => {
            previous.forEach(photo => URL.revokeObjectURL(photo.preview))
            return []
        })
        setSelectedPreview(null)
        setIsDragging(false)
    }, [selectedRoom?.RoomId])

    // Cleanup URL preview saat halaman ditinggalkan.
    useEffect(() => () => {
        pendingPhotosRef.current.forEach(photo => URL.revokeObjectURL(photo.preview))
    }, [])

    const handleSelectedFiles = (files: File[]) => {
        if (!files.length) return

        const availableSlots = MAX_PHOTOS - totalPhotos - pendingPhotos.length
        if (availableSlots <= 0) {
            setPageError('Maksimal 5 foto untuk setiap kamar.')
            return
        }

        const validFiles: PendingPhoto[] = []
        for (const file of files) {
            if (!['image/jpeg', 'image/png'].includes(file.type)) {
                setPageError(`${file.name}: format harus JPG atau PNG.`)
                continue
            }
            if (file.size > MAX_FILE_SIZE) {
                setPageError(`${file.name}: ukuran maksimal 5 MB per foto.`)
                continue
            }
            if (validFiles.length >= availableSlots) {
                setPageError(`Slot foto tersisa hanya ${availableSlots}.`)
                break
            }
            validFiles.push({
                id: crypto.randomUUID(),
                file,
                preview: URL.createObjectURL(file),
            })
        }

        setPendingPhotos(previous => [...previous, ...validFiles])
        if (validFiles.length > 0) setPageError('')
    }

    const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
        const files = Array.from(event.target.files ?? [])
        event.target.value = ''
        handleSelectedFiles(files)
    }

    const handleDragOver = (event: DragEvent<HTMLButtonElement>) => {
        event.preventDefault()
        event.stopPropagation()
        if (totalPhotos + pendingPhotos.length < MAX_PHOTOS && !saving) {
            setIsDragging(true)
        }
    }

    const handleDragLeave = (event: DragEvent<HTMLButtonElement>) => {
        event.preventDefault()
        event.stopPropagation()
        setIsDragging(false)
    }

    const handleDrop = (event: DragEvent<HTMLButtonElement>) => {
        event.preventDefault()
        event.stopPropagation()
        setIsDragging(false)
        if (!saving) handleSelectedFiles(Array.from(event.dataTransfer.files))
    }

    const removePendingPhoto = (photoId: string) => {
        setPendingPhotos(previous => {
            const target = previous.find(photo => photo.id === photoId)
            if (target) URL.revokeObjectURL(target.preview)
            return previous.filter(photo => photo.id !== photoId)
        })
    }

    // Upload file ke backend melalui multipart/form-data.
    const uploadPendingPhotos = async () => {
        if (!selectedRoom || pendingPhotos.length === 0 || saving) return
        if (totalPhotos + pendingPhotos.length > MAX_PHOTOS) {
            setPageError('Jumlah foto melebihi batas maksimal 5 foto per kamar.')
            return
        }

        setSaving(true)
        setPageError('')
        setFeedback('')
        const completedIds: string[] = []
        const queue = [...pendingPhotos]

        try {
            for (const [index, pending] of queue.entries()) {
                await uploadRoomPhotoApi(selectedRoom.RoomId, pending.file, {
                    caption: '',
                    isCover: totalPhotos === 0 && index === 0,
                    sortOrder: totalPhotos + index + 1,
                })
                completedIds.push(pending.id)
            }

            await refreshPhotos(selectedRoom.RoomId)
            setFeedback(`${completedIds.length} foto berhasil diunggah.`)
        } catch (error) {
            // Foto yang sukses sebelumnya tetap dipertahankan; antrean sisanya
            // tidak dihapus sehingga dapat dicoba ulang tanpa menggandakan file.
            try {
                await refreshPhotos(selectedRoom.RoomId)
            } catch {
                // Pertahankan error upload utama.
            }
            setPageError(getErrorMessage(error))
        } finally {
            setPendingPhotos(previous => previous.filter(photo => {
                if (completedIds.includes(photo.id)) {
                    URL.revokeObjectURL(photo.preview)
                    return false
                }
                return true
            }))
            setSaving(false)
        }
    }

    const updatePhotoDraft = (photoId: string, changes: Partial<RoomPhotoApi>) => {
        setPhotos(previous => previous.map(photo =>
            photo.PhotoId === photoId ? { ...photo, ...changes } : photo,
        ))
    }

    const setCoverPhoto = (photoId: string) => {
        setPhotos(previous => previous.map(photo => ({
            ...photo,
            IsCover: photo.PhotoId === photoId,
        })))
    }

    const handleDeletePhoto = async (photo: RoomPhotoApi) => {
        if (!selectedRoom) return
        const confirmed = window.confirm('Yakin ingin menghapus foto kamar ini?')
        if (!confirmed) return

        setSaving(true)
        setPageError('')
        setFeedback('')
        try {
            await deleteRoomPhotoApi(selectedRoom.RoomId, photo.PhotoId)
            await refreshPhotos(selectedRoom.RoomId)
            setFeedback('Foto kamar berhasil dihapus.')
            if (selectedPreview === photo.PhotoId) setSelectedPreview(null)
        } catch (error) {
            setPageError(getErrorMessage(error))
        } finally {
            setSaving(false)
        }
    }

    const handleReset = () => {
        if (!selectedRoom) return
        const confirmed = window.confirm(
            'Batalkan perubahan caption, foto sampul, dan urutan yang belum disimpan?',
        )
        if (!confirmed) return
        setPhotos(originalPhotos.map(photo => ({ ...photo })))
        setFeedback('Perubahan yang belum disimpan telah dibatalkan.')
        setPageError('')
    }

    // Simpan semua perubahan metadata melalui PATCH, satu foto per request.
    const handleSave = async () => {
        if (!selectedRoom || saving) return
        if (photos.length > 0 && !photos.some(photo => photo.IsCover)) {
            setPageError('Pilih satu foto sebagai sampul sebelum menyimpan.')
            return
        }
        if (photos.filter(photo => photo.IsCover).length > 1) {
            setPageError('Hanya boleh ada satu foto sampul.')
            return
        }

        const orderedPhotos = [...photos]
            .sort((a, b) => a.SortOrder - b.SortOrder || a.CreatedAt.localeCompare(b.CreatedAt))
            .map((photo, index) => ({ ...photo, SortOrder: index + 1 }))

        setSaving(true)
        setPageError('')
        setFeedback('')
        try {
            for (const photo of orderedPhotos) {
                const original = originalPhotos.find(item => item.PhotoId === photo.PhotoId)
                if (!original) continue

                const payload: {
                    caption?: string
                    isCover?: boolean
                    sortOrder?: number
                } = {}

                const caption = (photo.Caption ?? '').slice(0, MAX_CAPTION_LENGTH)
                if (caption !== (original.Caption ?? '')) payload.caption = caption
                if (photo.IsCover !== original.IsCover) payload.isCover = photo.IsCover
                if (photo.SortOrder !== original.SortOrder) payload.sortOrder = photo.SortOrder

                if (Object.keys(payload).length > 0) {
                    await updateRoomPhotoApi(selectedRoom.RoomId, photo.PhotoId, payload)
                }
            }

            await refreshPhotos(selectedRoom.RoomId)
            setFeedback('Perubahan foto kamar berhasil disimpan.')
        } catch (error) {
            // PATCH dapat sukses sebagian. Ambil ulang kondisi terakhir dari server.
            try {
                await refreshPhotos(selectedRoom.RoomId)
            } catch {
                // Pertahankan pesan error utama.
            }
            setPageError(getErrorMessage(error))
        } finally {
            setSaving(false)
        }
    }

    const handleRefresh = async () => {
        if (!selectedRoom || saving) return
        setPhotosLoading(true)
        setPageError('')
        try {
            await refreshPhotos(selectedRoom.RoomId)
            setFeedback('Daftar foto berhasil dimuat ulang.')
        } catch (error) {
            setPageError(getErrorMessage(error))
        } finally {
            setPhotosLoading(false)
        }
    }

    if (pageLoading) {
        return (
            <OwnerLayout>
                <div className="room-photo-empty">Memuat data cabang dan kamar...</div>
            </OwnerLayout>
        )
    }

    if (!selectedRoom) {
        return (
            <OwnerLayout>
                <div className="room-photos-error">
                    <ImageIcon size={42} />
                    <h2>Kamar tidak ditemukan</h2>
                    <p>
                        Kamar tidak ditemukan pada cabang aktif. Periksa pilihan cabang
                        atau kembali ke daftar kamar.
                    </p>
                    {pageError && <p role="alert">{pageError}</p>}
                    <Link to="/owner/branches">
                        <ArrowLeft size={16} />
                        Kembali ke Cabang &amp; Kamar
                    </Link>
                </div>
            </OwnerLayout>
        )
    }

    return (
        <OwnerLayout>
            <div className="room-photos-page">
                <div className="dashboard-breadcrumb">
                    Beranda <span>›</span>
                    <Link to="/owner/branches">Cabang &amp; Kamar</Link>
                    <span>›</span>
                    <strong>Kelola Foto Kamar</strong>
                </div>

                <div className="room-photos-heading">
                    <div>
                        <h1>Kelola Foto Kamar</h1>
                        <span className="room-live-badge">● Katalog Live</span>
                    </div>
                    <Link className="room-back-button" to="/owner/branches">
                        <ArrowLeft size={17} />
                        Kembali ke Cabang &amp; Kamar
                    </Link>
                </div>

                {pageError && (
                    <div className="room-photos-error" role="alert">
                        <AlertTriangle size={17} /> {pageError}
                    </div>
                )}
                {feedback && (
                    <div className="continuation-feedback" role="status">
                        {feedback}
                        <button type="button" onClick={() => setFeedback('')} aria-label="Tutup pesan">
                            <X size={15} />
                        </button>
                    </div>
                )}

                <section className="room-summary-card">
                    <div className="room-select-area">
                        <label>PILIH UNIT<br />KAMAR AKTIF</label>
                        <div className="room-select-display">
                            <BedDouble size={20} /> {selectedRoom.RoomNo}
                        </div>
                    </div>

                    <div className="room-summary-chip">
                        <MapPin size={19} />
                        <div>
                            <span>Lokasi Cabang</span>
                            <strong>{selectedBranch?.Name ?? selectedRoom.BranchId}</strong>
                        </div>
                    </div>

                    <div className="room-summary-chip">
                        <Building2 size={19} />
                        <div>
                            <span>Tipe &amp; Luas</span>
                            <strong>{selectedRoom.RoomType} • {selectedRoom.Area} m²</strong>
                        </div>
                    </div>

                    <div className="room-summary-chip">
                        <Wallet size={19} />
                        <div>
                            <span>Harga Sewa</span>
                            <strong>{formatRupiah(Number(selectedRoom.RentPrice))}/bln</strong>
                        </div>
                    </div>

                    <div className="room-summary-chip room-slot-chip">
                        <Images size={19} />
                        <div>
                            <span>Slot Foto Terisi</span>
                            <strong>{totalPhotos} dari 5 Foto (Sisa {remainingSlots})</strong>
                        </div>
                    </div>
                </section>

                <div className="room-photos-columns">
                    <aside className="room-photos-left">
                        <section className="room-upload-card">
                            <div className="room-card-heading">
                                <h2><ImageIcon size={19} /> Unggah Foto Kamar</h2>
                                <span>Slot {totalPhotos + pendingPhotos.length} / 5</span>
                            </div>

                            <button
                                type="button"
                                className="room-dropzone"
                                onClick={() => fileInputRef.current?.click()}
                                onDragOver={handleDragOver}
                                onDragLeave={handleDragLeave}
                                onDrop={handleDrop}
                                disabled={totalPhotos + pendingPhotos.length >= MAX_PHOTOS || saving}
                                style={{
                                    borderColor: isDragging ? '#805080' : undefined,
                                    background: isDragging ? '#f3dff1' : undefined,
                                }}
                            >
                                <CloudUpload size={38} />
                                <strong>{isDragging ? 'Lepaskan foto di sini' : 'Tarik & letakkan foto kamar di sini'}</strong>
                                <span>atau klik untuk telusuri berkas dari perangkat</span>
                                <small>JPG / PNG • Maksimal 5 MB per foto</small>
                                <b><ImageIcon size={16} /> Pilih Foto</b>
                            </button>

                            <input
                                ref={fileInputRef}
                                type="file"
                                accept="image/jpeg,image/png"
                                multiple
                                hidden
                                onChange={handleFileChange}
                            />

                            {pendingPhotos.map(photo => (
                                <div className="room-pending-photo" key={photo.id}>
                                    <img src={photo.preview} alt={photo.file.name} />
                                    <div>
                                        <strong>{photo.file.name}</strong>
                                        <span>{(photo.file.size / 1024 / 1024).toFixed(2)} MB • Siap diunggah</span>
                                    </div>
                                    <button type="button" onClick={() => removePendingPhoto(photo.id)} aria-label="Hapus antrean foto">
                                        <X size={17} />
                                    </button>
                                </div>
                            ))}

                            {pendingPhotos.length > 0 && (
                                <button type="button" className="room-upload-now" onClick={() => void uploadPendingPhotos()} disabled={saving}>
                                    <CloudUpload size={16} />
                                    {saving ? 'Mengunggah...' : 'Unggah Sekarang'}
                                </button>
                            )}
                        </section>

                        <section className="room-photo-guide">
                            <h3><Lightbulb size={18} /> Panduan Foto Menarik</h3>
                            <p>
                                Gunakan pencahayaan siang hari yang terang, ambil sudut lebar
                                (wide-angle) horizontal, dan pastikan area kamar tampak higienis
                                serta rapi.
                            </p>
                        </section>
                    </aside>

                    <section className="room-photo-list-card">
                        <div className="room-photo-list-heading">
                            <div>
                                <h2><Images size={20} /> Daftar Foto Kamar Terpasang</h2>
                                <p>Atur urutan tampilan, foto sampul utama, dan deskripsi tiap sudut kamar.</p>
                            </div>
                            <div className="room-photo-list-actions">
                                <span>Urutan 1–5</span>
                                <button type="button" onClick={() => void handleRefresh()} disabled={photosLoading || saving} title="Muat ulang daftar foto" aria-label="Muat ulang daftar foto">
                                    <RefreshCw size={16} />
                                </button>
                            </div>
                        </div>

                        {photosLoading ? (
                            <div className="room-photo-empty"><RefreshCw size={30} /><strong>Memuat daftar foto...</strong></div>
                        ) : roomPhotos.length === 0 ? (
                            <div className="room-photo-empty">
                                <ImageIcon size={35} />
                                <strong>Belum ada foto kamar</strong>
                                <span>Unggah foto untuk mulai mengisi katalog kamar.</span>
                            </div>
                        ) : (
                            roomPhotos.map(photo => (
                                <article className="room-photo-item" key={photo.PhotoId}>
                                    <div className="room-photo-preview">
                                        <img
                                            src={getRoomPhotoImageUrl(selectedRoom.RoomId, photo.PhotoId)}
                                            alt={photo.Caption || 'Foto kamar'}
                                            loading="lazy"
                                        />
                                        <span className="room-photo-resolution">Foto kamar</span>
                                        {photo.IsCover && <span className="room-cover-label">★ Foto Sampul Aktif</span>}
                                    </div>

                                    <div className="room-photo-controls">
                                        <div className="room-photo-options">
                                            <label className="room-cover-option">
                                                <input
                                                    type="radio"
                                                    name="room-cover"
                                                    checked={photo.IsCover}
                                                    onChange={() => setCoverPhoto(photo.PhotoId)}
                                                    disabled={saving}
                                                />
                                                Jadikan Sampul
                                            </label>

                                            <label className="room-order-option">
                                                Urutan:
                                                <input
                                                    type="number"
                                                    min="1"
                                                    max={MAX_PHOTOS}
                                                    value={photo.SortOrder}
                                                    onChange={event => updatePhotoDraft(photo.PhotoId, {
                                                        SortOrder: Math.max(1, Math.min(MAX_PHOTOS, Number(event.target.value) || 1)),
                                                    })}
                                                    disabled={saving}
                                                />
                                            </label>

                                            <button type="button" title="Lihat foto" aria-label="Lihat foto" onClick={() => setSelectedPreview(photo.PhotoId)}>
                                                <Eye size={17} />
                                            </button>
                                            {isSuperAdmin && (
                                                <button type="button" title="Hapus foto" aria-label="Hapus foto" onClick={() => void handleDeletePhoto(photo)} disabled={saving}>
                                                    <Trash2 size={17} />
                                                </button>
                                            )}
                                        </div>

                                        <label className="room-caption-label">Keterangan Foto (Caption)</label>
                                        <textarea
                                            maxLength={MAX_CAPTION_LENGTH}
                                            value={photo.Caption ?? ''}
                                            onChange={event => updatePhotoDraft(photo.PhotoId, { Caption: event.target.value })}
                                            placeholder="Tuliskan keterangan foto kamar..."
                                            disabled={saving}
                                        />
                                        <div className="room-caption-footer">
                                            <span>Ditampilkan pada ringkasan unit detail kamar</span>
                                            <strong>{(photo.Caption ?? '').length} / 1500 karakter</strong>
                                        </div>
                                        <small className="room-photo-created">Diunggah: {formatDate(photo.CreatedAt)}</small>
                                    </div>
                                </article>
                            ))
                        )}
                    </section>
                </div>

                <div className="room-photo-sticky-actions">
                    <div className="room-sync-info">
                        <RefreshCw size={22} />
                        <div>
                            <strong>Sinkronisasi Katalog Publik</strong>
                            <span>Perubahan foto sampul, urutan, dan caption dikirim ke backend.</span>
                        </div>
                    </div>

                    <div className="room-save-actions">
                        <button type="button" className="room-reset-button" onClick={handleReset} disabled={saving || photosLoading}>
                            Reset Urutan &amp;<br />Keterangan
                        </button>
                        <button type="button" className="room-save-button" onClick={() => void handleSave()} disabled={saving || photosLoading || photos.length === 0}>
                            <Save size={18} />
                            {saving ? 'Menyimpan...' : 'Simpan Perubahan'}
                        </button>
                    </div>
                </div>

                {selectedPreview && (
                    <div className="room-preview-modal" role="dialog" aria-modal="true" aria-label="Pratinjau foto kamar" onClick={() => setSelectedPreview(null)}>
                        <button type="button" aria-label="Tutup pratinjau" onClick={() => setSelectedPreview(null)}>
                            <X size={24} />
                        </button>
                        <img
                            src={getRoomPhotoImageUrl(selectedRoom.RoomId, selectedPreview)}
                            alt="Pratinjau foto kamar"
                            onClick={event => event.stopPropagation()}
                        />
                    </div>
                )}
            </div>
        </OwnerLayout>
    )
}

export default RoomPhotosPage
