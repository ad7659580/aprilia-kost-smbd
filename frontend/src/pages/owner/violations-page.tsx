import PageBreadcrumb from '../../components/common/page-breadcrumb'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Plus, Pencil, RefreshCw } from 'lucide-react'
import OwnerLayout from '../../layouts/owner-layout'
import { getOwnerSession } from '../../utils/kost-storage'
import { getBranchesApi, type BranchApi } from '../../services/branches'
import { getResidentsApi, type ResidentApi } from '../../services/residents'
import {
    getViolationTypesApi,
    createViolationTypeApi,
    updateViolationTypeApi,
    getResidentViolationsApi,
    recordResidentViolationApi,
    updateViolationStatusApi,
    type ViolationTypeApi,
    type ResidentViolationApi,
} from '../../services/violations'

const ACTIVE_BRANCH_KEY = 'aprilia_kost_active_branch'
const ALL_BRANCHES = 'ALL'
const NOTES_MAX = 1500
const DESCRIPTION_MAX = 1000

type ViolationStatus = ResidentViolationApi['Status']

const STATUS_LABEL: Record<ViolationStatus, string> = {
    DICATAT: 'Dicatat',
    DIBAYAR: 'Dibayar',
    DIBATALKAN: 'Dibatalkan',
}

const STATUS_BADGE: Record<ViolationStatus, string> = {
    DICATAT: 'crud-badge amber',
    DIBAYAR: 'crud-badge green',
    DIBATALKAN: 'crud-badge gray',
}

interface TypeEditState {
    id: string
    name: string
    description: string
    fine: string
}

function getErrorMessage(err: unknown, fallback: string): string {
    return err instanceof Error ? err.message : fallback
}

function formatRupiah(value: number): string {
    return `Rp ${Number(value || 0).toLocaleString('id-ID')}`
}

function formatDate(value: string | null | undefined): string {
    if (!value) return '-'
    const date = new Date(value)
    if (Number.isNaN(date.getTime())) return '-'
    return date.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' })
}

function parseFine(value: string): number | null {
    const amount = Number(value)
    if (!value.trim() || !Number.isInteger(amount) || amount <= 0) return null
    return amount
}

