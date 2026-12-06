import { useEffect, useMemo, useState } from 'react'
import {
    AlertTriangle,
    Building2,
    CalendarDays,
    CheckCircle2,
    ChevronDown,
    Info,
    Landmark,
    Save,
    ShieldCheck,
    SlidersHorizontal,
    X,
} from 'lucide-react'

import OwnerLayout from '../../layouts/owner-layout'
import { getBranchesApi, type BranchApi } from '../../services/branches'
import {
    getBranchSettingsApi,
    updateBranchSettingsApi,
    type BranchSettingsApi,
    type UpdateBranchSettingsPayload,
} from '../../services/settings'

const ACTIVE_BRANCH_KEY = 'aprilia_kost_active_branch'
const ALL_BRANCHES = 'ALL'
const BRANCH_CHANGE_EVENT = 'aprilia-kost-branch-change'

const DEFAULT_REMINDER_DAYS = 14
const DEFAULT_CONFIRMATION_DAYS = 1
const DEFAULT_CANCELLATION_DAYS = 7

interface SettingsForm {
    confirmationDays: string
    cancellationDays: string
    reminderDays: string
    bankAccount: string
    ownerWhatsApp: string
}

const emptyForm = (): SettingsForm => ({
    confirmationDays: '',
    cancellationDays: '',
    reminderDays: '',
    bankAccount: '',
    ownerWhatsApp: '',
})

const mapSettingsToForm = (settings: BranchSettingsApi): SettingsForm => ({
    confirmationDays: String(settings.ConfirmationDays),
    cancellationDays: String(settings.CancellationDays),
    reminderDays: String(settings.ReminderDays),
    bankAccount: settings.BankAccount ?? '',
    ownerWhatsApp: settings.OwnerWhatsApp ?? '',
})

const formatBranchType = (type: BranchApi['BoardingType']) => {
    switch (type) {
        case 'PUTRA':
            return 'Putra (Khusus Pria)'
        case 'PUTRI':
            return 'Putri (Khusus Wanita)'
        case 'CAMPUR':
            return 'Campur'
        default:
            return type
    }
}

const getErrorMessage = (error: unknown) => {
    if (error instanceof Error && error.message.trim()) return error.message
    return 'Terjadi kesalahan. Silakan coba kembali.'
}

const toPositiveInteger = (value: string) => {
    if (!/^\d+$/.test(value)) return null
    const number = Number(value)
    return Number.isSafeInteger(number) && number > 0 ? number : null
}

