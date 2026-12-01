import { useEffect, useMemo, useState, type FormEvent } from 'react'
import {
    ArrowLeft,
    BedDouble,
    Building2,
    Plus,
    Pencil,
    Wrench,
    AlertTriangle,
    X,
} from 'lucide-react'
import { useNavigate, useParams } from 'react-router-dom'
import OwnerLayout from '../../layouts/owner-layout'
import { getBranchesApi, type BranchApi } from '../../services/branches'
import { getRoomsApi, type RoomApi } from '../../services/rooms'
import {
    createRoomFacilityApi,
    createRoomServiceApi,
    getRoomFacilitiesApi,
    getRoomServicesApi,
    updateRoomFacilityApi,
    updateRoomServiceApi,
    type RoomFacilityApi,
    type RoomServiceApi,
} from '../../services/facilities'

const ACTIVE_BRANCH_KEY = 'aprilia_kost_active_branch'
const ALL_BRANCHES = 'ALL'

type FacilityForm = {
    name: string
    quantity: string
    condition: string
}

type ServiceForm = {
    date: string
    description: string
    cost: string
    status: 'DALAM_PERBAIKAN' | 'SELESAI'
    note: string
}

const emptyFacilityForm: FacilityForm = {
    name: '',
    quantity: '1',
    condition: 'BAIK',
}

const todayLocal = () => {
    const date = new Date()
    const year = date.getFullYear()
    const month = String(date.getMonth() + 1).padStart(2, '0')
    const day = String(date.getDate()).padStart(2, '0')
    return `${year}-${month}-${day}`
}

const emptyServiceForm = (): ServiceForm => ({
    date: todayLocal(),
    description: '',
    cost: '0',
    status: 'DALAM_PERBAIKAN',
    note: '',
})

const formatRupiah = (value: number) =>
    new Intl.NumberFormat('id-ID', {
        style: 'currency',
        currency: 'IDR',
        maximumFractionDigits: 0,
    }).format(Number(value) || 0)

const formatDate = (value: string) => {
    if (!value) return '-'
    const dateOnly = value.slice(0, 10)
    const [year, month, day] = dateOnly.split('-').map(Number)
    if (!year || !month || !day) return '-'
    return new Date(year, month - 1, day).toLocaleDateString('id-ID', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
    })
}

const getErrorMessage = (error: unknown) =>
    error instanceof Error ? error.message : 'Terjadi kesalahan saat menghubungi server.'

