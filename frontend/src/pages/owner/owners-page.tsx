import PageBreadcrumb from '../../components/common/page-breadcrumb'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { KeyRound, Plus, Pencil, RefreshCw } from 'lucide-react'
import OwnerLayout from '../../layouts/owner-layout'
import { getOwnerSession } from '../../utils/kost-storage'
import { ROLE_LABEL } from '../../constants/roles'
import {
    getOwnersApi,
    createOwnerApi,
    updateOwnerApi,
    resetOwnerPasswordApi,
    type OwnerAccountApi,
} from '../../services/owners'

const USERNAME_PATTERN = /^[A-Za-z0-9._-]+$/

type ModalState =
    | { type: 'edit'; owner: OwnerAccountApi; username: string; fullName: string }
    | { type: 'reset'; owner: OwnerAccountApi; password: string; confirm: string }
    | null

function getErrorMessage(err: unknown, fallback: string): string {
    return err instanceof Error ? err.message : fallback
}

function validateUsername(value: string): string {
    const trimmed = value.trim()
    if (trimmed.length < 3 || trimmed.length > 50) return 'Username wajib 3–50 karakter.'
    if (!USERNAME_PATTERN.test(trimmed)) return 'Username hanya boleh huruf, angka, titik, underscore, atau strip.'
    return ''
}

function validateFullName(value: string): string {
    const trimmed = value.trim()
    if (trimmed.length < 2 || trimmed.length > 100) return 'Nama lengkap wajib 2–100 karakter.'
    return ''
}

function validatePassword(value: string): string {
    if (value.length < 8 || value.length > 100) return 'Password wajib 8–100 karakter.'
    return ''
}