function SettingsPage() {
    const [branches, setBranches] = useState<BranchApi[]>([])
    const [branchesLoading, setBranchesLoading] = useState(true)
    const [branchesError, setBranchesError] = useState('')

    const [activeBranch, setActiveBranch] = useState(
        () => localStorage.getItem(ACTIVE_BRANCH_KEY) || ALL_BRANCHES,
    )
    const [selectedBranchCode, setSelectedBranchCode] = useState('')

    const [settings, setSettings] = useState<BranchSettingsApi | null>(null)
    const [form, setForm] = useState<SettingsForm>(emptyForm)
    const [loadingSettings, setLoadingSettings] = useState(false)
    const [saving, setSaving] = useState(false)
    const [showConfirm, setShowConfirm] = useState(false)
    const [error, setError] = useState('')
    const [success, setSuccess] = useState('')

    const selectedBranch = useMemo(
        () => branches.find(branch => branch.BranchCode === selectedBranchCode),
        [branches, selectedBranchCode],
    )

    const isGlobalBranchLocked = activeBranch !== ALL_BRANCHES

    const hasChanges = useMemo(() => {
        if (!settings) return false
        const original = mapSettingsToForm(settings)
        return (
            form.confirmationDays !== original.confirmationDays ||
            form.cancellationDays !== original.cancellationDays ||
            form.reminderDays !== original.reminderDays ||
            form.bankAccount.trim() !== original.bankAccount ||
            form.ownerWhatsApp.trim() !== original.ownerWhatsApp
        )
    }, [form, settings])

    // Daftar cabang selalu berasal dari backend.
    useEffect(() => {
        let cancelled = false

        const loadBranches = async () => {
            setBranchesLoading(true)
            setBranchesError('')
            try {
                const data = await getBranchesApi()
                if (!cancelled) setBranches(data)
            } catch (loadError) {
                if (!cancelled) {
                    setBranches([])
                    setBranchesError(getErrorMessage(loadError))
                }
            } finally {
                if (!cancelled) setBranchesLoading(false)
            }
        }

        void loadBranches()
        return () => {
            cancelled = true
        }
    }, [])

    // Ikuti selector cabang global di header Owner.
    useEffect(() => {
        const applyGlobalBranch = (branchCode: string) => {
            setActiveBranch(branchCode)
            if (branchCode !== ALL_BRANCHES) setSelectedBranchCode(branchCode)
        }

        const handleBranchChange = (event: Event) => {
            const customEvent = event as CustomEvent<{ branchCode?: string }>
            applyGlobalBranch(
                customEvent.detail?.branchCode ||
                localStorage.getItem(ACTIVE_BRANCH_KEY) ||
                ALL_BRANCHES,
            )
        }

        const handleStorageChange = (event: StorageEvent) => {
            if (event.key === null || event.key === ACTIVE_BRANCH_KEY) {
                applyGlobalBranch(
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

    // Tentukan cabang awal setelah daftar cabang backend selesai dimuat.
    useEffect(() => {
        if (branchesLoading || branches.length === 0) return

        if (activeBranch !== ALL_BRANCHES) {
            const activeExists = branches.some(
                branch => branch.BranchCode === activeBranch,
            )
            setSelectedBranchCode(activeExists ? activeBranch : branches[0].BranchCode)
            return
        }

        setSelectedBranchCode(current =>
            branches.some(branch => branch.BranchCode === current)
                ? current
                : branches[0].BranchCode,
        )
    }, [activeBranch, branches, branchesLoading])

    // Ambil pengaturan cabang dari GET /settings/:branch_id.
    useEffect(() => {
        if (!selectedBranch) {
            setSettings(null)
            setForm(emptyForm())
            return
        }

        let cancelled = false
        const loadSettings = async () => {
            setLoadingSettings(true)
            setSettings(null)
            setForm(emptyForm())
            setError('')
            setSuccess('')

            try {
                const data = await getBranchSettingsApi(selectedBranch.BranchId)
                if (!cancelled) {
                    setSettings(data)
                    setForm(mapSettingsToForm(data))
                }
            } catch (loadError) {
                if (!cancelled) {
                    setError(getErrorMessage(loadError))
                }
            } finally {
                if (!cancelled) setLoadingSettings(false)
            }
        }

        void loadSettings()
        return () => {
            cancelled = true
        }
    }, [selectedBranch])

    const updateNumberField = (
        field: 'confirmationDays' | 'cancellationDays' | 'reminderDays',
        value: string,
    ) => {
        setForm(current => ({ ...current, [field]: value }))
        setError('')
        setSuccess('')
    }

    const validateForm = (): UpdateBranchSettingsPayload | null => {
        const confirmationDays = toPositiveInteger(form.confirmationDays)
        const cancellationDays = toPositiveInteger(form.cancellationDays)
        const reminderDays = toPositiveInteger(form.reminderDays)

        if (confirmationDays === null) {
            setError('Batas konfirmasi harus berupa bilangan bulat positif.')
            return null
        }
        if (cancellationDays === null) {
            setError('Batas pembatalan harus berupa bilangan bulat positif.')
            return null
        }
        if (reminderDays === null) {
            setError('Hari pengingat kelanjutan harus berupa bilangan bulat positif.')
            return null
        }

        const bankAccount = form.bankAccount.trim()
        if (!bankAccount) {
            setError('Informasi rekening penerima wajib diisi. Gunakan tanda - jika belum tersedia.')
            return null
        }
        if (bankAccount.length > 50) {
            setError('Informasi rekening maksimal 50 karakter sesuai kapasitas backend.')
            return null
        }

        const rawOwnerWhatsApp = form.ownerWhatsApp.trim()
        if (rawOwnerWhatsApp && !/^(62|0)\d{8,13}$/.test(rawOwnerWhatsApp)) {
            setError('Nomor WhatsApp pemilik harus berupa angka, diawali 62 atau 0, dan berisi 9–15 digit.')
            return null
        }
        const ownerWhatsApp = rawOwnerWhatsApp.startsWith('0')
            ? `62${rawOwnerWhatsApp.slice(1)}`
            : rawOwnerWhatsApp
        if (ownerWhatsApp.length > 15) {
            setError('Nomor WhatsApp pemilik maksimal 15 digit.')
            return null
        }

        return {
            confirmationDays,
            cancellationDays,
            reminderDays,
            bankAccount,
            ownerWhatsApp: ownerWhatsApp || null,
        }
    }

    const handleSaveClick = () => {
        setError('')
        setSuccess('')
        if (!selectedBranch || !settings) {
            setError('Data pengaturan cabang belum tersedia.')
            return
        }
        const payload = validateForm()
        if (!payload) return
        setShowConfirm(true)
    }

    const handleConfirmSave = async () => {
        if (!selectedBranch || saving) return
        const payload = validateForm()
        if (!payload) {
            setShowConfirm(false)
            return
        }

        setSaving(true)
        setError('')
        try {
            const updated = await updateBranchSettingsApi(
                selectedBranch.BranchId,
                payload,
            )
            setSettings(updated)
            setForm(mapSettingsToForm(updated))
            setShowConfirm(false)
            setSuccess('Pengaturan cabang berhasil disimpan ke server.')
        } catch (saveError) {
            setShowConfirm(false)
            setError(getErrorMessage(saveError))
        } finally {
            setSaving(false)
        }
    }

    const retryLoadSettings = () => {
        // Mengubah key effect agar data cabang yang sama dimuat ulang melalui state.
        if (!selectedBranch) return
        setSettings(null)
        setError('')
        void getBranchSettingsApi(selectedBranch.BranchId)
            .then(data => {
                setSettings(data)
                setForm(mapSettingsToForm(data))
            })
            .catch(loadError => setError(getErrorMessage(loadError)))
    }

    const formatAccountForSummary = (value: string) =>
        value && value !== '-' ? value : 'Belum diatur'

    if (branchesLoading) {
        return (
            <OwnerLayout>
                <div className="settings-page">
                    <div className="settings-breadcrumb">Beranda <span>›</span> <strong>Pengaturan Sistem</strong></div>
                    <div className="settings-empty">Memuat daftar cabang dari server...</div>
                </div>
            </OwnerLayout>
        )
    }

    if (branchesError) {
        return (
            <OwnerLayout>
                <div className="settings-page">
                    <div className="settings-breadcrumb">Beranda <span>›</span> <strong>Pengaturan Sistem</strong></div>
                    <div className="settings-feedback error" role="alert">
                        <AlertTriangle size={16} />
                        <span>{branchesError}</span>
                    </div>
                </div>
            </OwnerLayout>
        )
    }

    if (branches.length === 0) {
        return (
            <OwnerLayout>
                <div className="settings-page">
                    <div className="settings-breadcrumb">Beranda <span>›</span> <strong>Pengaturan Sistem</strong></div>
                    <div className="settings-empty">
                        <Building2 size={38} />
                        <h2>Data Cabang Belum Tersedia</h2>
                        <p>Tambahkan data cabang melalui menu Cabang & Kamar sebelum mengatur kebijakan operasional.</p>
                    </div>
                </div>
            </OwnerLayout>
        )
    }

    return (
        <OwnerLayout>
            <div className="settings-page">
                <div className="settings-breadcrumb">
                    Beranda <span>›</span> <strong>Pengaturan Sistem</strong>
                </div>

                <div className="settings-page-header">
                    <div>
                        <h1>Pengaturan Sistem</h1>
                        <p>Kelola kebijakan operasional dan informasi pembayaran untuk setiap cabang.</p>
                    </div>

                    <div className="settings-header-right">
                        <label className="settings-branch-select" htmlFor="settings-branch">
                            <Building2 size={16} />
                            <select
                                id="settings-branch"
                                value={selectedBranchCode}
                                disabled={isGlobalBranchLocked}
                                onChange={event => setSelectedBranchCode(event.target.value)}
                            >
                                {branches.map(branch => (
                                    <option key={branch.BranchId} value={branch.BranchCode}>
                                        {branch.Name}
                                    </option>
                                ))}
                            </select>
                            <ChevronDown size={15} />
                        </label>

                        <span className={`settings-active-status ${settings && !hasChanges ? 'saved' : 'default'}`}>
                            <span />
                            {settings && !hasChanges ? 'Tersimpan di Server' : 'Ada Perubahan / Belum Dimuat'}
                        </span>
                    </div>
                </div>

                {success && (
                    <div className="settings-feedback success" role="status">
                        <CheckCircle2 size={16} />
                        <span>{success}</span>
                        <button type="button" onClick={() => setSuccess('')} aria-label="Tutup pesan"><X size={15} /></button>
                    </div>
                )}

                {error && (
                    <div className="settings-feedback error" role="alert">
                        <AlertTriangle size={16} />
                        <span>{error}</span>
                        <button type="button" onClick={() => setError('')} aria-label="Tutup pesan"><X size={15} /></button>
                    </div>
                )}

                <div className="settings-content-grid">
                    <div className="settings-left-column">
                        <section className="settings-card">
                            <div className="settings-card-heading">
                                <div className="settings-heading-title">
                                    <div className="settings-heading-icon"><SlidersHorizontal size={19} /></div>
                                    <h2>Pengaturan Operasional</h2>
                                </div>
                                <span className="settings-sop-badge"><ShieldCheck size={12} /> Kebijakan Cabang</span>
                            </div>

                            {loadingSettings ? (
                                <div className="settings-form-content">Memuat pengaturan cabang...</div>
                            ) : settings ? (
                                <div className="settings-form-content">
                                    <div className="settings-form-group">
                                        <div className="settings-label-row">
                                            <label htmlFor="settings-reminder-days">Hari Pengingat Kelanjutan</label>
                                            <span className="settings-required-note">Wajib · Bilangan bulat positif</span>
                                        </div>
                                        <div className="settings-number-field">
                                            <input
                                                id="settings-reminder-days"
                                                type="number"
                                                min="1"
                                                step="1"
                                                value={form.reminderDays}
                                                onChange={event => updateNumberField('reminderDays', event.target.value)}
                                            />
                                            <span>Hari Sebelum Akhir Sewa</span>
                                        </div>
                                        <p className="settings-field-hint">Nilai awal cabang baru: {DEFAULT_REMINDER_DAYS} hari.</p>
                                    </div>

                                    <div className="settings-form-group">
                                        <div className="settings-label-row">
                                            <label htmlFor="settings-confirmation-days">Batas Konfirmasi Jawaban</label>
                                            <span className="settings-required-note">Wajib · Bilangan bulat positif</span>
                                        </div>
                                        <div className="settings-number-field">
                                            <input
                                                id="settings-confirmation-days"
                                                type="number"
                                                min="1"
                                                step="1"
                                                value={form.confirmationDays}
                                                onChange={event => updateNumberField('confirmationDays', event.target.value)}
                                            />
                                            <span>Hari Sebelum Akhir Sewa</span>
                                        </div>
                                        <p className="settings-field-hint">Nilai awal cabang baru: {DEFAULT_CONFIRMATION_DAYS} hari.</p>
                                    </div>

                                    <div className="settings-form-group">
                                        <div className="settings-label-row">
                                            <label htmlFor="settings-cancellation-days">Batas Pembatalan Booking</label>
                                            <span className="settings-required-note">Wajib · Bilangan bulat positif</span>
                                        </div>
                                        <div className="settings-number-field">
                                            <input
                                                id="settings-cancellation-days"
                                                type="number"
                                                min="1"
                                                step="1"
                                                value={form.cancellationDays}
                                                onChange={event => updateNumberField('cancellationDays', event.target.value)}
                                            />
                                            <span>Hari Sebelum Check-in</span>
                                        </div>
                                        <p className="settings-field-hint">Nilai awal cabang baru: {DEFAULT_CANCELLATION_DAYS} hari.</p>
                                    </div>
                                </div>
                            ) : (
                                <div className="settings-form-content">
                                    <p>Pengaturan cabang belum dapat dimuat.</p>
                                    <button type="button" className="settings-save-btn" onClick={retryLoadSettings}>Coba Muat Ulang</button>
                                </div>
                            )}
                        </section>

                        <section className="settings-card settings-bank-card">
                            <div className="settings-card-heading">
                                <div className="settings-heading-title">
                                    <div className="settings-heading-icon"><Landmark size={19} /></div>
                                    <h2>Informasi Pembayaran</h2>
                                </div>
                                <span className="settings-encrypted-badge"><ShieldCheck size={11} /> Data Cabang</span>
                            </div>

                            {loadingSettings ? (
                                <div className="settings-bank-content">Memuat informasi pembayaran...</div>
                            ) : settings ? (
                                <div className="settings-bank-content">
                                    <div className="settings-form-group">
                                        <div className="settings-label-row">
                                            <label htmlFor="settings-bank-account">Informasi Rekening Penerima</label>
                                            <span className="settings-required-note">Wajib · Maks. 50 karakter</span>
                                        </div>
                                        <input
                                            id="settings-bank-account"
                                            className="settings-text-input"
                                            type="text"
                                            maxLength={50}
                                            placeholder="Contoh: BCA 123456789 a.n. Aprilia"
                                            value={form.bankAccount}
                                            onChange={event => {
                                                setForm(current => ({ ...current, bankAccount: event.target.value }))
                                                setError('')
                                                setSuccess('')
                                            }}
                                        />
                                        <p className="settings-field-hint">Backend menyimpan informasi rekening sebagai satu teks (`BankAccount`), bukan field bank, nomor rekening, dan nama pemilik yang terpisah.</p>
                                    </div>

                                    <div className="settings-form-group">
                                        <div className="settings-label-row">
                                            <label htmlFor="settings-owner-whatsapp">WhatsApp Pemilik</label>
                                            <span>Maks. 15 karakter</span>
                                        </div>
                                        <input
                                            id="settings-owner-whatsapp"
                                            className="settings-text-input"
                                            type="tel"
                                            inputMode="tel"
                                            maxLength={15}
                                            autoComplete="tel"
                                            placeholder="Contoh: 628123456789"
                                            value={form.ownerWhatsApp}
                                            onChange={event => {
                                                const digitsOnly = event.target.value.replace(/\D/g, '')
                                                setForm(current => ({ ...current, ownerWhatsApp: digitsOnly }))
                                                setError('')
                                                setSuccess('')
                                            }}
                                        />
                                        <p className="settings-field-hint">Boleh dikosongkan. Jika diisi, gunakan angka diawali 62 atau 0 (9–15 digit).</p>
                                    </div>

                                    <div className="settings-bank-notice">
                                        <ShieldCheck size={17} />
                                        <div>
                                            <strong>Informasi dari Pengaturan Cabang</strong>
                                            <p>Perubahan disimpan ke server melalui endpoint Pengaturan. Riwayat audit resmi tidak disimulasikan di halaman ini.</p>
                                        </div>
                                    </div>
                                </div>
                            ) : (
                                <div className="settings-bank-content">Informasi pembayaran belum tersedia.</div>
                            )}
                        </section>

                        <div className="settings-save-bar">
                            <button
                                type="button"
                                className="settings-save-btn"
                                onClick={handleSaveClick}
                                disabled={saving || loadingSettings || !settings || !hasChanges}
                            >
                                <Save size={16} />
                                {saving ? 'Menyimpan...' : 'Simpan Pengaturan'}
                            </button>
                        </div>

                        <p className="settings-unsaved-note">
                            <Info size={13} /> Perubahan baru tersimpan permanen setelah berhasil dikirim ke backend.
                        </p>
                    </div>

                    <div className="settings-right-column">
                        <section className="settings-side-card">
                            <div className="settings-side-heading">
                                <h3><SlidersHorizontal size={16} /> Ringkasan Konfigurasi</h3>
                                <span className="settings-live-badge"><span />{settings && !hasChanges ? 'Tersimpan' : 'Belum Tersimpan'}</span>
                            </div>
                            <div className="settings-summary-list">
                                <div><span>Cabang</span><strong>{selectedBranch?.Name || '-'}</strong></div>
                                <div><span>Pengingat Kelanjutan</span><strong>{form.reminderDays ? `H-${form.reminderDays}` : '-'}</strong></div>
                                <div><span>Batas Konfirmasi</span><strong>{form.confirmationDays ? `H-${form.confirmationDays}` : '-'}</strong></div>
                                <div><span>Batas Pembatalan</span><strong>{form.cancellationDays ? `H-${form.cancellationDays}` : '-'}</strong></div>
                                <div><span>Rekening Penerima</span><strong>{formatAccountForSummary(form.bankAccount)}</strong></div>
                                <div>
                                    <span>Status Data</span>
                                    <strong className={settings && !hasChanges ? 'settings-summary-active' : 'settings-summary-default'}>
                                        <span />{settings && !hasChanges ? 'Tersimpan di server' : 'Ada perubahan'}
                                    </strong>
                                </div>
                            </div>
                        </section>

                        <section className="settings-side-card">
                            <div className="settings-side-heading">
                                <h3><Building2 size={16} /> Informasi Cabang</h3>
                                <span className="settings-side-caption"><Building2 size={12} /> Cabang & Kamar</span>
                            </div>
                            <div className="settings-branch-info">
                                <div className="settings-branch-identity">
                                    <div className="settings-branch-logo"><Building2 size={20} /></div>
                                    <div>
                                        <strong>{selectedBranch?.Name || '-'}</strong>
                                        <span>{selectedBranch?.Address || '-'}</span>
                                    </div>
                                    <span className="settings-branch-type">{selectedBranch ? `Kost ${formatBranchType(selectedBranch.BoardingType)}` : '-'}</span>
                                </div>
                                <div className="settings-branch-stats">
                                    <div><span>Total Kamar</span><strong>{selectedBranch?.TotalRooms ?? 0} Kamar</strong></div>
                                    <div><span>Kode Cabang</span><strong>{selectedBranch?.BranchCode || '-'}</strong></div>
                                </div>
                                <p>Data identitas cabang berasal dari backend melalui endpoint daftar cabang.</p>
                            </div>
                        </section>

                        <section className="settings-side-card settings-policy-card">
                            <div className="settings-policy-top"><span>KETENTUAN BOOKING</span><CalendarDays size={18} /></div>
                            <h3>Kebijakan Pembatalan</h3>
                            <div className="settings-policy-highlight">
                                <div>
                                    <span>Batas Pembatalan</span>
                                    <strong>{form.cancellationDays ? `H-${form.cancellationDays} Hari` : '-'}</strong>
                                    <small>Hari kalender sebelum check-in</small>
                                </div>
                                <div className="settings-policy-calendar"><CalendarDays size={23} /></div>
                            </div>
                            <p>Pembatalan booking mengikuti batas waktu yang disimpan pada pengaturan cabang ini.</p>
                        </section>
                    </div>
                </div>

                {showConfirm && (
                    <div className="settings-modal-overlay" onClick={() => !saving && setShowConfirm(false)}>
                        <div className="settings-confirm-modal" onClick={event => event.stopPropagation()}>
                            <div className="settings-confirm-icon"><Save size={22} /></div>
                            <h3>Simpan Perubahan Pengaturan?</h3>
                            <p>Perubahan akan disimpan ke pengaturan cabang <strong>{selectedBranch?.Name}</strong> pada server.</p>
                            <div className="settings-confirm-actions">
                                <button type="button" className="settings-cancel-btn" onClick={() => setShowConfirm(false)} disabled={saving}>Batal</button>
                                <button type="button" className="settings-confirm-btn" onClick={() => void handleConfirmSave()} disabled={saving}>
                                    {saving ? 'Menyimpan...' : 'Ya, Simpan'}
                                </button>
                            </div>
                        </div>
                    </div>
                )}
            </div>
        </OwnerLayout>
    )
}

export default SettingsPage
