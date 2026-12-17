import PageBreadcrumb from '../../components/common/page-breadcrumb'
import { decodeRentPeriod, encodeRentPeriod, isValidRentPeriod, type RentPeriodUnit } from '../../constants/rent-period'
import RentPeriodOptions from '../../components/common/rent-period-options'
import { useEffect, useMemo, useState } from 'react'
import {
    Users,
    CalendarDays,
    CheckCircle2,
    XCircle,
    Clock3,
    Search,
    MessageCircle,
    Copy,
    ExternalLink,
    RefreshCw,
    AlertTriangle,
    Building2,
    CalendarCheck,
    Save,
    X,
} from 'lucide-react'

import OwnerLayout from '../../layouts/owner-layout'
import { getBranchesApi, type BranchApi } from '../../services/branches'
import {
    getContinuationsDueApi,
    getContinuationWhatsAppApi,
    setContinuationStatusApi,
    type ContinuationApi,
    type ContinuationStatusApi,
    type ContinuationWhatsAppApi,
} from '../../services/continuations'

type StatusFilter = 'ALL' | ContinuationStatusApi

type ContinuationItem = Omit<ContinuationApi, 'ContinuationStatus'> & {
    ContinuationStatus: ContinuationStatusApi
    daysUntilEnd: number
    deadlineDate: string
    deadlineOverdue: boolean
    reminderDue: boolean
    reminderDays: number
    branchCode: string
}

const ACTIVE_BRANCH_KEY = 'aprilia_kost_active_branch'
const ALL_BRANCHES = 'ALL'

const currencyDate = (value: string) => {
    if (!value) return '-'
    const datePart = value.slice(0, 10)
    const [year, month, day] = datePart.split('-').map(Number)
    if (!year || !month || !day) return '-'

    return new Date(year, month - 1, day).toLocaleDateString('id-ID', {
        day: '2-digit',
        month: 'long',
        year: 'numeric',
    })
}

const localDateString = (date: Date) => {
    const year = date.getFullYear()
    const month = String(date.getMonth() + 1).padStart(2, '0')
    const day = String(date.getDate()).padStart(2, '0')
    return `${year}-${month}-${day}`
}

const addDays = (value: string, days: number) => {
    const datePart = value.slice(0, 10)
    const [year, month, day] = datePart.split('-').map(Number)
    if (!year || !month || !day) return ''

    const date = new Date(year, month - 1, day)
    date.setDate(date.getDate() + days)
    return localDateString(date)
}

const getDayDifference = (target: string, current: string) => {
    const targetPart = target.slice(0, 10)
    const currentPart = current.slice(0, 10)
    const [ty, tm, td] = targetPart.split('-').map(Number)
    const [cy, cm, cd] = currentPart.split('-').map(Number)
    if (!ty || !tm || !td || !cy || !cm || !cd) return 0

    const targetUtc = Date.UTC(ty, tm - 1, td)
    const currentUtc = Date.UTC(cy, cm - 1, cd)
    return Math.round((targetUtc - currentUtc) / 86_400_000)
}

const toBoolean = (value: boolean | number | null | undefined) =>
    value === true || value === 1

const normalizeStatus = (value: string | null | undefined): ContinuationStatusApi => {
    if (value === 'LANJUT' || value === 'TIDAK_LANJUT') return value
    return 'BELUM_MENJAWAB'
}

const statusLabel = (status: ContinuationStatusApi) => {
    switch (status) {
        case 'LANJUT':
            return 'Lanjut'
        case 'TIDAK_LANJUT':
            return 'Tidak Lanjut'
        default:
            return 'Belum Menjawab'
    }
}

const getEndDateLabel = (days: number) => {
    if (days < 0) return `Lewat ${Math.abs(days)} hari`
    if (days === 0) return 'Hari ini'
    if (days === 1) return 'H-1'
    return `H-${days}`
}

const errorMessage = (error: unknown, fallback: string) =>
    error instanceof Error && error.message ? error.message : fallback

const escapeCsv = (value: unknown) => {
    const text = String(value ?? '')
    return `"${text.replace(/"/g, '""')}"`
}