export default function ViolationsPage() {
    const isSuperAdmin = getOwnerSession()?.role === 'super_admin'
    const [activeTab, setActiveTab] = useState<'records' | 'types'>('records')

    const [types, setTypes] = useState<ViolationTypeApi[]>([])
    const [violations, setViolations] = useState<ResidentViolationApi[]>([])
    const [branches, setBranches] = useState<BranchApi[]>([])
    const [residents, setResidents] = useState<ResidentApi[]>([])
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState('')
    const [feedback, setFeedback] = useState('')
    const [busyId, setBusyId] = useState<string | null>(null)

    // Filter cabang mengikuti pilihan "Cabang Aktif" pada layout.
    const [activeBranchCode, setActiveBranchCode] = useState(
        () => localStorage.getItem(ACTIVE_BRANCH_KEY) || ALL_BRANCHES,
    )
    const [statusFilter, setStatusFilter] = useState<'ALL' | ViolationStatus>('ALL')
    const [search, setSearch] = useState('')

    // Form jenis pelanggaran (SUPER_ADMIN)
    const [typeName, setTypeName] = useState('')
    const [typeDesc, setTypeDesc] = useState('')
    const [typeFine, setTypeFine] = useState('50000')
    const [typeErrors, setTypeErrors] = useState<Record<string, string>>({})
    const [savingType, setSavingType] = useState(false)
    const [editingType, setEditingType] = useState<TypeEditState | null>(null)
    const [editTypeError, setEditTypeError] = useState('')

    // Form catat pelanggaran penghuni (OWNER & SUPER_ADMIN)
    const [selectedResidentId, setSelectedResidentId] = useState('')
    const [selectedBranchId, setSelectedBranchId] = useState('')
    const [selectedTypeId, setSelectedTypeId] = useState('')
    const [notes, setNotes] = useState('')
    const [recordErrors, setRecordErrors] = useState<Record<string, string>>({})
    const [recording, setRecording] = useState(false)

    useEffect(() => {
        const handleBranchChange = (event: Event) => {
            const detail = (event as CustomEvent<{ branchCode?: string }>).detail
            setActiveBranchCode(detail?.branchCode || ALL_BRANCHES)
        }
        window.addEventListener('aprilia-kost-branch-change', handleBranchChange)
        return () => window.removeEventListener('aprilia-kost-branch-change', handleBranchChange)
    }, [])

    const activeBranch = branches.find((b) => b.BranchCode === activeBranchCode)
    const activeBranchId = activeBranch?.BranchId

    const loadAll = useCallback(async () => {
        setLoading(true)
        setError('')
        try {
            const [t, v, b, r] = await Promise.all([
                getViolationTypesApi(),
                getResidentViolationsApi(),
                getBranchesApi(),
                getResidentsApi({ active: true }),
            ])
            setTypes(t)
            setViolations(v)
            setBranches(b)
            setResidents(r)
        } catch (err) {
            setError(getErrorMessage(err, 'Gagal memuat data pelanggaran.'))
        } finally {
            setLoading(false)
        }
    }, [])

    useEffect(() => {
        // eslint-disable-next-line react-hooks/set-state-in-effect -- memuat data awal dari API
        void loadAll()
    }, [loadAll])

    const branchResidents = useMemo(
        () => activeBranchId ? residents.filter((r) => r.BranchId === activeBranchId) : residents,
        [residents, activeBranchId],
    )

    const filteredViolations = useMemo(() => {
        const keyword = search.trim().toLowerCase()
        return violations.filter((v) => {
            if (activeBranchId && v.BranchId !== activeBranchId) return false
            if (statusFilter !== 'ALL' && v.Status !== statusFilter) return false
            if (!keyword) return true
            return [v.ResidentName, v.ViolationTypeName, v.Notes ?? '']
                .some((text) => text.toLowerCase().includes(keyword))
        })
    }, [violations, activeBranchId, statusFilter, search])

    const outstandingFine = useMemo(
        () => filteredViolations
            .filter((v) => v.Status === 'DICATAT')
            .reduce((sum, v) => sum + Number(v.FineAmount || 0), 0),
        [filteredViolations],
    )

    const activeTypes = types.filter((t) => t.IsActive)

    const handleCreateType = async (e: React.FormEvent) => {
        e.preventDefault()
        setError('')
        setFeedback('')
        const errors: Record<string, string> = {}
        const name = typeName.trim()
        if (name.length < 2 || name.length > 100) errors.name = 'Nama pelanggaran wajib 2–100 karakter.'
        else if (types.some((t) => t.Name.toLowerCase() === name.toLowerCase())) errors.name = 'Nama pelanggaran sudah ada.'
        const fineAmount = parseFine(typeFine)
        if (fineAmount === null) errors.fine = 'Nominal denda harus bilangan bulat lebih dari Rp0.'
        if (typeDesc.trim().length > DESCRIPTION_MAX) errors.description = `Deskripsi maksimal ${DESCRIPTION_MAX} karakter.`
        setTypeErrors(errors)
        if (Object.keys(errors).length > 0 || fineAmount === null) return

        setSavingType(true)
        try {
            await createViolationTypeApi({
                name,
                description: typeDesc.trim() || null,
                fineAmount,
                isActive: true,
            })
            setTypeName('')
            setTypeDesc('')
            setTypeFine('50000')
            setFeedback('Jenis pelanggaran global berhasil ditambahkan.')
            await loadAll()
        } catch (err) {
            setError(getErrorMessage(err, 'Gagal menambahkan jenis pelanggaran.'))
        } finally {
            setSavingType(false)
        }
    }

    const handleSaveTypeEdit = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!editingType) return
        const name = editingType.name.trim()
        const fineAmount = parseFine(editingType.fine)
        if (name.length < 2 || name.length > 100) {
            setEditTypeError('Nama pelanggaran wajib 2–100 karakter.')
            return
        }
        if (fineAmount === null) {
            setEditTypeError('Nominal denda harus bilangan bulat lebih dari Rp0.')
            return
        }
        if (editingType.description.trim().length > DESCRIPTION_MAX) {
            setEditTypeError(`Deskripsi maksimal ${DESCRIPTION_MAX} karakter.`)
            return
        }

        setEditTypeError('')
        setBusyId(editingType.id)
        try {
            await updateViolationTypeApi(editingType.id, {
                name,
                description: editingType.description.trim() || null,
                fineAmount,
            })
            setEditingType(null)
            setFeedback('Jenis pelanggaran berhasil diperbarui.')
            await loadAll()
        } catch (err) {
            setEditTypeError(getErrorMessage(err, 'Gagal memperbarui jenis pelanggaran.'))
        } finally {
            setBusyId(null)
        }
    }

    const handleToggleType = async (t: ViolationTypeApi) => {
        const action = t.IsActive ? 'menonaktifkan' : 'mengaktifkan'
        if (!window.confirm(`Yakin ingin ${action} jenis pelanggaran "${t.Name}"?`)) return

        setError('')
        setFeedback('')
        setBusyId(t.ViolationTypeId)
        try {
            await updateViolationTypeApi(t.ViolationTypeId, { isActive: !t.IsActive })
            setFeedback(`Jenis pelanggaran ${t.Name} ${t.IsActive ? 'dinonaktifkan' : 'diaktifkan'}.`)
            await loadAll()
        } catch (err) {
            setError(getErrorMessage(err, 'Gagal mengubah status jenis pelanggaran.'))
        } finally {
            setBusyId(null)
        }
    }

    const handleRecordViolation = async (e: React.FormEvent) => {
        e.preventDefault()
        setError('')
        setFeedback('')
        const errors: Record<string, string> = {}
        if (!selectedResidentId) errors.resident = 'Pilih penghuni.'
        if (!selectedBranchId) errors.branch = 'Pilih cabang.'
        if (!selectedTypeId) errors.type = 'Pilih jenis pelanggaran.'
        if (notes.trim().length > NOTES_MAX) errors.notes = `Catatan maksimal ${NOTES_MAX} karakter.`
        setRecordErrors(errors)
        if (Object.keys(errors).length > 0) return

        setRecording(true)
        try {
            await recordResidentViolationApi({
                residentId: selectedResidentId,
                branchId: selectedBranchId,
                violationTypeId: selectedTypeId,
                notes: notes.trim() || null,
            })
            setNotes('')
            setSelectedResidentId('')
            setSelectedTypeId('')
            setFeedback('Pelanggaran penghuni berhasil dicatat.')
            await loadAll()
        } catch (err) {
            setError(getErrorMessage(err, 'Gagal mencatat pelanggaran penghuni.'))
        } finally {
            setRecording(false)
        }
    }

    const handleStatusChange = async (v: ResidentViolationApi, status: 'DIBAYAR' | 'DIBATALKAN') => {
        const message = status === 'DIBAYAR'
            ? `Tandai denda ${v.ResidentName} (${formatRupiah(v.FineAmount)}) sebagai dibayar?`
            : `Batalkan pelanggaran ${v.ViolationTypeName} milik ${v.ResidentName}?`
        if (!window.confirm(message)) return

        setError('')
        setFeedback('')
        setBusyId(v.ViolationId)
        try {
            await updateViolationStatusApi(v.ViolationId, { status })
            setFeedback(`Status pelanggaran diubah menjadi ${STATUS_LABEL[status]}.`)
            await loadAll()
        } catch (err) {
            setError(getErrorMessage(err, 'Gagal memperbarui status pelanggaran.'))
        } finally {
            setBusyId(null)
        }
    }

    return (
        <OwnerLayout>
            <div className="crud-page">
                <PageBreadcrumb items={['Preferensi', 'Pelanggaran & Denda']} />

                <div className="crud-header">
                    <div className="crud-header-title">
                        <div>
                            <h1>Pelanggaran & Denda</h1>
                            <p>
                                {isSuperAdmin
                                    ? 'Kelola jenis pelanggaran global, nominal denda, dan catat pelanggaran penghuni.'
                                    : 'Catat pelanggaran penghuni dan lihat jenis pelanggaran global yang berlaku.'}
                            </p>
                        </div>
                    </div>
                    <button type="button" className="crud-btn" onClick={() => void loadAll()} disabled={loading}>
                        <RefreshCw size={15} /> Muat Ulang
                    </button>
                </div>

                {error && (
                    <div className="crud-alert error" role="alert">
                        <span>{error}</span>
                        <button type="button" onClick={() => setError('')} aria-label="Tutup pesan">×</button>
                    </div>
                )}
                {feedback && (
                    <div className="crud-alert success" role="status">
                        <span>{feedback}</span>
                        <button type="button" onClick={() => setFeedback('')} aria-label="Tutup pesan">×</button>
                    </div>
                )}

                <div className="crud-tabs">
                    <button
                        type="button"
                        className={activeTab === 'records' ? 'crud-tab active' : 'crud-tab'}
                        onClick={() => setActiveTab('records')}
                    >
                        Riwayat Pelanggaran Penghuni
                    </button>
                    <button
                        type="button"
                        className={activeTab === 'types' ? 'crud-tab active' : 'crud-tab'}
                        onClick={() => setActiveTab('types')}
                    >
                        Jenis Pelanggaran & Denda Global
                    </button>
                </div>

                {loading ? (
                    <div className="crud-table-wrap"><p className="crud-empty">Memuat data...</p></div>
                ) : activeTab === 'records' ? (
                    <>
                        <form className="crud-card crud-form" onSubmit={handleRecordViolation} noValidate>
                            <p className="crud-card-title"><Plus size={16} /> Catat Pelanggaran Penghuni</p>
                            {activeTypes.length === 0 && (
                                <div className="crud-alert info">
                                    Belum ada jenis pelanggaran aktif. {isSuperAdmin
                                        ? 'Tambahkan terlebih dahulu pada tab Jenis Pelanggaran.'
                                        : 'Hubungi Owner untuk menambahkan jenis pelanggaran.'}
                                </div>
                            )}
                            <div className="crud-form-grid">
                                <div className="crud-field">
                                    <label htmlFor="violation-resident">Penghuni</label>
                                    <select
                                        id="violation-resident"
                                        className="crud-input"
                                        value={selectedResidentId}
                                        onChange={(e) => {
                                            const rId = e.target.value
                                            setSelectedResidentId(rId)
                                            const found = residents.find((r) => r.ResidentId === rId)
                                            if (found?.BranchId) setSelectedBranchId(found.BranchId)
                                        }}
                                    >
                                        <option value="">
                                            {branchResidents.length === 0 ? '-- Tidak ada penghuni aktif --' : '-- Pilih Penghuni --'}
                                        </option>
                                        {branchResidents.map((r) => (
                                            <option key={r.ResidentId} value={r.ResidentId}>
                                                {r.FullName} ({r.RoomNo || '-'})
                                            </option>
                                        ))}
                                    </select>
                                    {recordErrors.resident && <small>{recordErrors.resident}</small>}
                                </div>

                                <div className="crud-field">
                                    <label htmlFor="violation-branch">Cabang</label>
                                    <select
                                        id="violation-branch"
                                        className="crud-input"
                                        value={selectedBranchId}
                                        onChange={(e) => setSelectedBranchId(e.target.value)}
                                    >
                                        <option value="">-- Pilih Cabang --</option>
                                        {branches.map((b) => (
                                            <option key={b.BranchId} value={b.BranchId}>
                                                {b.Name}
                                            </option>
                                        ))}
                                    </select>
                                    {recordErrors.branch && <small>{recordErrors.branch}</small>}
                                </div>

                                <div className="crud-field">
                                    <label htmlFor="violation-type">Jenis Pelanggaran</label>
                                    <select
                                        id="violation-type"
                                        className="crud-input"
                                        value={selectedTypeId}
                                        onChange={(e) => setSelectedTypeId(e.target.value)}
                                    >
                                        <option value="">-- Pilih Jenis Pelanggaran --</option>
                                        {activeTypes.map((t) => (
                                            <option key={t.ViolationTypeId} value={t.ViolationTypeId}>
                                                {t.Name} ({formatRupiah(t.FineAmount)})
                                            </option>
                                        ))}
                                    </select>
                                    {recordErrors.type && <small>{recordErrors.type}</small>}
                                </div>
                            </div>
                            <div className="crud-field">
                                <label htmlFor="violation-notes">Catatan (opsional)</label>
                                <input
                                    id="violation-notes"
                                    className="crud-input"
                                    type="text"
                                    placeholder="Contoh: pulang melewati jam malam"
                                    value={notes}
                                    maxLength={NOTES_MAX}
                                    onChange={(e) => setNotes(e.target.value)}
                                />
                                {recordErrors.notes && <small>{recordErrors.notes}</small>}
                            </div>
                            <div className="crud-actions">
                                <button
                                    type="submit"
                                    className="crud-btn primary block-mobile"
                                    disabled={recording || activeTypes.length === 0}
                                >
                                    {recording ? 'Menyimpan...' : 'Catat Pelanggaran'}
                                </button>
                            </div>
                        </form>

                        <div className="crud-toolbar">
                            <input
                                className="crud-input"
                                type="search"
                                placeholder="Cari penghuni, pelanggaran, catatan"
                                value={search}
                                onChange={(e) => setSearch(e.target.value)}
                                aria-label="Cari pelanggaran"
                            />
                            <select
                                className="crud-input"
                                value={statusFilter}
                                onChange={(e) => setStatusFilter(e.target.value as 'ALL' | ViolationStatus)}
                                aria-label="Filter status"
                            >
                                <option value="ALL">Semua Status</option>
                                <option value="DICATAT">Dicatat (belum dibayar)</option>
                                <option value="DIBAYAR">Dibayar</option>
                                <option value="DIBATALKAN">Dibatalkan</option>
                            </select>
                            <span style={{ color: '#66536a', fontSize: '13px' }}>
                                Cabang: <strong>{activeBranch?.Name || 'Semua Cabang'}</strong> · Denda belum dibayar:{' '}
                                <strong>{formatRupiah(outstandingFine)}</strong>
                            </span>
                        </div>

                        <div className="crud-table-wrap">
                            {filteredViolations.length === 0 ? (
                                <p className="crud-empty">
                                    {violations.length === 0
                                        ? 'Belum ada pelanggaran penghuni yang tercatat.'
                                        : 'Tidak ada pelanggaran yang cocok dengan cabang/filter yang dipilih.'}
                                </p>
                            ) : (
                                <table className="crud-table">
                                    <thead>
                                        <tr>
                                            <th>Tanggal</th>
                                            <th>Penghuni</th>
                                            <th>Cabang</th>
                                            <th>Pelanggaran</th>
                                            <th>Denda</th>
                                            <th>Catatan</th>
                                            <th>Status</th>
                                            <th>Aksi</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {filteredViolations.map((v) => (
                                            <tr key={v.ViolationId}>
                                                <td>{formatDate(v.OccurredAt)}</td>
                                                <td style={{ fontWeight: 600 }}>{v.ResidentName}</td>
                                                <td>{v.BranchName}</td>
                                                <td>{v.ViolationTypeName}</td>
                                                <td style={{ whiteSpace: 'nowrap' }}>{formatRupiah(v.FineAmount)}</td>
                                                <td style={{ color: '#66536a' }}>{v.Notes || '-'}</td>
                                                <td><span className={STATUS_BADGE[v.Status]}>{STATUS_LABEL[v.Status]}</span></td>
                                                <td>
                                                    {v.Status === 'DICATAT' ? (
                                                        <div className="crud-actions">
                                                            <button
                                                                type="button"
                                                                className="crud-btn small"
                                                                disabled={busyId === v.ViolationId}
                                                                onClick={() => void handleStatusChange(v, 'DIBAYAR')}
                                                            >
                                                                Tandai Dibayar
                                                            </button>
                                                            <button
                                                                type="button"
                                                                className="crud-btn small danger"
                                                                disabled={busyId === v.ViolationId}
                                                                onClick={() => void handleStatusChange(v, 'DIBATALKAN')}
                                                            >
                                                                Batalkan
                                                            </button>
                                                        </div>
                                                    ) : (
                                                        <span style={{ color: '#a397a5' }}>-</span>
                                                    )}
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            )}
                        </div>
                    </>
                ) : (
                    <>
                        {isSuperAdmin && (
                            <form className="crud-card crud-form" onSubmit={handleCreateType} noValidate>
                                <p className="crud-card-title"><Plus size={16} /> Tambah Jenis Pelanggaran & Denda Global</p>
                                <div className="crud-form-grid">
                                    <div className="crud-field">
                                        <label htmlFor="type-name">Nama Pelanggaran</label>
                                        <input
                                            id="type-name"
                                            className="crud-input"
                                            type="text"
                                            value={typeName}
                                            maxLength={100}
                                            onChange={(e) => setTypeName(e.target.value)}
                                        />
                                        {typeErrors.name && <small>{typeErrors.name}</small>}
                                    </div>
                                    <div className="crud-field">
                                        <label htmlFor="type-fine">Nominal Denda (Rp)</label>
                                        <input
                                            id="type-fine"
                                            className="crud-input"
                                            type="number"
                                            min={1}
                                            step={1}
                                            value={typeFine}
                                            onChange={(e) => setTypeFine(e.target.value)}
                                        />
                                        {typeErrors.fine && <small>{typeErrors.fine}</small>}
                                    </div>
                                    <div className="crud-field">
                                        <label htmlFor="type-desc">Deskripsi (opsional)</label>
                                        <input
                                            id="type-desc"
                                            className="crud-input"
                                            type="text"
                                            value={typeDesc}
                                            maxLength={DESCRIPTION_MAX}
                                            onChange={(e) => setTypeDesc(e.target.value)}
                                        />
                                        {typeErrors.description && <small>{typeErrors.description}</small>}
                                    </div>
                                </div>
                                <div className="crud-actions">
                                    <button type="submit" className="crud-btn primary block-mobile" disabled={savingType}>
                                        {savingType ? 'Menyimpan...' : 'Simpan Jenis Pelanggaran'}
                                    </button>
                                </div>
                            </form>
                        )}

                        <div className="crud-table-wrap">
                            {types.length === 0 ? (
                                <p className="crud-empty">Belum ada jenis pelanggaran.</p>
                            ) : (
                                <table className="crud-table">
                                    <thead>
                                        <tr>
                                            <th>Nama</th>
                                            <th>Deskripsi</th>
                                            <th>Nominal Denda</th>
                                            <th>Status</th>
                                            {isSuperAdmin && <th>Aksi</th>}
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {types.map((t) => (
                                            <tr key={t.ViolationTypeId}>
                                                <td style={{ fontWeight: 600 }}>{t.Name}</td>
                                                <td style={{ color: '#66536a' }}>{t.Description || '-'}</td>
                                                <td style={{ whiteSpace: 'nowrap' }}>{formatRupiah(t.FineAmount)}</td>
                                                <td>
                                                    <span className={t.IsActive ? 'crud-badge green' : 'crud-badge red'}>
                                                        {t.IsActive ? 'Aktif' : 'Nonaktif'}
                                                    </span>
                                                </td>
                                                {isSuperAdmin && (
                                                    <td>
                                                        <div className="crud-actions">
                                                            <button
                                                                type="button"
                                                                className="crud-btn small"
                                                                disabled={busyId === t.ViolationTypeId}
                                                                onClick={() => {
                                                                    setEditTypeError('')
                                                                    setEditingType({
                                                                        id: t.ViolationTypeId,
                                                                        name: t.Name,
                                                                        description: t.Description || '',
                                                                        fine: String(t.FineAmount),
                                                                    })
                                                                }}
                                                            >
                                                                <Pencil size={13} /> Ubah
                                                            </button>
                                                            <button
                                                                type="button"
                                                                className={t.IsActive ? 'crud-btn small danger' : 'crud-btn small'}
                                                                disabled={busyId === t.ViolationTypeId}
                                                                onClick={() => void handleToggleType(t)}
                                                            >
                                                                {t.IsActive ? 'Nonaktifkan' : 'Aktifkan'}
                                                            </button>
                                                        </div>
                                                    </td>
                                                )}
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            )}
                        </div>
                    </>
                )}

                <p style={{ marginTop: '10px', color: '#756679', fontSize: '12px' }}>
                    Data tidak dihapus permanen: jenis pelanggaran dinonaktifkan dan catatan pelanggaran dibatalkan
                    agar riwayat denda tetap tersimpan (backend tidak menyediakan endpoint hapus).
                </p>

                {editingType && (
                    <div className="crud-modal-backdrop" onClick={() => setEditingType(null)}>
                        <form
                            className="crud-modal crud-form"
                            onClick={(e) => e.stopPropagation()}
                            onSubmit={handleSaveTypeEdit}
                            noValidate
                        >
                            <h2>Ubah Jenis Pelanggaran</h2>
                            {editTypeError && <div className="crud-alert error">{editTypeError}</div>}
                            <div className="crud-field">
                                <label htmlFor="edit-type-name">Nama Pelanggaran</label>
                                <input
                                    id="edit-type-name"
                                    className="crud-input"
                                    value={editingType.name}
                                    maxLength={100}
                                    onChange={(e) => setEditingType({ ...editingType, name: e.target.value })}
                                />
                            </div>
                            <div className="crud-field">
                                <label htmlFor="edit-type-fine">Nominal Denda (Rp)</label>
                                <input
                                    id="edit-type-fine"
                                    className="crud-input"
                                    type="number"
                                    min={1}
                                    step={1}
                                    value={editingType.fine}
                                    onChange={(e) => setEditingType({ ...editingType, fine: e.target.value })}
                                />
                            </div>
                            <div className="crud-field">
                                <label htmlFor="edit-type-desc">Deskripsi (opsional)</label>
                                <textarea
                                    id="edit-type-desc"
                                    className="crud-input"
                                    rows={3}
                                    value={editingType.description}
                                    maxLength={DESCRIPTION_MAX}
                                    onChange={(e) => setEditingType({ ...editingType, description: e.target.value })}
                                />
                            </div>
                            <div className="crud-actions" style={{ justifyContent: 'flex-end' }}>
                                <button type="button" className="crud-btn" onClick={() => setEditingType(null)}>
                                    Batal
                                </button>
                                <button type="submit" className="crud-btn primary" disabled={busyId === editingType.id}>
                                    {busyId === editingType.id ? 'Menyimpan...' : 'Simpan Perubahan'}
                                </button>
                            </div>
                        </form>
                    </div>
                )}
            </div>
        </OwnerLayout>
    )
}
