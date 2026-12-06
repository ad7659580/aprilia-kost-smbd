import { useEffect, useMemo, useState } from 'react'
import {
    AlertTriangle,
    Search,
    Users,
    Wallet,
    Clock3,
    MessageCircle,
    Copy,
    ExternalLink,
    X,
    RefreshCw,
    Building2,
    ReceiptText,
} from 'lucide-react'

import OwnerLayout from '../../layouts/owner-layout'
import { getBranchesApi, type BranchApi } from '../../services/branches'
import { getArrearsApi, getArrearsWhatsAppApi, type ArrearsWhatsAppApi } from '../../services/arrears'
import { getInvoicesApi } from '../../services/invoices'

const ACTIVE_BRANCH_KEY = 'aprilia_kost_active_branch'
const ALL_BRANCHES = 'ALL'

type ArrearsItem = {
    invoiceId: string
    residentId: string
    residentName: string
    whatsapp: string
    roomNo: string
    branchCode: string
    branchName: string
    amount: number
    dueDate: string
    overdueDays: number
    periodStart: string
    periodEnd: string
}

const currency = (value: number) =>
    new Intl.NumberFormat('id-ID', {
        style: 'currency',
        currency: 'IDR',
        maximumFractionDigits: 0,
    }).format(value)

const localDateString = (date: Date) => {
    const year = date.getFullYear()
    const month = String(date.getMonth() + 1).padStart(2, '0')
    const day = String(date.getDate()).padStart(2, '0')

    return `${year}-${month}-${day}`
}

const formatDate = (value: string) => {
    if (!value || value === '-') return '-'

    return new Date(`${value.slice(0, 10)}T00:00:00`).toLocaleDateString(
        'id-ID',
        {
            day: '2-digit',
            month: 'long',
            year: 'numeric',
        },
    )
}

const normalizeWhatsapp = (number: string) => {
    let cleaned = String(number || '').replace(/\D/g, '')

    if (cleaned.startsWith('0')) {
        cleaned = `62${cleaned.slice(1)}`
    } else if (cleaned.startsWith('8')) {
        cleaned = `62${cleaned}`
    }

    return cleaned
}

