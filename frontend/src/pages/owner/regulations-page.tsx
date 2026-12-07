import PageBreadcrumb from '../../components/common/page-breadcrumb'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Plus, CheckCircle2, XCircle, Pencil, RefreshCw } from 'lucide-react'
import OwnerLayout from '../../layouts/owner-layout'
import { getOwnerSession } from '../../utils/kost-storage'
import { ROLE_LABEL } from '../../constants/roles'
import {
    getRegulationsApi,
    createRegulationApi,
    updateRegulationApi,
    type RegulationApi,
} from '../../services/regulations'


const REGULATION_KEY_PATTERN = /^[A-Z0-9]+(_[A-Z0-9]+)*$/
const DESCRIPTION_MAX = 1000

type StatusFilter = 'ALL' | 'ACTIVE' | 'INACTIVE'

interface EditState {
    id: string
    originalKey: string
    key: string
    value: string
    description: string
    effectiveAt: string
}

// Ubah nilai tanggal dari server menjadi YYYY-MM-DD (zona waktu lokal).
function toDateInputValue(value: string | null | undefined): string {
    if (!value) return ''
    const date = new Date(value)
    if (Number.isNaN(date.getTime())) return ''
    const pad = (n: number) => String(n).padStart(2, '0')
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

// Rentang tanggal Berlaku Sejak yang diizinkan (sama dengan validasi backend).
const EFFECTIVE_MIN = '2026-01-01'
const EFFECTIVE_MAX = '2027-12-31'
const EFFECTIVE_RANGE_MESSAGE =
    'Tanggal Berlaku Sejak harus antara 1 Januari 2026 dan 31 Desember 2027.'

// Hari ini bila masih dalam rentang; selain itu dibatasi ke batas terdekat.
function todayInputValue(): string {
    const today = toDateInputValue(new Date().toISOString())
    if (today < EFFECTIVE_MIN) return EFFECTIVE_MIN
    if (today > EFFECTIVE_MAX) return EFFECTIVE_MAX
    return today
}

function validateEffectiveDate(value: string): string {
    if (!value) return 'Tanggal Berlaku Sejak wajib diisi.'
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(Date.parse(`${value}T00:00:00Z`))) {
        return 'Format tanggal tidak valid.'
    }
    if (value < EFFECTIVE_MIN || value > EFFECTIVE_MAX) return EFFECTIVE_RANGE_MESSAGE
    return ''
}

function validateRegulationKey(key: string): string {
    if (key.length < 2 || key.length > 100) return 'Kunci wajib diisi (2–100 karakter).'
    if (!REGULATION_KEY_PATTERN.test(key)) return 'Gunakan huruf kapital, angka, dan underscore (_), contoh: JAM_MALAM.'
    return ''
}

function getErrorMessage(err: unknown, fallback: string): string {
    return err instanceof Error ? err.message : fallback
}

function formatDate(value: string | null | undefined): string {
    if (!value) return '-'
    const date = new Date(value)
    if (Number.isNaN(date.getTime())) return '-'
    return date.toLocaleDateString('id-ID', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
    })
}