export default function OwnersPage() {
    const navigate = useNavigate()
    const isSuperAdmin = getOwnerSession()?.role === 'super_admin'
    const adminLabel = ROLE_LABEL.OWNER

    const [owners, setOwners] = useState<OwnerAccountApi[]>([])
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState('')
    const [feedback, setFeedback] = useState('')
    const [search, setSearch] = useState('')
    const [busyId, setBusyId] = useState<string | null>(null)

    const [showCreate, setShowCreate] = useState(false)
    const [newUsername, setNewUsername] = useState('')
    const [newFullName, setNewFullName] = useState('')
    const [newPassword, setNewPassword] = useState('')
    const [createErrors, setCreateErrors] = useState<Record<string, string>>({})
    const [creating, setCreating] = useState(false)

    const [modal, setModal] = useState<ModalState>(null)
    const [modalError, setModalError] = useState('')
    const [modalBusy, setModalBusy] = useState(false)

    useEffect(() => {
        if (!isSuperAdmin) {
            navigate('/owner/dashboard', { replace: true })
        }
    }, [isSuperAdmin, navigate])

    const loadOwners = useCallback(async () => {
        setLoading(true)
        setError('')
        try {
            const data = await getOwnersApi()
            setOwners(data)
        } catch (err) {
            setError(getErrorMessage(err, `Gagal memuat akun ${adminLabel}.`))
        } finally {
            setLoading(false)
        }
    }, [adminLabel])

    useEffect(() => {
        if (isSuperAdmin) {
            // eslint-disable-next-line react-hooks/set-state-in-effect -- memuat data awal dari API
            void loadOwners()
        }
    }, [isSuperAdmin, loadOwners])

    const filteredOwners = useMemo(() => {
        const keyword = search.trim().toLowerCase()
        if (!keyword) return owners
        return owners.filter((owner) =>
            owner.Username.toLowerCase().includes(keyword) ||
            owner.FullName.toLowerCase().includes(keyword),
        )
    }, [owners, search])

    if (!isSuperAdmin) {
        return null
    }

    const resetCreateForm = () => {
        setNewUsername('')
        setNewFullName('')
        setNewPassword('')
        setCreateErrors({})
    }

    const handleCreate = async (e: React.FormEvent) => {
        e.preventDefault()
        setError('')
        setFeedback('')

        const errors: Record<string, string> = {}
        const usernameError = validateUsername(newUsername)
        const fullNameError = validateFullName(newFullName)
        const passwordError = validatePassword(newPassword)
        if (usernameError) errors.username = usernameError
        if (fullNameError) errors.fullName = fullNameError
        if (passwordError) errors.password = passwordError
        if (!usernameError && owners.some((o) => o.Username.toLowerCase() === newUsername.trim().toLowerCase())) {
            errors.username = 'Username sudah digunakan.'
        }
        setCreateErrors(errors)
        if (Object.keys(errors).length > 0) return

        setCreating(true)
        try {
            const created = await createOwnerApi({
                username: newUsername.trim(),
                fullName: newFullName.trim(),
                password: newPassword,
            })
            resetCreateForm()
            setShowCreate(false)
            setFeedback(`Akun ${adminLabel} ${created?.Username ?? ''} berhasil dibuat.`)
            await loadOwners()
        } catch (err) {
            setError(getErrorMessage(err, `Gagal membuat akun ${adminLabel}.`))
        } finally {
            setCreating(false)
        }
    }

    const handleToggleActive = async (owner: OwnerAccountApi) => {
        const action = owner.Active ? 'menonaktifkan' : 'mengaktifkan'
        if (!window.confirm(`Yakin ingin ${action} akun ${owner.Username}?`)) return

        setError('')
        setFeedback('')
        setBusyId(owner.OwnerId)
        try {
            await updateOwnerApi(owner.OwnerId, { active: !owner.Active })
            setFeedback(`Akun ${owner.Username} berhasil ${owner.Active ? 'dinonaktifkan' : 'diaktifkan'}.`)
            await loadOwners()
        } catch (err) {
            setError(getErrorMessage(err, 'Gagal mengubah status akun.'))
        } finally {
            setBusyId(null)
        }
    }

    const closeModal = () => {
        if (modalBusy) return
        setModal(null)
        setModalError('')
    }

    const handleModalSubmit = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!modal) return

        if (modal.type === 'edit') {
            const usernameError = validateUsername(modal.username)
            const fullNameError = validateFullName(modal.fullName)
            if (usernameError || fullNameError) {
                setModalError(usernameError || fullNameError)
                return
            }
            const payload: { username?: string; fullName?: string } = {}
            if (modal.username.trim() !== modal.owner.Username) payload.username = modal.username.trim()
            if (modal.fullName.trim() !== modal.owner.FullName) payload.fullName = modal.fullName.trim()
            if (Object.keys(payload).length === 0) {
                setModalError('Tidak ada perubahan untuk disimpan.')
                return
            }

            setModalBusy(true)
            setModalError('')
            try {
                await updateOwnerApi(modal.owner.OwnerId, payload)
                setModal(null)
                setFeedback(`Data akun ${payload.username ?? modal.owner.Username} berhasil diperbarui.`)
                await loadOwners()
            } catch (err) {
                setModalError(getErrorMessage(err, 'Gagal memperbarui akun.'))
            } finally {
                setModalBusy(false)
            }
            return
        }

        const passwordError = validatePassword(modal.password)
        if (passwordError) {
            setModalError(passwordError)
            return
        }
        if (modal.password !== modal.confirm) {
            setModalError('Konfirmasi password tidak sama.')
            return
        }

        setModalBusy(true)
        setModalError('')
        try {
            const res = await resetOwnerPasswordApi(modal.owner.OwnerId, modal.password)
            setModal(null)
            setFeedback(`Password ${modal.owner.Username} direset. ${res.revokedSessions} sesi lama telah dicabut.`)
        } catch (err) {
            setModalError(getErrorMessage(err, 'Gagal mereset password.'))
        } finally {
            setModalBusy(false)
        }
    }

    return (
        <OwnerLayout>
            <div className="crud-page" style={{ maxWidth: '1050px' }}>
                <PageBreadcrumb items={['Preferensi', 'Manajemen Admin']} />

                <div className="crud-header">
                    <div className="crud-header-title">
                        <div>
                            <h1>Manajemen Akun {adminLabel}</h1>
                            <p>
                                Khusus {ROLE_LABEL.SUPER_ADMIN}: tambah, ubah data, aktif/nonaktifkan, dan reset password akun {adminLabel}.
                            </p>
                        </div>
                    </div>

                    <div className="crud-actions">
                        <button type="button" className="crud-btn" onClick={() => void loadOwners()} disabled={loading}>
                            <RefreshCw size={15} /> Muat Ulang
                        </button>
                        <button
                            type="button"
                            className="crud-btn primary"
                            onClick={() => {
                                setShowCreate((prev) => !prev)
                                setCreateErrors({})
                            }}
                        >
                            <Plus size={15} /> {showCreate ? 'Tutup Form' : `Tambah ${adminLabel}`}
                        </button>
                    </div>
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

                {showCreate && (
                    <form className="crud-card crud-form" onSubmit={handleCreate} noValidate autoComplete="off">
                        <p className="crud-card-title"><Plus size={16} /> Tambah Akun {adminLabel}</p>
                        <div className="crud-form-grid">
                            <div className="crud-field">
                                <label htmlFor="new-owner-username">Username</label>
                                <input
                                    id="new-owner-username"
                                    className="crud-input"
                                    value={newUsername}
                                    onChange={(e) => setNewUsername(e.target.value)}
                                    maxLength={50}
                                    autoComplete="off"
                                />
                                {createErrors.username && <small>{createErrors.username}</small>}
                            </div>
                            <div className="crud-field">
                                <label htmlFor="new-owner-fullname">Nama Lengkap</label>
                                <input
                                    id="new-owner-fullname"
                                    className="crud-input"
                                    value={newFullName}
                                    onChange={(e) => setNewFullName(e.target.value)}
                                    maxLength={100}
                                />
                                {createErrors.fullName && <small>{createErrors.fullName}</small>}
                            </div>
                            <div className="crud-field">
                                <label htmlFor="new-owner-password">Password Awal</label>
                                <input
                                    id="new-owner-password"
                                    className="crud-input"
                                    type="password"
                                    value={newPassword}
                                    onChange={(e) => setNewPassword(e.target.value)}
                                    maxLength={100}
                                    autoComplete="new-password"
                                />
                                {createErrors.password && <small>{createErrors.password}</small>}
                            </div>
                        </div>
                        <div className="crud-actions">
                            <button type="submit" className="crud-btn primary block-mobile" disabled={creating}>
                                {creating ? 'Menyimpan...' : 'Simpan Akun'}
                            </button>
                            <button
                                type="button"
                                className="crud-btn block-mobile"
                                onClick={() => {
                                    resetCreateForm()
                                    setShowCreate(false)
                                }}
                            >
                                Batal
                            </button>
                        </div>
                    </form>
                )}

                <div className="crud-toolbar">
                    <input
                        className="crud-input"
                        type="search"
                        placeholder="Cari username atau nama"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        aria-label={`Cari akun ${adminLabel}`}
                    />
                </div>

                <div className="crud-table-wrap">
                    {loading ? (
                        <p className="crud-empty">Memuat akun {adminLabel}...</p>
                    ) : owners.length === 0 ? (
                        <p className="crud-empty">
                            {error ? `Data akun ${adminLabel} tidak dapat dimuat.` : `Belum ada akun ${adminLabel}.`}
                        </p>
                    ) : filteredOwners.length === 0 ? (
                        <p className="crud-empty">Tidak ada akun yang cocok dengan pencarian.</p>
                    ) : (
                        <table className="crud-table">
                            <thead>
                                <tr>
                                    <th>Username</th>
                                    <th>Nama Lengkap</th>
                                    <th>Status</th>
                                    <th>Aksi</th>
                                </tr>
                            </thead>
                            <tbody>
                                {filteredOwners.map((owner) => (
                                    <tr key={owner.OwnerId}>
                                        <td style={{ fontWeight: 600 }}>{owner.Username}</td>
                                        <td>{owner.FullName}</td>
                                        <td>
                                            <span className={owner.Active ? 'crud-badge green' : 'crud-badge red'}>
                                                {owner.Active ? 'Aktif' : 'Nonaktif'}
                                            </span>
                                            {owner.LockOutFields && (
                                                <span className="crud-badge amber" style={{ marginLeft: '6px' }}>
                                                    Terkunci
                                                </span>
                                            )}
                                        </td>
                                        <td>
                                            <div className="crud-actions">
                                                <button
                                                    type="button"
                                                    className="crud-btn small"
                                                    disabled={busyId === owner.OwnerId}
                                                    onClick={() => {
                                                        setModalError('')
                                                        setModal({
                                                            type: 'edit',
                                                            owner,
                                                            username: owner.Username,
                                                            fullName: owner.FullName,
                                                        })
                                                    }}
                                                >
                                                    <Pencil size={13} /> Ubah
                                                </button>
                                                <button
                                                    type="button"
                                                    className="crud-btn small"
                                                    disabled={busyId === owner.OwnerId}
                                                    onClick={() => {
                                                        setModalError('')
                                                        setModal({ type: 'reset', owner, password: '', confirm: '' })
                                                    }}
                                                >
                                                    <KeyRound size={13} /> Reset Password
                                                </button>
                                                <button
                                                    type="button"
                                                    className={owner.Active ? 'crud-btn small danger' : 'crud-btn small'}
                                                    disabled={busyId === owner.OwnerId}
                                                    onClick={() => void handleToggleActive(owner)}
                                                >
                                                    {owner.Active ? 'Nonaktifkan' : 'Aktifkan'}
                                                </button>
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    )}
                </div>

                <p style={{ marginTop: '10px', color: '#756679', fontSize: '12px' }}>
                    Akun tidak dihapus permanen: gunakan <strong>Nonaktifkan</strong> untuk mencabut akses
                    (backend tidak menyediakan endpoint hapus akun).
                </p>

                {modal && (
                    <div className="crud-modal-backdrop" onClick={closeModal}>
                        <form
                            className="crud-modal crud-form"
                            onClick={(e) => e.stopPropagation()}
                            onSubmit={handleModalSubmit}
                            noValidate
                            autoComplete="off"
                        >
                            <h2>
                                {modal.type === 'edit'
                                    ? `Ubah Akun ${modal.owner.Username}`
                                    : `Reset Password ${modal.owner.Username}`}
                            </h2>
                            {modalError && <div className="crud-alert error">{modalError}</div>}

                            {modal.type === 'edit' ? (
                                <>
                                    <div className="crud-field">
                                        <label htmlFor="edit-owner-username">Username</label>
                                        <input
                                            id="edit-owner-username"
                                            className="crud-input"
                                            value={modal.username}
                                            maxLength={50}
                                            onChange={(e) => setModal({ ...modal, username: e.target.value })}
                                        />
                                    </div>
                                    <div className="crud-field">
                                        <label htmlFor="edit-owner-fullname">Nama Lengkap</label>
                                        <input
                                            id="edit-owner-fullname"
                                            className="crud-input"
                                            value={modal.fullName}
                                            maxLength={100}
                                            onChange={(e) => setModal({ ...modal, fullName: e.target.value })}
                                        />
                                    </div>
                                </>
                            ) : (
                                <>
                                    <p style={{ margin: 0, color: '#756679', fontSize: '13px' }}>
                                        Seluruh sesi login aktif akun ini akan dicabut setelah password direset.
                                    </p>
                                    <div className="crud-field">
                                        <label htmlFor="reset-owner-password">Password Baru</label>
                                        <input
                                            id="reset-owner-password"
                                            className="crud-input"
                                            type="password"
                                            value={modal.password}
                                            maxLength={100}
                                            autoComplete="new-password"
                                            onChange={(e) => setModal({ ...modal, password: e.target.value })}
                                        />
                                    </div>
                                    <div className="crud-field">
                                        <label htmlFor="reset-owner-confirm">Konfirmasi Password Baru</label>
                                        <input
                                            id="reset-owner-confirm"
                                            className="crud-input"
                                            type="password"
                                            value={modal.confirm}
                                            maxLength={100}
                                            autoComplete="new-password"
                                            onChange={(e) => setModal({ ...modal, confirm: e.target.value })}
                                        />
                                    </div>
                                </>
                            )}

                            <div className="crud-actions" style={{ justifyContent: 'flex-end' }}>
                                <button type="button" className="crud-btn" onClick={closeModal} disabled={modalBusy}>
                                    Batal
                                </button>
                                <button type="submit" className="crud-btn primary" disabled={modalBusy}>
                                    {modalBusy ? 'Menyimpan...' : 'Simpan'}
                                </button>
                            </div>
                        </form>
                    </div>
                )}
            </div>
        </OwnerLayout>
    )
}