function ArrearsPage() {
    const [branches, setBranches] = useState<BranchApi[]>([])
    const [arrears, setArrears] = useState<ArrearsItem[]>([])
    const [activeBranch, setActiveBranch] = useState(
        () => localStorage.getItem(ACTIVE_BRANCH_KEY) || ALL_BRANCHES
    )
    const [branchFilter, setBranchFilter] = useState(
        () => localStorage.getItem(ACTIVE_BRANCH_KEY) || ALL_BRANCHES
    )
    const [search, setSearch] = useState('')
    const [agingFilter, setAgingFilter] = useState('ALL')
    const [selectedId, setSelectedId] = useState<string | null>(null)
    const [messageCopied, setMessageCopied] = useState(false)
    const [isLoadingData, setIsLoadingData] = useState(true)
    const [loadError, setLoadError] = useState('')
    const [whatsappData, setWhatsappData] = useState<ArrearsWhatsAppApi | null>(null)
    const [isLoadingWhatsapp, setIsLoadingWhatsapp] = useState(false)
    const [whatsappError, setWhatsappError] = useState('')

    const today = localDateString(new Date())

    const refreshData = async () => {
        setIsLoadingData(true)
        setLoadError('')

        try {
            const [branchRows, arrearsRows, invoiceRows] = await Promise.all([
                getBranchesApi(),
                getArrearsApi(),
                getInvoicesApi(),
            ])

            const periodsByInvoice = new Map(
                invoiceRows.map(invoice => [
                    invoice.InvoiceId,
                    {
                        startDate: invoice.StartDate,
                        endDate: invoice.EndDate,
                    },
                ]),
            )

            const mappedArrears: ArrearsItem[] = arrearsRows.map(row => {
                const branch = branchRows.find(
                    item => item.BranchId === row.BranchId,
                )
                const period = periodsByInvoice.get(row.InvoiceId)

                return {
                    invoiceId: row.InvoiceId,
                    residentId: row.ResidentId,
                    residentName: row.ResidentName,
                    whatsapp: row.ResidentWhatsApp || '',
                    roomNo: row.RoomNo,
                    branchCode: branch?.BranchCode || row.BranchId,
                    branchName: row.BranchName,
                    amount: Number(row.AmountDue || 0),
                    dueDate: String(row.DueDate).slice(0, 10),
                    overdueDays: Number(row.OverdueDays || 0),
                    periodStart: period?.startDate || '',
                    periodEnd: period?.endDate || '',
                }
            })

            setBranches(branchRows)
            setArrears(mappedArrears)
        } catch (error) {
            setLoadError(
                error instanceof Error
                    ? error.message
                    : 'Gagal memuat data tunggakan dari server.',
            )
        } finally {
            setIsLoadingData(false)
        }
    }

    useEffect(() => {
        void refreshData()

        const handleBranchChange = (event: Event) => {
            const customEvent = event as CustomEvent<{ branchCode?: string }>
            const branchCode =
                customEvent.detail?.branchCode ||
                localStorage.getItem(ACTIVE_BRANCH_KEY) ||
                ALL_BRANCHES

            setActiveBranch(branchCode)
            setBranchFilter(branchCode)
            setSelectedId(null)
            void refreshData()
        }

        const handleStorageChange = (event: StorageEvent) => {
            if (event.key === ACTIVE_BRANCH_KEY || event.key === null) {
                const branchCode =
                    event.newValue ||
                    localStorage.getItem(ACTIVE_BRANCH_KEY) ||
                    ALL_BRANCHES

                setActiveBranch(branchCode)
                setBranchFilter(branchCode)
                setSelectedId(null)
                void refreshData()
            }
        }

        window.addEventListener('aprilia-kost-branch-change', handleBranchChange)
        window.addEventListener('storage', handleStorageChange)

        return () => {
            window.removeEventListener('aprilia-kost-branch-change', handleBranchChange)
            window.removeEventListener('storage', handleStorageChange)
        }
    }, [])

    const availableBranches = useMemo(() => {
        if (activeBranch === ALL_BRANCHES) return branches
        return branches.filter(branch => branch.BranchCode === activeBranch)
    }, [branches, activeBranch])

    const effectiveBranch =
        activeBranch === ALL_BRANCHES ? branchFilter : activeBranch

    const branchArrears = useMemo(
        () => arrears.filter(item =>
            effectiveBranch === ALL_BRANCHES || item.branchCode === effectiveBranch,
        ),
        [arrears, effectiveBranch],
    )

    const filteredArrears = useMemo(() => {
        return branchArrears.filter(item => {
            const keyword = search.toLowerCase().trim()
            const matchSearch =
                !keyword ||
                item.residentName.toLowerCase().includes(keyword) ||
                item.roomNo.toLowerCase().includes(keyword) ||
                item.branchName.toLowerCase().includes(keyword)

            const matchAging =
                agingFilter === 'ALL' ||
                (agingFilter === '7' && item.overdueDays <= 7) ||
                (agingFilter === '14' && item.overdueDays > 7 && item.overdueDays <= 14) ||
                (agingFilter === '15' && item.overdueDays > 14)

            return matchSearch && matchAging
        })
    }, [branchArrears, search, agingFilter])

    const selectedItem =
        filteredArrears.find(item => item.invoiceId === selectedId) ||
        filteredArrears[0] ||
        null

    const totalArrears = branchArrears.reduce(
        (total, item) => total + item.amount,
        0,
    )
    const oldestArrears = branchArrears.reduce(
        (max, item) => Math.max(max, item.overdueDays),
        0,
    )
    const totalResidents = new Set(branchArrears.map(item => item.residentId)).size

    useEffect(() => {
        if (!selectedItem?.whatsapp) {
            setWhatsappData(null)
            setWhatsappError('')
            setIsLoadingWhatsapp(false)
            return
        }

        let cancelled = false
        setWhatsappData(null)
        setWhatsappError('')
        setIsLoadingWhatsapp(true)

        getArrearsWhatsAppApi(selectedItem.invoiceId)
            .then(data => {
                if (!cancelled) setWhatsappData(data)
            })
            .catch(error => {
                if (!cancelled) {
                    setWhatsappError(
                        error instanceof Error
                            ? error.message
                            : 'Gagal membuat tautan WhatsApp.',
                    )
                }
            })
            .finally(() => {
                if (!cancelled) setIsLoadingWhatsapp(false)
            })

        return () => {
            cancelled = true
        }
    }, [selectedItem?.invoiceId, selectedItem?.whatsapp])

    const message = whatsappData?.message || (selectedItem
        ? [
            `Halo ${selectedItem.residentName},`,
            '',
            `Kami ingin mengingatkan bahwa tagihan sewa kamar ${selectedItem.roomNo} di ${selectedItem.branchName} masih memiliki tunggakan.`,
            '',
            `Periode sewa: ${formatDate(selectedItem.periodStart)} - ${formatDate(selectedItem.periodEnd)}`,
            `Tanggal jatuh tempo: ${formatDate(selectedItem.dueDate)}`,
            `Lama keterlambatan: ${selectedItem.overdueDays} hari`,
            `Nominal tunggakan: ${currency(selectedItem.amount)}`,
            '',
            'Mohon segera melakukan pembayaran dan mengirimkan konfirmasi kepada pengelola setelah pembayaran dilakukan.',
            '',
            'Silakan gunakan informasi rekening pembayaran yang telah diberikan oleh pengelola.',
            '',
            'Terima kasih atas perhatian dan kerja samanya.',
            'Aprilia Kost',
        ].join('\n')
        : '')

    const whatsappNumber = whatsappData?.phone || normalizeWhatsapp(selectedItem?.whatsapp || '')
    const whatsappUrl = whatsappData?.whatsappUrl || ''

    const handleCopyMessage = async () => {
        if (!message) return
        try {
            await navigator.clipboard.writeText(message)
            setMessageCopied(true)
            window.setTimeout(() => setMessageCopied(false), 2500)
        } catch {
            window.prompt('Salin pesan pengingat berikut:', message)
        }
    }

    const handleExport = () => {
        const header = [
            'Nama Penghuni',
            'Cabang',
            'Nomor Kamar',
            'Nomor WhatsApp',
            'Tanggal Jatuh Tempo',
            'Lama Tunggakan (Hari)',
            'Nominal Tunggakan',
        ]

        const escapeCsv = (value: string | number) => {
            const text = String(value ?? '')
            return /[;"\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
        }

        // Excel mengubah deretan digit panjang menjadi notasi ilmiah (6,2882E+13).
        // Rumus ="..." memaksa sel dibaca sebagai teks sehingga semua digit tetap utuh.
        const asExcelText = (value: string) => {
            const digits = String(value ?? '').replace(/[^\d+]/g, '')
            return digits ? `="${digits}"` : ''
        }

        const rows = filteredArrears.map(item => [
            escapeCsv(item.residentName),
            escapeCsv(item.branchName),
            escapeCsv(item.roomNo),
            asExcelText(item.whatsapp),
            escapeCsv(item.dueDate),
            escapeCsv(item.overdueDays),
            escapeCsv(item.amount),
        ])

        const csv = [header.join(';'), ...rows.map(row => row.join(';'))].join('\n')
        const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' })
        const url = URL.createObjectURL(blob)
        const link = document.createElement('a')
        link.href = url
        link.download = `daftar-tunggakan-${today}.csv`
        link.click()
        URL.revokeObjectURL(url)
    }

    return (
        <OwnerLayout>
            <div className="arrears-page">
                <div className="arrears-breadcrumb">
                    Dashboard <span>/</span> Finansial &amp; Kontrol <span>/</span>
                    <strong>Daftar Tunggakan</strong>
                </div>

                <div className="arrears-heading">
                    <div>
                        <span className="arrears-eyebrow">
                            <AlertTriangle size={15} />
                            FINANSIAL &amp; KONTROL
                        </span>

                        <h1>Daftar Tunggakan &amp; Pengingat</h1>

                        <p>
                            Pantau tagihan penghuni yang melewati jatuh tempo
                            dan siapkan pengingat pembayaran melalui WhatsApp.
                        </p>
                    </div>

                    <button
                        type="button"
                        className="arrears-export-btn"
                        onClick={handleExport}
                    >
                        <ReceiptText size={17} />
                        Ekspor Daftar
                    </button>
                </div>

                {isLoadingData && (
                    <p role="status">Memuat data tunggakan dari server...</p>
                )}

                {loadError && (
                    <p role="alert" className="arrears-warning">
                        {loadError}
                    </p>
                )}

                <section className="arrears-summary-grid">
                    <div className="arrears-summary-card">
                        <div className="arrears-summary-top">
                            <span>Total Penghuni Menunggak</span>
                            <div className="arrears-summary-icon purple">
                                <Users size={19} />
                            </div>
                        </div>

                        <h2>{totalResidents} Penghuni</h2>
                        <p>Penghuni dengan tagihan melewati jatuh tempo</p>
                    </div>

                    <div className="arrears-summary-card">
                        <div className="arrears-summary-top">
                            <span>Total Nominal Tunggakan</span>
                            <div className="arrears-summary-icon pink">
                                <Wallet size={19} />
                            </div>
                        </div>

                        <h2>{currency(totalArrears)}</h2>
                        <p>Akumulasi sisa tagihan yang belum lunas</p>
                    </div>

                    <div className="arrears-summary-card">
                        <div className="arrears-summary-top">
                            <span>Tunggakan Terlama</span>
                            <div className="arrears-summary-icon red">
                                <Clock3 size={19} />
                            </div>
                        </div>

                        <h2>{oldestArrears} Hari</h2>
                        <p>Keterlambatan paling lama saat ini</p>
                    </div>
                </section>

                <section className="arrears-filter-card">
                    <div className="arrears-filter-grid">
                        <div className="arrears-field">
                            <label htmlFor="arrears-branch">
                                Cabang Operasional
                            </label>

                            <select
                                id="arrears-branch"
                                value={effectiveBranch}
                                disabled={activeBranch !== ALL_BRANCHES}
                                onChange={event => {
                                    setBranchFilter(event.target.value)
                                    setSelectedId(null)
                                }}
                            >
                                <option value="ALL">Semua Cabang</option>

                                {availableBranches.map(branch => (
                                    <option
                                        key={branch.BranchCode}
                                        value={branch.BranchCode}
                                    >
                                        {branch.Name}
                                    </option>
                                ))}
                            </select>
                        </div>

                        <div className="arrears-field arrears-search-field">
                            <label htmlFor="arrears-search">
                                Cari Nama Penghuni / Kamar
                            </label>

                            <div className="arrears-search-input">
                                <Search size={17} />

                                <input
                                    id="arrears-search"
                                    type="text"
                                    placeholder="Cari nama atau nomor kamar..."
                                    value={search}
                                    onChange={event => {
                                        setSearch(event.target.value)
                                        setSelectedId(null)
                                    }}
                                />

                                {search && (
                                    <button
                                        type="button"
                                        onClick={() => setSearch('')}
                                        aria-label="Hapus pencarian"
                                    >
                                        <X size={15} />
                                    </button>
                                )}
                            </div>
                        </div>

                        <button
                            type="button"
                            className="arrears-reset-btn"
                            onClick={() => {
                                const resetBranch =
                                    activeBranch === ALL_BRANCHES
                                        ? ALL_BRANCHES
                                        : activeBranch

                                setBranchFilter(resetBranch)
                                setSearch('')
                                setAgingFilter('ALL')
                                setSelectedId(null)
                            }}
                            title="Atur ulang filter"
                        >
                            <RefreshCw size={16} />
                        </button>
                    </div>

                    <div className="arrears-filter-bottom">
                        <div className="arrears-filter-label">
                            <AlertTriangle size={15} />
                            Filter Lama Tunggakan
                        </div>

                        <div className="arrears-tabs">
                            <button
                                type="button"
                                className={agingFilter === 'ALL' ? 'active' : ''}
                                onClick={() => setAgingFilter('ALL')}
                            >
                                Semua Tunggakan
                            </button>

                            <button
                                type="button"
                                className={agingFilter === '7' ? 'active' : ''}
                                onClick={() => setAgingFilter('7')}
                            >
                                1–7 Hari
                            </button>

                            <button
                                type="button"
                                className={agingFilter === '14' ? 'active' : ''}
                                onClick={() => setAgingFilter('14')}
                            >
                                8–14 Hari
                            </button>

                            <button
                                type="button"
                                className={agingFilter === '15' ? 'active' : ''}
                                onClick={() => setAgingFilter('15')}
                            >
                                Lebih dari 14 Hari
                            </button>
                        </div>
                    </div>
                </section>

                <section className="arrears-content-grid">
                    <div className="arrears-list-card">
                        <div className="arrears-list-heading">
                            <div>
                                <h3>
                                    <AlertTriangle size={17} />
                                    Daftar Tagihan Menunggak
                                </h3>

                                <p>
                                    Pilih penghuni untuk melihat detail dan
                                    menyiapkan pengingat.
                                </p>
                            </div>

                            <span>{filteredArrears.length} Tagihan</span>
                        </div>

                        {filteredArrears.length === 0 ? (
                            <div className="arrears-empty">
                                <div>
                                    <ReceiptText size={34} />
                                </div>

                                <strong>Tidak Ada Tunggakan</strong>

                                <p>
                                    Tidak ditemukan tagihan menunggak pada
                                    filter yang dipilih.
                                </p>
                            </div>
                        ) : (
                            <div className="arrears-list">
                                {filteredArrears.map(item => (
                                    <button
                                        type="button"
                                        key={item.invoiceId}
                                        className={`arrears-list-item ${selectedItem?.invoiceId === item.invoiceId
                                            ? 'selected'
                                            : ''
                                            }`}
                                        onClick={() =>
                                            setSelectedId(item.invoiceId)
                                        }
                                    >
                                        <div className="arrears-avatar">
                                            {item.residentName
                                                .charAt(0)
                                                .toUpperCase()}
                                        </div>

                                        <div className="arrears-resident-info">
                                            <strong>{item.residentName}</strong>

                                            <span>
                                                {item.branchName} Â· Kamar{' '}
                                                {item.roomNo}
                                            </span>

                                            <small>
                                                Jatuh tempo:{' '}
                                                {formatDate(item.dueDate)}
                                            </small>
                                        </div>

                                        <div className="arrears-amount-info">
                                            <strong>
                                                {currency(item.amount)}
                                            </strong>

                                            <span>
                                                <AlertTriangle size={12} />
                                                {item.overdueDays} hari
                                            </span>
                                        </div>
                                    </button>
                                ))}
                            </div>
                        )}

                        <div className="arrears-list-footer">
                            Menampilkan {filteredArrears.length} dari{' '}
                            {branchArrears.length} tagihan menunggak
                        </div>
                    </div>

                    <aside className="arrears-detail-card">
                        {!selectedItem ? (
                            <div className="arrears-detail-empty">
                                <MessageCircle size={35} />
                                <strong>Detail Tunggakan &amp; Komposer</strong>
                                <p>
                                    Pilih salah satu penghuni pada daftar
                                    untuk menyiapkan pesan pengingat.
                                </p>
                            </div>
                        ) : (
                            <>
                                <div className="arrears-detail-header">
                                    <div>
                                        <span>DETAIL TUNGGAKAN</span>
                                        <h3>{selectedItem.residentName}</h3>
                                        <p>
                                            {selectedItem.branchName} Â· Kamar{' '}
                                            {selectedItem.roomNo}
                                        </p>
                                    </div>

                                    <div className="arrears-detail-avatar">
                                        {selectedItem.residentName
                                            .charAt(0)
                                            .toUpperCase()}
                                    </div>
                                </div>

                                <div className="arrears-detail-body">
                                    <div className="arrears-detail-row">
                                        <span>Tanggal Jatuh Tempo</span>
                                        <strong>
                                            {formatDate(selectedItem.dueDate)}
                                        </strong>
                                    </div>

                                    <div className="arrears-detail-row">
                                        <span>Lama Tunggakan</span>
                                        <strong className="arrears-danger">
                                            {selectedItem.overdueDays} Hari
                                        </strong>
                                    </div>

                                    <div className="arrears-detail-row">
                                        <span>Periode Sewa</span>
                                        <strong>
                                            {formatDate(selectedItem.periodStart)}
                                            {' – '}
                                            {formatDate(selectedItem.periodEnd)}
                                        </strong>
                                    </div>

                                    <div className="arrears-detail-total">
                                        <span>Nominal Tunggakan</span>
                                        <strong>
                                            {currency(selectedItem.amount)}
                                        </strong>
                                    </div>

                                    <div className="arrears-message-heading">
                                        <MessageCircle size={16} />
                                        <strong>Draf Pesan Pengingat WhatsApp</strong>
                                    </div>

                                    <div className="arrears-message-preview">
                                        {isLoadingWhatsapp ? 'Memuat draf pesan dari server...' : message}
                                    </div>

                                    {whatsappError && (
                                        <div className="arrears-warning" role="alert">
                                            {whatsappError}
                                        </div>
                                    )}

                                    {!selectedItem.whatsapp ? (
                                        <div className="arrears-warning">
                                            <AlertTriangle size={15} />
                                            Nomor WhatsApp penghuni belum
                                            tersedia.
                                        </div>
                                    ) : (
                                        <>
                                            <div className="arrears-phone-info">
                                                Nomor WhatsApp: {whatsappNumber}
                                            </div>

                                            <button
                                                type="button"
                                                className="arrears-copy-btn"
                                                onClick={handleCopyMessage}
                                            >
                                                <Copy size={16} />
                                                {messageCopied
                                                    ? 'Pesan Tersalin'
                                                    : 'Salin Pesan'}
                                            </button>

                                            <a
                                                className="arrears-whatsapp-btn"
                                                href={whatsappUrl || undefined}
                                                target="_blank"
                                                rel="noreferrer"
                                                onClick={event => {
                                                    if (!whatsappUrl) event.preventDefault()
                                                }}
                                            >
                                                <MessageCircle size={17} />
                                                Buka WhatsApp
                                                <ExternalLink size={15} />
                                            </a>
                                        </>
                                    )}

                                    <p className="arrears-manual-note">
                                        <AlertTriangle size={14} />
                                        Pesan hanya berupa draf. Pemilik perlu
                                        meninjau dan mengirimkannya secara
                                        manual melalui WhatsApp.
                                    </p>
                                </div>
                            </>
                        )}
                    </aside>
                </section>

                <section className="arrears-policy-note">
                    <div>
                        <Building2 size={19} />
                    </div>

                    <p>
                        <strong>Kebijakan Pengingat Pembayaran</strong>
                        <span>
                            Status tunggakan mengikuti data tagihan yang
                            berstatus TUNGGAK dan telah melewati tanggal jatuh
                            tempo. Pembayaran yang telah diverifikasi akan
                            memperbarui daftar tunggakan.
                        </span>
                    </p>
                </section>
            </div>
        </OwnerLayout>
    )
}

export default ArrearsPage