export default function RegulationsPage() {
    const isSuperAdmin = getOwnerSession()?.role === 'super_admin'
    const [items, setItems] = useState<RegulationApi[]>([])
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState('')
    const [feedback, setFeedback] = useState('')
    const [submitting, setSubmitting] = useState(false)
    const [busyId, setBusyId] = useState<string | null>(null)

    const [search, setSearch] = useState('')
    const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL')

    const [regulationKey, setRegulationKey] = useState('')
    const [regulationValue, setRegulationValue] = useState('')
    const [description, setDescription] = useState('')
    const [effectiveAt, setEffectiveAt] = useState(todayInputValue)
    const [formErrors, setFormErrors] = useState<Record<string, string>>({})

    const [editing, setEditing] = useState<EditState | null>(null)
    const [editError, setEditError] = useState('')

    const loadData = useCallback(async () => {
        setLoading(true)
        setError('')
        try {
            const data = await getRegulationsApi()
            setItems(data)
        } catch (err) {
            setError(getErrorMessage(err, 'Gagal memuat peraturan kost.'))
        } finally {
            setLoading(false)
        }
    }, [])

    useEffect(() => {
        // eslint-disable-next-line react-hooks/set-state-in-effect -- memuat data awal dari API
        void loadData()
    }, [loadData])

    const filteredItems = useMemo(() => {
        const keyword = search.trim().toLowerCase()
        return items.filter((item) => {
            if (statusFilter === 'ACTIVE' && !item.IsActive) return false
            if (statusFilter === 'INACTIVE' && item.IsActive) return false
            if (!keyword) return true
            return [item.RegulationKey, item.RegulationValue, item.Description ?? '']
                .some((text) => text.toLowerCase().includes(keyword))
        })
    }, [items, search, statusFilter])

    const validateCreate = (): Record<string, string> => {
        const errors: Record<string, string> = {}
        const trimmedKey = regulationKey.trim()
        const keyError = validateRegulationKey(trimmedKey)
        if (keyError) {
            errors.key = keyError
        } else if (items.some((item) => item.RegulationKey === trimmedKey)) {
            errors.key = 'Kunci peraturan sudah digunakan.'
        }
        if (!regulationValue.trim()) {
            errors.value = 'Isi peraturan wajib diisi.'
        }
        if (description.trim().length > DESCRIPTION_MAX) {
            errors.description = `Deskripsi maksimal ${DESCRIPTION_MAX} karakter.`
        }
        const effectiveError = validateEffectiveDate(effectiveAt)
        if (effectiveError) {
            errors.effectiveAt = effectiveError
        }
        return errors
    }

    const handleCreate = async (e: React.FormEvent) => {
        e.preventDefault()
        setError('')
        setFeedback('')
        const errors = validateCreate()
        setFormErrors(errors)
        if (Object.keys(errors).length > 0) return

        setSubmitting(true)
        try {
            await createRegulationApi({
                regulationKey: regulationKey.trim(),
                regulationValue: regulationValue.trim(),
                description: description.trim() || null,
                isActive: true,
                effectiveAt,
            })
            setRegulationKey('')
            setRegulationValue('')
            setDescription('')
            setEffectiveAt(todayInputValue())
            setFeedback('Peraturan global berhasil ditambahkan.')
            await loadData()
        } catch (err) {
            setError(getErrorMessage(err, 'Gagal menambahkan peraturan.'))
        } finally {
            setSubmitting(false)
        }
    }

    const handleToggleActive = async (item: RegulationApi) => {
        const action = item.IsActive ? 'menonaktifkan' : 'mengaktifkan'
        if (!window.confirm(`Yakin ingin ${action} peraturan ${item.RegulationKey}?`)) return

        setError('')
        setFeedback('')
        setBusyId(item.RegulationId)
        try {
            await updateRegulationApi(item.RegulationId, { isActive: !item.IsActive })
            setFeedback(`Peraturan ${item.RegulationKey} ${item.IsActive ? 'dinonaktifkan' : 'diaktifkan'}.`)
            await loadData()
        } catch (err) {
            setError(getErrorMessage(err, 'Gagal mengubah status peraturan.'))
        } finally {
            setBusyId(null)
        }
    }

    const handleSaveEdit = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!editing) return
        const nextKey = editing.key.trim()
        const keyError = validateRegulationKey(nextKey)
        if (keyError) {
            setEditError(keyError)
            return
        }
        if (items.some((item) => item.RegulationId !== editing.id && item.RegulationKey === nextKey)) {
            setEditError('Kunci peraturan sudah digunakan.')
            return
        }
        // Tanggal lama di luar rentang hanya ditolak bila diubah oleh user.
        const originalEffective = toDateInputValue(
            items.find((item) => item.RegulationId === editing.id)?.EffectiveAt,
        )
        if (editing.effectiveAt !== originalEffective) {
            const effectiveError = validateEffectiveDate(editing.effectiveAt)
            if (effectiveError) {
                setEditError(effectiveError)
                return
            }
        }
        if (!editing.value.trim()) {
            setEditError('Isi peraturan wajib diisi.')
            return
        }
        if (editing.description.trim().length > DESCRIPTION_MAX) {
            setEditError(`Deskripsi maksimal ${DESCRIPTION_MAX} karakter.`)
            return
        }

        setEditError('')
        setError('')
        setFeedback('')
        setBusyId(editing.id)
        try {
            const original = items.find((item) => item.RegulationId === editing.id)
            await updateRegulationApi(editing.id, {
                ...(nextKey !== editing.originalKey ? { regulationKey: nextKey } : {}),
                ...(editing.effectiveAt !== toDateInputValue(original?.EffectiveAt)
                    ? { effectiveAt: editing.effectiveAt }
                    : {}),
                regulationValue: editing.value.trim(),
                description: editing.description.trim() || null,
            })
            setEditing(null)
            setFeedback('Peraturan global berhasil diperbarui.')
            await loadData()
        } catch (err) {
            setEditError(getErrorMessage(err, 'Gagal memperbarui peraturan.'))
        } finally {
            setBusyId(null)
        }
    }

    return (
        <OwnerLayout>
            <div className="crud-page">
                <PageBreadcrumb items={['Preferensi', 'Peraturan Kost']} />

                <div className="crud-header">
                    <div className="crud-header-title">
                        <div>
                            <h1>Peraturan Kost Global</h1>
                            <p>
                                {isSuperAdmin
                                    ? 'Kelola peraturan kost yang berlaku untuk seluruh cabang.'
                                    : `Daftar peraturan kost global yang berlaku (mode baca untuk ${ROLE_LABEL.owner}).`}
                            </p>
                        </div>
                    </div>

                    <button
                        type="button"
                        className="crud-btn"
                        onClick={() => void loadData()}
                        disabled={loading}
                    >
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

                {isSuperAdmin && (
                    <form className="crud-card crud-form" onSubmit={handleCreate} noValidate>
                        <p className="crud-card-title">
                            <Plus size={16} /> Tambah Peraturan Global
                        </p>
                        <div className="crud-form-grid">
                            <div className="crud-field">
                                <label htmlFor="regulation-key">Kunci Peraturan</label>
                                <input
                                    id="regulation-key"
                                    className="crud-input"
                                    type="text"
                                    placeholder="Contoh: JAM_MALAM"
                                    value={regulationKey}
                                    onChange={(e) => setRegulationKey(e.target.value.toUpperCase().replace(/\s+/g, '_'))}
                                    maxLength={100}
                                />
                                {formErrors.key && <small>{formErrors.key}</small>}
                            </div>
                            <div className="crud-field">
                                <label htmlFor="regulation-value">Isi / Ketentuan</label>
                                <input
                                    id="regulation-value"
                                    className="crud-input"
                                    type="text"
                                    placeholder="Contoh: Pintu utama dikunci pukul 22.00"
                                    value={regulationValue}
                                    onChange={(e) => setRegulationValue(e.target.value)}
                                />
                                {formErrors.value && <small>{formErrors.value}</small>}
                            </div>
                        </div>
                        <div className="crud-field" style={{ maxWidth: '260px' }}>
                            <label htmlFor="regulation-effective">Berlaku Sejak</label>
                            <input
                                id="regulation-effective"
                                className="crud-input"
                                type="date"
                                min={EFFECTIVE_MIN}
                                max={EFFECTIVE_MAX}
                                value={effectiveAt}
                                onChange={(e) => setEffectiveAt(e.target.value)}
                            />
                            {formErrors.effectiveAt && <small>{formErrors.effectiveAt}</small>}
                        </div>
                        <div className="crud-field">
                            <label htmlFor="regulation-description">Deskripsi (opsional)</label>
                            <textarea
                                id="regulation-description"
                                className="crud-input"
                                rows={2}
                                placeholder="Keterangan tambahan"
                                value={description}
                                onChange={(e) => setDescription(e.target.value)}
                                maxLength={DESCRIPTION_MAX}
                            />
                            {formErrors.description && <small>{formErrors.description}</small>}
                        </div>
                        <div className="crud-actions">
                            <button type="submit" className="crud-btn primary block-mobile" disabled={submitting}>
                                {submitting ? 'Menyimpan...' : 'Simpan Peraturan'}
                            </button>
                        </div>
                    </form>
                )}

                <div className="crud-toolbar">
                    <input
                        className="crud-input"
                        type="search"
                        placeholder="Cari kunci, ketentuan, atau deskripsi"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        aria-label="Cari peraturan"
                    />
                    <select
                        className="crud-input"
                        value={statusFilter}
                        onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
                        aria-label="Filter status"
                    >
                        <option value="ALL">Semua Status</option>
                        <option value="ACTIVE">Aktif</option>
                        <option value="INACTIVE">Nonaktif</option>
                    </select>
                </div>

                <div className="crud-table-wrap">
                    {loading ? (
                        <p className="crud-empty">Memuat peraturan...</p>
                    ) : items.length === 0 ? (
                        <p className="crud-empty">
                            {error ? 'Data peraturan tidak dapat dimuat.' : 'Belum ada peraturan global.'}
                        </p>
                    ) : filteredItems.length === 0 ? (
                        <p className="crud-empty">Tidak ada peraturan yang cocok dengan pencarian/filter.</p>
                    ) : (
                        <table className="crud-table">
                            <thead>
                                <tr>
                                    <th>Kunci</th>
                                    <th>Ketentuan</th>
                                    <th>Deskripsi</th>
                                    <th>Berlaku Sejak</th>
                                    <th>Status</th>
                                    {isSuperAdmin && <th>Aksi</th>}
                                </tr>
                            </thead>
                            <tbody>
                                {filteredItems.map((item) => (
                                    <tr key={item.RegulationId}>
                                        <td style={{ fontWeight: 600 }}>{item.RegulationKey}</td>
                                        <td>{item.RegulationValue}</td>
                                        <td style={{ color: '#66536a' }}>{item.Description || '-'}</td>
                                        <td>{formatDate(item.EffectiveAt)}</td>
                                        <td>
                                            {item.IsActive ? (
                                                <span className="crud-badge green"><CheckCircle2 size={13} /> Aktif</span>
                                            ) : (
                                                <span className="crud-badge red"><XCircle size={13} /> Nonaktif</span>
                                            )}
                                        </td>
                                        {isSuperAdmin && (
                                            <td>
                                                <div className="crud-actions">
                                                    <button
                                                        type="button"
                                                        className="crud-btn small"
                                                        disabled={busyId === item.RegulationId}
                                                        onClick={() => {
                                                            setEditError('')
                                                            setEditing({
                                                                id: item.RegulationId,
                                                                originalKey: item.RegulationKey,
                                                                effectiveAt: toDateInputValue(item.EffectiveAt),
                                                                key: item.RegulationKey,
                                                                value: item.RegulationValue,
                                                                description: item.Description || '',
                                                            })
                                                        }}
                                                    >
                                                        <Pencil size={13} /> Ubah
                                                    </button>
                                                    <button
                                                        type="button"
                                                        className={item.IsActive ? 'crud-btn small danger' : 'crud-btn small'}
                                                        disabled={busyId === item.RegulationId}
                                                        onClick={() => void handleToggleActive(item)}
                                                    >
                                                        {item.IsActive ? 'Nonaktifkan' : 'Aktifkan'}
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

                {isSuperAdmin && (
                    <p style={{ marginTop: '10px', color: '#756679', fontSize: '12px' }}>
                        Peraturan tidak dihapus permanen: gunakan <strong>Nonaktifkan</strong> agar riwayat tetap tersimpan
                        (backend tidak menyediakan endpoint hapus peraturan).
                    </p>
                )}

                {editing && (
                    <div className="crud-modal-backdrop" onClick={() => setEditing(null)}>
                        <form
                            className="crud-modal crud-form"
                            onClick={(e) => e.stopPropagation()}
                            onSubmit={handleSaveEdit}
                            noValidate
                        >
                            <h2>Ubah Peraturan {editing.originalKey}</h2>
                            {editError && <div className="crud-alert error">{editError}</div>}
                            <div className="crud-field">
                                <label htmlFor="edit-regulation-key">Kunci Peraturan</label>
                                <input
                                    id="edit-regulation-key"
                                    className="crud-input"
                                    type="text"
                                    maxLength={100}
                                    value={editing.key}
                                    onChange={(e) => setEditing({
                                        ...editing,
                                        key: e.target.value.toUpperCase().replace(/\s+/g, '_'),
                                    })}
                                />
                            </div>
                            <div className="crud-field">
                                <label htmlFor="edit-regulation-effective">Berlaku Sejak</label>
                                <input
                                    id="edit-regulation-effective"
                                    className="crud-input"
                                    type="date"
                                    min={EFFECTIVE_MIN}
                                    max={EFFECTIVE_MAX}
                                    value={editing.effectiveAt}
                                    onChange={(e) => setEditing({ ...editing, effectiveAt: e.target.value })}
                                />
                            </div>
                            <div className="crud-field">
                                <label htmlFor="edit-regulation-value">Isi / Ketentuan</label>
                                <input
                                    id="edit-regulation-value"
                                    className="crud-input"
                                    type="text"
                                    value={editing.value}
                                    onChange={(e) => setEditing({ ...editing, value: e.target.value })}
                                />
                            </div>
                            <div className="crud-field">
                                <label htmlFor="edit-regulation-description">Deskripsi (opsional)</label>
                                <textarea
                                    id="edit-regulation-description"
                                    className="crud-input"
                                    rows={3}
                                    value={editing.description}
                                    maxLength={DESCRIPTION_MAX}
                                    onChange={(e) => setEditing({ ...editing, description: e.target.value })}
                                />
                            </div>
                            <div className="crud-actions" style={{ justifyContent: 'flex-end' }}>
                                <button type="button" className="crud-btn" onClick={() => setEditing(null)}>
                                    Batal
                                </button>
                                <button type="submit" className="crud-btn primary" disabled={busyId === editing.id}>
                                    {busyId === editing.id ? 'Menyimpan...' : 'Simpan Perubahan'}
                                </button>
                            </div>
                        </form>
                    </div>
                )}
            </div>
        </OwnerLayout>
    )
}