function FacilitiesPage() {
    const navigate = useNavigate()
    const { id } = useParams()

    const [branches, setBranches] = useState<BranchApi[]>([])
    const [rooms, setRooms] = useState<RoomApi[]>([])
    const [facilities, setFacilities] = useState<RoomFacilityApi[]>([])
    const [services, setServices] = useState<RoomServiceApi[]>([])

    const [activeBranchCode, setActiveBranchCode] = useState(
        () => localStorage.getItem(ACTIVE_BRANCH_KEY) || ALL_BRANCHES,
    )
    const [loadingMaster, setLoadingMaster] = useState(true)
    const [loadingRecords, setLoadingRecords] = useState(false)
    const [savingFacility, setSavingFacility] = useState(false)
    const [savingService, setSavingService] = useState(false)
    const [pageError, setPageError] = useState('')
    const [formError, setFormError] = useState('')
    const [feedback, setFeedback] = useState('')

    const [showFacilityForm, setShowFacilityForm] = useState(false)
    const [showServiceForm, setShowServiceForm] = useState(false)
    const [editingFacilityId, setEditingFacilityId] = useState<string | null>(null)
    const [editingServiceId, setEditingServiceId] = useState<string | null>(null)
    const [facilityForm, setFacilityForm] = useState<FacilityForm>(emptyFacilityForm)
    const [serviceForm, setServiceForm] = useState<ServiceForm>(emptyServiceForm())

    useEffect(() => {
        let cancelled = false

        const loadMasterData = async () => {
            setLoadingMaster(true)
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
                if (!cancelled) setLoadingMaster(false)
            }
        }

        void loadMasterData()
        return () => {
            cancelled = true
        }
    }, [])

    useEffect(() => {
        const handleBranchChange = (event: Event) => {
            const customEvent = event as CustomEvent<{ branchCode?: string }>
            setActiveBranchCode(
                customEvent.detail?.branchCode ||
                localStorage.getItem(ACTIVE_BRANCH_KEY) ||
                ALL_BRANCHES,
            )
            setFeedback('')
            setPageError('')
        }

        const handleStorageChange = (event: StorageEvent) => {
            if (event.key === ACTIVE_BRANCH_KEY || event.key === null) {
                setActiveBranchCode(
                    localStorage.getItem(ACTIVE_BRANCH_KEY) || ALL_BRANCHES,
                )
            }
        }

        window.addEventListener('aprilia-kost-branch-change', handleBranchChange)
        window.addEventListener('storage', handleStorageChange)
        return () => {
            window.removeEventListener('aprilia-kost-branch-change', handleBranchChange)
            window.removeEventListener('storage', handleStorageChange)
        }
    }, [])

    const visibleRooms = useMemo(() => {
        if (activeBranchCode === ALL_BRANCHES) return rooms
        const branchId = branches.find(
            branch => branch.BranchCode === activeBranchCode,
        )?.BranchId
        return branchId ? rooms.filter(room => room.BranchId === branchId) : []
    }, [rooms, branches, activeBranchCode])

    const selectedRoom = useMemo(() => {
        if (!id) return undefined
        const [branchCode, ...roomParts] = id.split('__')
        const roomNo = roomParts.join('__')
        const branch = branches.find(item => item.BranchCode === branchCode)
        if (!branch || !roomNo) return undefined
        if (activeBranchCode !== ALL_BRANCHES && branchCode !== activeBranchCode) {
            return undefined
        }
        return rooms.find(
            room => room.BranchId === branch.BranchId && room.RoomNo === roomNo,
        )
    }, [rooms, branches, id, activeBranchCode])

    const selectedBranch = selectedRoom
        ? branches.find(branch => branch.BranchId === selectedRoom.BranchId)
        : undefined

    useEffect(() => {
        const roomId = selectedRoom?.RoomId
        if (!roomId) {
            setFacilities([])
            setServices([])
            return
        }

        let cancelled = false
        setLoadingRecords(true)
        setPageError('')
        Promise.all([
            getRoomFacilitiesApi(roomId),
            getRoomServicesApi(roomId),
        ])
            .then(([facilityData, serviceData]) => {
                if (cancelled) return
                setFacilities(facilityData)
                setServices(serviceData)
            })
            .catch(error => {
                if (!cancelled) setPageError(getErrorMessage(error))
            })
            .finally(() => {
                if (!cancelled) setLoadingRecords(false)
            })

        return () => {
            cancelled = true
        }
    }, [selectedRoom?.RoomId])

    const roomServices = useMemo(
        () => [...services].sort((a, b) => b.ServiceDate.localeCompare(a.ServiceDate)),
        [services],
    )

    const handleBack = () => navigate('/owner/facilities')

    const openFacilityForm = (facility?: RoomFacilityApi) => {
        setFormError('')
        setFeedback('')
        if (facility) {
            setEditingFacilityId(facility.FacilityId)
            setFacilityForm({
                name: facility.FacilityType,
                quantity: String(facility.Quantity),
                condition: facility.Condition,
            })
        } else {
            setEditingFacilityId(null)
            setFacilityForm(emptyFacilityForm)
        }
        setShowFacilityForm(true)
    }

    const closeFacilityForm = () => {
        if (savingFacility) return
        setShowFacilityForm(false)
        setEditingFacilityId(null)
        setFacilityForm(emptyFacilityForm)
        setFormError('')
    }

    const handleSaveFacility = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault()
        const roomId = selectedRoom?.RoomId
        const quantity = Number(facilityForm.quantity)

        if (!roomId) return
        if (!facilityForm.name.trim()) {
            setFormError('Nama fasilitas wajib diisi.')
            return
        }
        if (!Number.isInteger(quantity) || quantity < 1) {
            setFormError('Jumlah fasilitas harus berupa bilangan bulat minimal 1.')
            return
        }

        setSavingFacility(true)
        setFormError('')
        setPageError('')
        try {
            const payload = {
                facilityType: facilityForm.name.trim(),
                quantity,
                condition: facilityForm.condition,
            }
            const saved = editingFacilityId
                ? await updateRoomFacilityApi(roomId, editingFacilityId, payload)
                : await createRoomFacilityApi(roomId, payload)

            setFacilities(current => editingFacilityId
                ? current.map(item => item.FacilityId === saved.FacilityId ? saved : item)
                : [...current, saved].sort((a, b) => a.FacilityType.localeCompare(b.FacilityType)),
            )
            setShowFacilityForm(false)
            setEditingFacilityId(null)
            setFacilityForm(emptyFacilityForm)
            setFeedback(editingFacilityId ? 'Fasilitas berhasil diperbarui.' : 'Fasilitas berhasil ditambahkan.')
        } catch (error) {
            setFormError(getErrorMessage(error))
        } finally {
            setSavingFacility(false)
        }
    }

    const openServiceForm = (service?: RoomServiceApi) => {
        setFormError('')
        setFeedback('')
        if (service) {
            setEditingServiceId(service.ServiceId)
            setServiceForm({
                date: service.ServiceDate.slice(0, 10),
                description: service.Description,
                cost: String(service.Cost),
                status: service.Status,
                note: service.Note || '',
            })
        } else {
            setEditingServiceId(null)
            setServiceForm(emptyServiceForm())
        }
        setShowServiceForm(true)
    }

    const closeServiceForm = () => {
        if (savingService) return
        setShowServiceForm(false)
        setEditingServiceId(null)
        setServiceForm(emptyServiceForm())
        setFormError('')
    }

    const handleSaveService = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault()
        const roomId = selectedRoom?.RoomId
        const cost = Number(serviceForm.cost)

        if (!roomId) return
        if (!serviceForm.date || !serviceForm.description.trim()) {
            setFormError('Tanggal dan deskripsi servis wajib diisi.')
            return
        }
        if (!Number.isInteger(cost) || cost < 0) {
            setFormError('Biaya servis harus berupa bilangan bulat minimal 0.')
            return
        }

        setSavingService(true)
        setFormError('')
        setPageError('')
        try {
            const payload = {
                serviceDate: serviceForm.date,
                description: serviceForm.description.trim(),
                cost,
                status: serviceForm.status,
                note: serviceForm.note.trim() || null,
            }
            const saved = editingServiceId
                ? await updateRoomServiceApi(editingServiceId, payload)
                : await createRoomServiceApi(roomId, payload)

            setServices(current => editingServiceId
                ? current.map(item => item.ServiceId === saved.ServiceId ? saved : item)
                : [...current, saved].sort((a, b) => b.ServiceDate.localeCompare(a.ServiceDate)),
            )
            setShowServiceForm(false)
            setEditingServiceId(null)
            setServiceForm(emptyServiceForm())
            setFeedback(editingServiceId ? 'Riwayat servis berhasil diperbarui.' : 'Riwayat servis berhasil ditambahkan.')
        } catch (error) {
            setFormError(getErrorMessage(error))
        } finally {
            setSavingService(false)
        }
    }

    return (
        <OwnerLayout>
            <div className="facilities-page">
                <div className="dashboard-breadcrumb">
                    Beranda <span>›</span> <strong>Fasilitas &amp; Servis</strong>
                </div>

                {pageError && (
                    <div className="facilities-error" role="alert">
                        <AlertTriangle size={16} /> {pageError}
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

                {!id ? (
                    <>
                        <div className="dashboard-heading">
                            <div>
                                <h1>Fasilitas &amp; Servis</h1>
                                <p>Pilih kamar untuk mengelola fasilitas dan riwayat servis.</p>
                            </div>
                        </div>

                        {loadingMaster ? (
                            <div className="facilities-empty">Memuat daftar cabang dan kamar...</div>
                        ) : visibleRooms.length === 0 ? (
                            <div className="facilities-empty">
                                <BedDouble size={36} />
                                <h3>Belum Ada Data Kamar</h3>
                                <p>Tidak ada kamar pada cabang yang sedang dipilih.</p>
                            </div>
                        ) : (
                            <div className="facilities-room-grid">
                                {visibleRooms.map(room => {
                                    const branchCode = branches.find(
                                        branch => branch.BranchId === room.BranchId,
                                    )?.BranchCode
                                    const roomKey = `${branchCode || room.BranchId}__${room.RoomNo}`
                                    return (
                                        <button
                                            type="button"
                                            className="facilities-room-card"
                                            key={room.RoomId}
                                            onClick={() => navigate(
                                                `/owner/rooms/${encodeURIComponent(roomKey)}/maintenance`,
                                            )}
                                        >
                                            <div className="facilities-room-icon">
                                                <BedDouble size={24} />
                                            </div>
                                            <div className="facilities-room-info">
                                                <h3>Kamar {room.RoomNo}</h3>
                                                <p><Building2 size={14} /> {room.BranchName}</p>
                                                <span>{room.RoomType} · {room.Area} m²</span>
                                            </div>
                                            <div className="facilities-room-footer">
                                                <span>Kelola fasilitas &amp; servis</span>
                                                <span className={`facilities-status status-${room.OccupancyStatus.toLowerCase()}`}>
                                                    {room.OccupancyStatus}
                                                </span>
                                            </div>
                                        </button>
                                    )
                                })}
                            </div>
                        )}
                    </>
                ) : loadingMaster ? (
                    <div className="facilities-empty">Memuat data kamar...</div>
                ) : !selectedRoom ? (
                    <div className="facilities-empty">
                        <h3>Kamar Tidak Ditemukan</h3>
                        <p>Kamar tidak tersedia pada cabang aktif atau alamat halaman tidak valid.</p>
                        <button type="button" onClick={handleBack}>Kembali ke Daftar Kamar</button>
                    </div>
                ) : (
                    <>
                        <button type="button" className="facilities-back-button" onClick={handleBack}>
                            <ArrowLeft size={17} /> Kembali ke Daftar Kamar
                        </button>

                        <div className="dashboard-heading facilities-detail-heading">
                            <div>
                                <h1>Fasilitas &amp; Servis Kamar {selectedRoom.RoomNo}</h1>
                                <p>{selectedBranch?.Name || selectedRoom.BranchName} · {selectedRoom.RoomType}</p>
                            </div>
                        </div>

                        {loadingRecords ? (
                            <div className="facilities-empty">Memuat data fasilitas dan riwayat servis...</div>
                        ) : (
                            <>
                                <section className="facilities-section">
                                    <div className="facilities-section-heading">
                                        <div>
                                            <h2><BedDouble size={20} /> Daftar Fasilitas</h2>
                                            <p>Kelola nama, jumlah, dan kondisi fasilitas kamar.</p>
                                        </div>
                                        <button type="button" className="facilities-primary-button" onClick={() => openFacilityForm()}>
                                            <Plus size={17} /> Tambah Fasilitas
                                        </button>
                                    </div>

                                    {showFacilityForm && (
                                        <form className="facilities-form" onSubmit={handleSaveFacility}>
                                            <h3>{editingFacilityId ? 'Edit Fasilitas' : 'Tambah Fasilitas'}</h3>
                                            <label htmlFor="facility-name">Nama Fasilitas</label>
                                            <input
                                                id="facility-name"
                                                value={facilityForm.name}
                                                onChange={event => setFacilityForm(current => ({ ...current, name: event.target.value }))}
                                                placeholder="Contoh: AC, Kasur, Lemari"
                                                maxLength={100}
                                                required
                                            />
                                            <label htmlFor="facility-quantity">Jumlah</label>
                                            <input
                                                id="facility-quantity"
                                                type="number"
                                                min="1"
                                                step="1"
                                                value={facilityForm.quantity}
                                                onChange={event => setFacilityForm(current => ({ ...current, quantity: event.target.value }))}
                                                required
                                            />
                                            <label htmlFor="facility-condition">Kondisi</label>
                                            <select
                                                id="facility-condition"
                                                value={facilityForm.condition}
                                                onChange={event => setFacilityForm(current => ({ ...current, condition: event.target.value }))}
                                            >
                                                <option value="BAIK">Baik</option>
                                                <option value="RUSAK">Rusak</option>
                                                <option value="PERLU_PERBAIKAN">Perlu Perbaikan</option>
                                            </select>
                                            {formError && <p className="facilities-error" role="alert">{formError}</p>}
                                            <div className="facilities-form-actions">
                                                <button type="button" onClick={closeFacilityForm}>Batal</button>
                                                <button type="submit" className="facilities-primary-button" disabled={savingFacility}>
                                                    {savingFacility ? 'Menyimpan...' : 'Simpan Fasilitas'}
                                                </button>
                                            </div>
                                        </form>
                                    )}

                                    <div className="facilities-table-wrapper">
                                        <table className="facilities-table">
                                            <thead>
                                                <tr><th>No.</th><th>Nama Fasilitas</th><th>Jumlah</th><th>Kondisi</th><th>Aksi</th></tr>
                                            </thead>
                                            <tbody>
                                                {facilities.length === 0 ? (
                                                    <tr><td colSpan={5} className="facilities-table-empty">Belum ada fasilitas untuk kamar ini.</td></tr>
                                                ) : facilities.map((item, index) => (
                                                    <tr key={item.FacilityId}>
                                                        <td>{index + 1}</td>
                                                        <td>{item.FacilityType}</td>
                                                        <td>{item.Quantity}</td>
                                                        <td><span className={`facilities-condition condition-${item.Condition.toLowerCase()}`}>{item.Condition.replaceAll('_', ' ')}</span></td>
                                                        <td>
                                                            <div className="facilities-action-buttons">
                                                                <button type="button" onClick={() => openFacilityForm(item)}>
                                                                    <Pencil size={15} /> Edit
                                                                </button>
                                                            </div>
                                                        </td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>
                                </section>

                                <section className="facilities-section">
                                    <div className="facilities-section-heading">
                                        <div>
                                            <h2><Wrench size={20} /> Riwayat Servis</h2>
                                            <p>Catatan perawatan dan perbaikan kamar.</p>
                                        </div>
                                        <button type="button" className="facilities-primary-button" onClick={() => openServiceForm()}>
                                            <Plus size={17} /> Tambah Riwayat Servis
                                        </button>
                                    </div>

                                    {showServiceForm && (
                                        <form className="facilities-form" onSubmit={handleSaveService}>
                                            <h3>{editingServiceId ? 'Edit Riwayat Servis' : 'Tambah Riwayat Servis'}</h3>
                                            <label htmlFor="service-date">Tanggal Servis</label>
                                            <input id="service-date" type="date" value={serviceForm.date} onChange={event => setServiceForm(current => ({ ...current, date: event.target.value }))} required />
                                            <label htmlFor="service-description">Jenis / Deskripsi Servis</label>
                                            <input id="service-description" value={serviceForm.description} onChange={event => setServiceForm(current => ({ ...current, description: event.target.value }))} placeholder="Contoh: Perbaikan AC" required />
                                            <label htmlFor="service-cost">Biaya Servis (Rp)</label>
                                            <input id="service-cost" type="number" min="0" step="1" value={serviceForm.cost} onChange={event => setServiceForm(current => ({ ...current, cost: event.target.value }))} required />
                                            <label htmlFor="service-status">Status</label>
                                            <select id="service-status" value={serviceForm.status} onChange={event => setServiceForm(current => ({ ...current, status: event.target.value as ServiceForm['status'] }))}>
                                                <option value="DALAM_PERBAIKAN">Dalam Perbaikan</option>
                                                <option value="SELESAI">Selesai</option>
                                            </select>
                                            <label htmlFor="service-note">Catatan</label>
                                            <textarea id="service-note" rows={3} value={serviceForm.note} onChange={event => setServiceForm(current => ({ ...current, note: event.target.value }))} placeholder="Keterangan tambahan..." />
                                            {formError && <p className="facilities-error" role="alert">{formError}</p>}
                                            <div className="facilities-form-actions">
                                                <button type="button" onClick={closeServiceForm}>Batal</button>
                                                <button type="submit" className="facilities-primary-button" disabled={savingService}>
                                                    {savingService ? 'Menyimpan...' : 'Simpan Riwayat'}
                                                </button>
                                            </div>
                                        </form>
                                    )}

                                    <div className="facilities-table-wrapper">
                                        <table className="facilities-table">
                                            <thead>
                                                <tr><th>No.</th><th>Tanggal</th><th>Jenis Servis</th><th>Biaya</th><th>Status</th><th>Catatan</th><th>Aksi</th></tr>
                                            </thead>
                                            <tbody>
                                                {roomServices.length === 0 ? (
                                                    <tr><td colSpan={7} className="facilities-table-empty">Belum ada riwayat servis.</td></tr>
                                                ) : roomServices.map((item, index) => (
                                                    <tr key={item.ServiceId}>
                                                        <td>{index + 1}</td>
                                                        <td>{formatDate(item.ServiceDate)}</td>
                                                        <td>{item.Description}</td>
                                                        <td>{formatRupiah(item.Cost)}</td>
                                                        <td><span className={`facilities-condition condition-${item.Status.toLowerCase()}`}>{item.Status.replaceAll('_', ' ')}</span></td>
                                                        <td>{item.Note || '-'}</td>
                                                        <td>
                                                            <div className="facilities-action-buttons">
                                                                <button type="button" onClick={() => openServiceForm(item)}>
                                                                    <Pencil size={15} /> Edit
                                                                </button>
                                                            </div>
                                                        </td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>
                                </section>
                            </>
                        )}
                    </>
                )}
            </div>
        </OwnerLayout>
    )
}

export default FacilitiesPage