function ContinuationsPage() {
    const [branches, setBranches] = useState<BranchApi[]>([])
    const [branchesLoaded, setBranchesLoaded] = useState(false)
    const [branchLoadError, setBranchLoadError] = useState('')
    const [records, setRecords] = useState<ContinuationApi[]>([])
    const [loading, setLoading] = useState(true)
    const [refreshing, setRefreshing] = useState(false)
    const [saving, setSaving] = useState(false)
    const [loadingWhatsApp, setLoadingWhatsApp] = useState(false)

    const [activeBranch, setActiveBranch] = useState(
        () => localStorage.getItem(ACTIVE_BRANCH_KEY) || ALL_BRANCHES,
    )
    const [branchFilter, setBranchFilter] = useState(
        () => localStorage.getItem(ACTIVE_BRANCH_KEY) || ALL_BRANCHES,
    )
    const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL')
    const [search, setSearch] = useState('')
    const [selectedId, setSelectedId] = useState<string | null>(null)
    const [draftStatus, setDraftStatus] =
        useState<ContinuationStatusApi>('BELUM_MENJAWAB')
    const [draftPeriod, setDraftPeriod] = useState<number>(3)
    const [draftPeriodUnit, setDraftPeriodUnit] = useState<RentPeriodUnit>('BULAN')

    const [whatsAppData, setWhatsAppData] =
        useState<ContinuationWhatsAppApi | null>(null)
    const [messageCopied, setMessageCopied] = useState(false)
    const [feedback, setFeedback] = useState('')
    const [error, setError] = useState('')
    const [reloadKey, setReloadKey] = useState(0)

    const today = localDateString(new Date())

    useEffect(() => {
        let cancelled = false

        const loadBranches = async () => {
            try {
                const data = await getBranchesApi()
                if (!cancelled) {
                    setBranches(data)
                    setBranchLoadError('')
                }
            } catch (err) {
                if (!cancelled) {
                    setBranchLoadError(
                        errorMessage(err, 'Gagal mengambil daftar cabang dari server.'),
                    )
                }
            } finally {
                if (!cancelled) setBranchesLoaded(true)
            }
        }

        void loadBranches()
        return () => {
            cancelled = true
        }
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
            setSelectedId(null)
            setWhatsAppData(null)
            setError('')
            setFeedback('')
        }

        const handleStorageChange = (event: StorageEvent) => {
            if (event.key === null || event.key === ACTIVE_BRANCH_KEY) {
                const nextBranch =
                    localStorage.getItem(ACTIVE_BRANCH_KEY) || ALL_BRANCHES
                setActiveBranch(nextBranch)
                setBranchFilter(nextBranch)
                setSelectedId(null)
                setWhatsAppData(null)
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
        if (branchLoadError) {
            setLoading(false)
            return
        }

        let cancelled = false
        const loadContinuations = async () => {
            setLoading(true)
            setError('')

            try {
                let branchId: string | undefined
                if (activeBranch !== ALL_BRANCHES) {
                    const selectedBranch = branches.find(
                        (branch) => branch.BranchCode === activeBranch,
                    )
                    if (!selectedBranch) {
                        throw new Error(
                            'Cabang aktif tidak ditemukan pada data cabang dari server. Pilih ulang cabang dari menu atas.',
                        )
                    }
                    branchId = selectedBranch.BranchId
                }

                const data = await getContinuationsDueApi({ branchId })
                if (!cancelled) setRecords(data)
            } catch (err) {
                if (!cancelled) {
                    setRecords([])
                    setError(
                        errorMessage(err, 'Gagal mengambil data kelanjutan sewa.'),
                    )
                }
            } finally {
                if (!cancelled) {
                    setLoading(false)
                    setRefreshing(false)
                }
            }
        }

        void loadContinuations()
        return () => {
            cancelled = true
        }
    }, [branches, branchesLoaded, branchLoadError, activeBranch, reloadKey])

    const availableBranches = useMemo(() => {
        if (activeBranch === ALL_BRANCHES) return branches
        return branches.filter((branch) => branch.BranchCode === activeBranch)
    }, [branches, activeBranch])

    const effectiveBranch =
        activeBranch === ALL_BRANCHES ? branchFilter : activeBranch

    const continuationItems = useMemo<ContinuationItem[]>(() => {
        return records.map((record) => {
            const branch = branches.find(
                (item) => item.BranchId === record.BranchId,
            )
            const endDate = String(record.EndDate || '').slice(0, 10)
            const status = normalizeStatus(record.ContinuationStatus)
            const confirmationDays = Number(record.ConfirmationDays || 1)

            return {
                ...record,
                ContinuationStatus: status,
                daysUntilEnd: getDayDifference(endDate, today),
                deadlineDate: addDays(endDate, -confirmationDays),
                deadlineOverdue: toBoolean(record.DecisionOverdue),
                reminderDue: toBoolean(record.ReminderDue),
                reminderDays: Number(record.ReminderDays || 14),
                branchCode: branch?.BranchCode || '',
            }
        })
    }, [records, branches, today])

    const branchItems = useMemo(() => {
        if (effectiveBranch === ALL_BRANCHES) return continuationItems
        return continuationItems.filter(
            (item) => item.branchCode === effectiveBranch,
        )
    }, [continuationItems, effectiveBranch])

    const filteredItems = useMemo(() => {
        const keyword = search.toLowerCase().trim()
        return branchItems
            .filter((item) => {
                const matchesSearch =
                    !keyword ||
                    item.ResidentName.toLowerCase().includes(keyword) ||
                    item.RoomNo.toLowerCase().includes(keyword) ||
                    item.BranchName.toLowerCase().includes(keyword)
                const matchesStatus =
                    statusFilter === 'ALL' ||
                    item.ContinuationStatus === statusFilter
                return matchesSearch && matchesStatus
            })
            .sort((a, b) => a.daysUntilEnd - b.daysUntilEnd)
    }, [branchItems, search, statusFilter])

    const selectedItem =
        filteredItems.find((item) => item.ResidentId === selectedId) ||
        filteredItems[0] ||
        null

    const currentDraftStatus =
        selectedId === null
            ? selectedItem?.ContinuationStatus || draftStatus
            : draftStatus

    const totalContinue = branchItems.filter(
        (item) => item.ContinuationStatus === 'LANJUT',
    ).length
    const totalNotContinue = branchItems.filter(
        (item) => item.ContinuationStatus === 'TIDAK_LANJUT',
    ).length
    const totalUnanswered = branchItems.filter(
        (item) => item.ContinuationStatus === 'BELUM_MENJAWAB',
    ).length
    const totalOverdue = branchItems.filter(
        (item) => item.deadlineOverdue,
    ).length

    const handleSelectItem = (item: ContinuationItem) => {
        setSelectedId(item.ResidentId)
        setDraftStatus(item.ContinuationStatus)
        setDraftPeriod(3)
        setDraftPeriodUnit('BULAN')
        setWhatsAppData(null)
        setMessageCopied(false)
        setError('')
        setFeedback('')
    }

    const handleSaveDecision = async () => {
        if (!selectedItem || saving) return
        setError('')
        setFeedback('')

        if (
            currentDraftStatus !== 'LANJUT' &&
            currentDraftStatus !== 'TIDAK_LANJUT' &&
            currentDraftStatus !== 'BELUM_MENJAWAB'
        ) {
            setError('Pilih status kelanjutan yang valid.')
            return
        }

        if (currentDraftStatus === 'LANJUT' && !isValidRentPeriod(draftPeriod, draftPeriodUnit)) {
            setError('Durasi sewa hanya boleh 1-6 hari, 1-3 minggu, atau 1, 3, 6 bulan.')
            return
        }

        setSaving(true)
        try {
            const result = await setContinuationStatusApi(
                selectedItem.ResidentId,
                currentDraftStatus === 'LANJUT'
                    ? { status: currentDraftStatus, nextPeriodMonths: draftPeriod, nextPeriodUnit: draftPeriodUnit }
                    : { status: currentDraftStatus },
            )

            setFeedback(
                result.invoiceId
                    ? `${result.message}. Tagihan dibuat dengan ID ${result.invoiceId}.`
                    : result.message,
            )
            setSelectedId(null)
            setWhatsAppData(null)
            setReloadKey((value) => value + 1)
        } catch (err) {
            setError(errorMessage(err, 'Keputusan kelanjutan gagal disimpan.'))
        } finally {
            setSaving(false)
        }
    }

    const handleLoadWhatsApp = async () => {
        if (!selectedItem || loadingWhatsApp) return
        setError('')
        setWhatsAppData(null)
        setMessageCopied(false)
        setLoadingWhatsApp(true)

        try {
            const data = await getContinuationWhatsAppApi(selectedItem.ResidentId)
            setWhatsAppData(data)
        } catch (err) {
            setError(errorMessage(err, 'Tautan WhatsApp gagal dibuat.'))
        } finally {
            setLoadingWhatsApp(false)
        }
    }

    const handleCopyMessage = async () => {
        if (!whatsAppData?.message) return
        try {
            await navigator.clipboard.writeText(whatsAppData.message)
            setMessageCopied(true)
        } catch {
            window.prompt('Salin pesan pengingat berikut:', whatsAppData.message)
        }
    }

    const handleExport = () => {
        const header = [
            'Nama Penghuni',
            'Cabang',
            'Nomor Kamar',
            'Tanggal Akhir Sewa',
            'Hari Menuju Akhir Sewa',
            'Status Kelanjutan',
            'Batas Konfirmasi',
        ]
        const rows = filteredItems.map((item) => [
            item.ResidentName,
            item.BranchName,
            item.RoomNo,
            // EndDate berasal dari kolom DATE (dikirim sebagai "2027-01-01T00:00:00.000Z").
            // Ambil bagian tanggal saja tanpa konversi Date agar tidak bergeser zona waktu,
            // sama dengan format kolom Batas Konfirmasi (YYYY-MM-DD).
            String(item.EndDate || '').slice(0, 10),
            item.daysUntilEnd,
            statusLabel(item.ContinuationStatus),
            item.deadlineDate,
        ])
        const csv = [
            header.map(escapeCsv).join(';'),
            ...rows.map((row) => row.map(escapeCsv).join(';')),
        ].join('\n')
        const blob = new Blob(['\uFEFF' + csv], {
            type: 'text/csv;charset=utf-8;',
        })
        const url = URL.createObjectURL(blob)
        const link = document.createElement('a')
        link.href = url
        link.download = `kelanjutan-sewa-${today}.csv`
        link.click()
        URL.revokeObjectURL(url)
    }

    const handleRefresh = () => {
        setRefreshing(true)
        setWhatsAppData(null)
        setReloadKey((value) => value + 1)
    }


    return (
        <OwnerLayout>
            <div className="continuation-page">
                <PageBreadcrumb items={['Finansial & Kontrol', 'Kelanjutan Sewa']} />

                <div className="continuation-heading">
                    <div>
                        <h1>Konfirmasi Kelanjutan Sewa</h1>
                        <p>
                            Pantau keputusan penghuni menjelang akhir masa sewa dan catat status kelanjutannya.
                        </p>
                    </div>
                    <div className="continuation-heading-actions">
                        <button
                            type="button"
                            className="continuation-btn continuation-btn-light"
                            onClick={handleExport}
                            disabled={filteredItems.length === 0}
                        >
                            <RefreshCw size={16} />
                            Ekspor Rekap
                        </button>
                        <button
                            type="button"
                            className="continuation-btn continuation-btn-light"
                            onClick={handleRefresh}
                            disabled={loading || refreshing}
                        >
                            <RefreshCw size={16} />
                            {refreshing ? 'Memuat...' : 'Muat Ulang'}
                        </button>
                    </div>
                </div>

                {feedback && (
                    <div className="continuation-feedback">
                        <CheckCircle2 size={17} />
                        <span>{feedback}</span>
                        <button type="button" onClick={() => setFeedback('')} aria-label="Tutup pesan">
                            <X size={15} />
                        </button>
                    </div>
                )}

                {(branchLoadError || error) && (
                    <div className="continuation-error">
                        <AlertTriangle size={15} />
                        <span>{branchLoadError || error}</span>
                    </div>
                )}

                <section className="continuation-summary-grid">
                    <div className="continuation-summary-card">
                        <div className="continuation-summary-top">
                            <span>Mendekati Akhir Sewa</span>
                            <div className="continuation-summary-icon purple"><Users size={19} /></div>
                        </div>
                        <h2>{branchItems.length} Penghuni</h2>
                        <p>Data sesuai periode pengingat backend</p>
                    </div>
                    <div className="continuation-summary-card">
                        <div className="continuation-summary-top">
                            <span>Sudah Konfirmasi Lanjut</span>
                            <div className="continuation-summary-icon green"><CheckCircle2 size={19} /></div>
                        </div>
                        <h2>{totalContinue} Penghuni</h2>
                        <p>Memilih memperpanjang masa sewa</p>
                    </div>
                    <div className="continuation-summary-card">
                        <div className="continuation-summary-top">
                            <span>Tidak Lanjut</span>
                            <div className="continuation-summary-icon pink"><XCircle size={19} /></div>
                        </div>
                        <h2>{totalNotContinue} Penghuni</h2>
                        <p>Telah menyampaikan tidak lanjut</p>
                    </div>
                    <div className="continuation-summary-card">
                        <div className="continuation-summary-top">
                            <span>Belum Menjawab</span>
                            <div className="continuation-summary-icon red"><AlertTriangle size={19} /></div>
                        </div>
                        <h2>{totalUnanswered} Penghuni</h2>
                        <p>{totalOverdue} melewati batas konfirmasi</p>
                    </div>
                </section>

                <section className="continuation-filter-card">
                    <div className="continuation-filter-grid">
                        <div className="continuation-search">
                            <Search size={17} />
                            <input
                                type="text"
                                placeholder="Cari nama penghuni atau nomor kamar..."
                                value={search}
                                onChange={(event) => {
                                    setSearch(event.target.value)
                                    setSelectedId(null)
                                    setWhatsAppData(null)
                                }}
                            />
                            {search && (
                                <button type="button" onClick={() => setSearch('')} aria-label="Hapus pencarian">
                                    <X size={15} />
                                </button>
                            )}
                        </div>

                        <select
                            aria-label="Filter cabang"
                            value={effectiveBranch}
                            disabled={activeBranch !== ALL_BRANCHES}
                            onChange={(event) => {
                                setBranchFilter(event.target.value)
                                setSelectedId(null)
                                setWhatsAppData(null)
                            }}
                        >
                            <option value="ALL">Semua Cabang</option>
                            {availableBranches.map((branch) => (
                                <option key={branch.BranchId} value={branch.BranchCode}>
                                    {branch.Name}
                                </option>
                            ))}
                        </select>

                        <button
                            type="button"
                            className="continuation-reset-btn"
                            onClick={() => {
                                setSearch('')
                                setBranchFilter(activeBranch)
                                setStatusFilter('ALL')
                                setSelectedId(null)
                                setWhatsAppData(null)
                            }}
                            title="Atur ulang filter"
                        >
                            <RefreshCw size={16} />
                        </button>
                    </div>

                    <div className="continuation-tabs">
                        {[
                            { value: 'ALL', label: 'Semua Status' },
                            { value: 'LANJUT', label: 'Ya, Lanjut' },
                            { value: 'TIDAK_LANJUT', label: 'Tidak Lanjut' },
                            { value: 'BELUM_MENJAWAB', label: 'Belum Menjawab' },
                        ].map((tab) => (
                            <button
                                key={tab.value}
                                type="button"
                                className={statusFilter === tab.value ? 'active' : ''}
                                onClick={() => {
                                    setStatusFilter(tab.value as StatusFilter)
                                    setSelectedId(null)
                                    setWhatsAppData(null)
                                }}
                            >
                                {tab.label}
                            </button>
                        ))}
                    </div>
                </section>

                <section className="continuation-content-grid">
                    <div className="continuation-list-card">
                        <div className="continuation-list-heading">
                            <div>
                                <h3><CalendarDays size={17} /> Penghuni Mendekati Akhir Sewa</h3>
                                <p>Pilih penghuni untuk melihat dan memperbarui keputusan kelanjutan.</p>
                            </div>
                            <span>{filteredItems.length} Penghuni</span>
                        </div>

                        {loading ? (
                            <div className="continuation-empty">
                                <RefreshCw size={30} />
                                <strong>Memuat data kelanjutan...</strong>
                            </div>
                        ) : filteredItems.length === 0 ? (
                            <div className="continuation-empty">
                                <CalendarCheck size={36} />
                                <strong>Tidak Ada Data Kelanjutan</strong>
                                <p>Tidak ada penghuni yang mendekati akhir masa sewa pada filter yang dipilih.</p>
                            </div>
                        ) : (
                            <div className="continuation-list">
                                {filteredItems.map((item) => (
                                    <button
                                        type="button"
                                        key={item.ResidentId}
                                        className={`continuation-list-item ${selectedItem?.ResidentId === item.ResidentId ? 'selected' : ''}`}
                                        onClick={() => handleSelectItem(item)}
                                    >
                                        <div className="continuation-avatar">
                                            {item.ResidentName.charAt(0).toUpperCase()}
                                        </div>
                                        <div className="continuation-resident-info">
                                            <strong>{item.ResidentName}</strong>
                                            <span>{item.RoomNo} · {item.BranchName}</span>
                                            <small>Akhir sewa: {currencyDate(item.EndDate)}</small>
                                        </div>
                                        <div className="continuation-list-status">
                                            <span className={`continuation-status-badge ${item.ContinuationStatus === 'LANJUT' ? 'status-continue' : item.ContinuationStatus === 'TIDAK_LANJUT' ? 'status-stop' : 'status-pending'}`}>
                                                {statusLabel(item.ContinuationStatus)}
                                            </span>
                                            <small className={item.deadlineOverdue ? 'deadline-danger' : ''}>
                                                {item.deadlineOverdue ? 'Lewat batas' : getEndDateLabel(item.daysUntilEnd)}
                                            </small>
                                        </div>
                                    </button>
                                ))}
                            </div>
                        )}

                        <div className="continuation-list-footer">
                            Menampilkan {filteredItems.length} dari {branchItems.length} penghuni.
                        </div>
                    </div>

                    <aside className="continuation-detail-card">
                        {!selectedItem ? (
                            <div className="continuation-detail-empty">
                                <Users size={36} />
                                <strong>Detail Kelanjutan Penghuni</strong>
                                <p>Pilih penghuni dari daftar untuk melihat detail dan mencatat keputusan.</p>
                            </div>
                        ) : (
                            <>
                                <div className="continuation-detail-header">
                                    <div>
                                        <span>DETAIL PENGHUNI</span>
                                        <h3>{selectedItem.ResidentName}</h3>
                                        <p>Kamar {selectedItem.RoomNo} · {selectedItem.BranchName}</p>
                                    </div>
                                    <div className="continuation-detail-avatar">
                                        {selectedItem.ResidentName.charAt(0).toUpperCase()}
                                    </div>
                                </div>

                                <div className="continuation-detail-body">
                                    <div className="continuation-detail-row">
                                        <span>Tanggal Akhir Sewa</span>
                                        <strong>{currencyDate(selectedItem.EndDate)}</strong>
                                    </div>
                                    <div className="continuation-detail-row">
                                        <span>Status Saat Ini</span>
                                        <strong>{statusLabel(selectedItem.ContinuationStatus)}</strong>
                                    </div>
                                    <div className="continuation-detail-row">
                                        <span>Jadwal Pengingat</span>
                                        <strong>H-{selectedItem.reminderDays}</strong>
                                    </div>
                                    <div className="continuation-detail-row">
                                        <span>Batas Konfirmasi</span>
                                        <strong className={selectedItem.deadlineOverdue ? 'continuation-danger' : ''}>
                                            {currencyDate(selectedItem.deadlineDate)}
                                        </strong>
                                    </div>

                                    {selectedItem.deadlineOverdue && (
                                        <div className="continuation-deadline-warning">
                                            <AlertTriangle size={16} />
                                            <span>
                                                Penghuni belum menjawab hingga batas konfirmasi. Kamar tetap tercatat aktif sampai proses check-out dilakukan.
                                            </span>
                                        </div>
                                    )}

                                    <div className="continuation-decision-section">
                                        <h4>Catat Keputusan Penghuni</h4>
                                        <div className="continuation-decision-options">
                                            <button
                                                type="button"
                                                className={currentDraftStatus === 'LANJUT' ? 'decision-option selected' : 'decision-option'}
                                                onClick={() => {
                                                    setSelectedId(selectedItem.ResidentId)
                                                    setDraftStatus('LANJUT')
                                                    setError('')
                                                }}
                                            >
                                                <CheckCircle2 size={17} />
                                                <span>Ya, Lanjut</span>
                                            </button>
                                            <button
                                                type="button"
                                                className={currentDraftStatus === 'TIDAK_LANJUT' ? 'decision-option selected' : 'decision-option'}
                                                onClick={() => {
                                                    setSelectedId(selectedItem.ResidentId)
                                                    setDraftStatus('TIDAK_LANJUT')
                                                    setError('')
                                                }}
                                            >
                                                <XCircle size={17} />
                                                <span>Tidak Lanjut</span>
                                            </button>
                                            <button
                                                type="button"
                                                className={currentDraftStatus === 'BELUM_MENJAWAB' ? 'decision-option selected' : 'decision-option'}
                                                onClick={() => {
                                                    setSelectedId(selectedItem.ResidentId)
                                                    setDraftStatus('BELUM_MENJAWAB')
                                                    setError('')
                                                }}
                                            >
                                                <Clock3 size={17} />
                                                <span>Menunggu</span>
                                            </button>
                                        </div>

                                        {currentDraftStatus === 'LANJUT' && (
                                            <div className="continuation-period-field">
                                                <label htmlFor="next-period">Periode Sewa Berikutnya</label>
                                                <select
                                                    id="next-period"
                                                    value={encodeRentPeriod(draftPeriod, draftPeriodUnit)}
                                                    onChange={(event) => {
                                                        const { period, unit } = decodeRentPeriod(event.target.value)
                                                        setDraftPeriod(period)
                                                        setDraftPeriodUnit(unit)
                                                    }}
                                                >
                                                    <RentPeriodOptions />
                                                </select>
                                                <p className="continuation-manual-note">
                                                    Tagihan perpanjangan akan diterbitkan backend menggunakan harga sewa kamar yang tersimpan.
                                                </p>
                                            </div>
                                        )}

                                        <button
                                            type="button"
                                            className="continuation-save-btn"
                                            onClick={handleSaveDecision}
                                            disabled={saving || loading}
                                        >
                                            <Save size={16} />
                                            {saving ? 'Menyimpan...' : 'Simpan Keputusan'}
                                        </button>
                                    </div>

                                    <div className="continuation-message-section">
                                        <h4><MessageCircle size={16} /> Komposer WhatsApp</h4>
                                        {whatsAppData ? (
                                            <div className="continuation-message-preview">{whatsAppData.message}</div>
                                        ) : (
                                            <div className="continuation-message-preview">
                                                Buat tautan untuk mengambil pesan pengingat dari backend.
                                            </div>
                                        )}

                                        {!selectedItem.ResidentWhatsApp ? (
                                            <div className="continuation-error">
                                                <AlertTriangle size={15} /> Nomor WhatsApp penghuni belum tersedia.
                                            </div>
                                        ) : !whatsAppData ? (
                                            <button
                                                type="button"
                                                className="continuation-copy-btn"
                                                onClick={handleLoadWhatsApp}
                                                disabled={loadingWhatsApp}
                                            >
                                                <MessageCircle size={15} />
                                                {loadingWhatsApp ? 'Membuat tautan...' : 'Buat Tautan WhatsApp'}
                                            </button>
                                        ) : (
                                            <>
                                                <button type="button" className="continuation-copy-btn" onClick={handleCopyMessage}>
                                                    <Copy size={15} />
                                                    {messageCopied ? 'Pesan Tersalin' : 'Salin Pesan'}
                                                </button>
                                                <a
                                                    href={whatsAppData.whatsappUrl}
                                                    target="_blank"
                                                    rel="noreferrer"
                                                    className="continuation-whatsapp-btn"
                                                >
                                                    <MessageCircle size={16} />
                                                    Kirim via WhatsApp
                                                    <ExternalLink size={14} />
                                                </a>
                                            </>
                                        )}
                                        <p className="continuation-manual-note">
                                            <AlertTriangle size={13} />
                                            Tautan hanya membuka draf pesan. Pengiriman tetap dilakukan manual oleh pemilik.
                                        </p>
                                    </div>
                                </div>
                            </>
                        )}
                    </aside>
                </section>

                <section className="continuation-policy">
                    <div className="continuation-policy-icon"><Building2 size={19} /></div>
                    <div>
                        <strong>Kebijakan Kelanjutan Masa Sewa</strong>
                        <p>
                            Pengingat dan batas konfirmasi mengikuti nilai ConfirmationDays dan ReminderDays yang dikirim backend. Penghuni yang belum menjawab tetap tercatat aktif sampai pemilik memproses check-out.
                        </p>
                    </div>
                </section>
            </div>
        </OwnerLayout>
    )
}

export default ContinuationsPage
