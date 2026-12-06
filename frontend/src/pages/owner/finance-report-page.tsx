import { useEffect, useMemo, useState, type ChangeEvent } from 'react'
import {
    CalendarDays,
    Wallet,
    TrendingUp,
    TrendingDown,
    ReceiptText,
    AlertTriangle,
    Building2,
    Printer,
    Download,
    RefreshCw,
    ChartNoAxesCombined,
} from 'lucide-react'

import OwnerLayout from '../../layouts/owner-layout'
import { getBranchesApi, type BranchApi } from '../../services/branches'
import {
    getFinanceReportApi,
    type FinanceReportRowApi,
} from '../../services/finance-report'

const ACTIVE_BRANCH_KEY = 'aprilia_kost_active_branch'
const ALL_BRANCHES = 'ALL'

const currency = (value: number) =>
    new Intl.NumberFormat('id-ID', {
        style: 'currency',
        currency: 'IDR',
        maximumFractionDigits: 0,
    }).format(Number.isFinite(value) ? value : 0)

const formatDate = (value?: string | null) => {
    if (!value) return '-'

    const datePart = value.slice(0, 10)
    const date = new Date(`${datePart}T00:00:00`)

    if (Number.isNaN(date.getTime())) return '-'

    return date.toLocaleDateString('id-ID', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
    })
}

const formatPeriod = (monthStart?: string, monthEnd?: string) => {
    if (!monthStart) return 'Periode belum tersedia'

    const start = formatDate(monthStart)
    if (!monthEnd) return start

    // MonthEnd dari view adalah batas eksklusif (tanggal pertama bulan berikutnya).
    const endDate = new Date(`${monthEnd.slice(0, 10)}T00:00:00`)
    if (Number.isNaN(endDate.getTime())) return start
    endDate.setDate(endDate.getDate() - 1)

    return `${start} – ${endDate.toLocaleDateString('id-ID', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
    })}`
}

const getErrorMessage = (error: unknown) => {
    if (error instanceof Error && error.message.trim()) return error.message
    return 'Terjadi kesalahan saat memuat laporan keuangan. Silakan coba lagi.'
}

type FinanceTotals = Pick<
    FinanceReportRowApi,
    | 'PaidRent'
    | 'DPApplied'
    | 'DPForfeited'
    | 'Arrears'
    | 'Expenses'
    | 'NetIncome'
    | 'PaidRentMonth'
    | 'DPAppliedMonth'
    | 'DPForfeitedMonth'
    | 'ArrearsMonth'
    | 'ExpensesMonth'
    | 'NetIncomeMonth'
    | 'DPReceivedCum'
    | 'DPReceivedMonth'
>

const EMPTY_TOTALS: FinanceTotals = {
    PaidRent: 0,
    DPApplied: 0,
    DPForfeited: 0,
    Arrears: 0,
    Expenses: 0,
    NetIncome: 0,
    PaidRentMonth: 0,
    DPAppliedMonth: 0,
    DPForfeitedMonth: 0,
    ArrearsMonth: 0,
    ExpensesMonth: 0,
    NetIncomeMonth: 0,
    DPReceivedCum: 0,
    DPReceivedMonth: 0,
}

function FinanceReportPage() {
    const initialBranch =
        typeof window !== 'undefined'
            ? localStorage.getItem(ACTIVE_BRANCH_KEY) || ALL_BRANCHES
            : ALL_BRANCHES

    const [branches, setBranches] = useState<BranchApi[]>([])
    const [reportRows, setReportRows] = useState<FinanceReportRowApi[]>([])
    const [activeBranch, setActiveBranch] = useState(initialBranch)
    const [branchFilter, setBranchFilter] = useState(initialBranch)
    const [appliedBranch, setAppliedBranch] = useState(initialBranch)
    const [loadingBranches, setLoadingBranches] = useState(true)
    const [loadingReport, setLoadingReport] = useState(false)
    const [pageError, setPageError] = useState('')

    // Daftar cabang berasal dari backend, bukan localStorage.
    useEffect(() => {
        let cancelled = false

        const loadBranches = async () => {
            setLoadingBranches(true)
            try {
                const data = await getBranchesApi()
                if (!cancelled) {
                    setBranches(data)
                    setPageError('')
                }
            } catch (error) {
                if (!cancelled) setPageError(getErrorMessage(error))
            } finally {
                if (!cancelled) setLoadingBranches(false)
            }
        }

        void loadBranches()

        return () => {
            cancelled = true
        }
    }, [])

    // Data laporan diambil dari GET /reports/finance.
    // Nilai active branch di penyimpanan lama adalah BranchCode, sedangkan API
    // membutuhkan BranchId (UUID), sehingga dilakukan pemetaan di sini.
    useEffect(() => {
        if (loadingBranches) return

        let cancelled = false

        const loadReport = async () => {
            let branchId: string | undefined

            if (appliedBranch !== ALL_BRANCHES) {
                const selectedBranch = branches.find(
                    branch => branch.BranchCode === appliedBranch,
                )

                if (!selectedBranch) {
                    setReportRows([])
                    setPageError('Cabang yang dipilih tidak ditemukan. Periksa pilihan cabang aktif.')
                    setLoadingReport(false)
                    return
                }

                branchId = selectedBranch.BranchId
            }

            setLoadingReport(true)
            setPageError('')

            try {
                const data = await getFinanceReportApi(branchId)
                if (!cancelled) setReportRows(data)
            } catch (error) {
                if (!cancelled) {
                    setReportRows([])
                    setPageError(getErrorMessage(error))
                }
            } finally {
                if (!cancelled) setLoadingReport(false)
            }
        }

        void loadReport()

        return () => {
            cancelled = true
        }
    }, [appliedBranch, branches, loadingBranches])

    // Sinkronkan pilihan cabang halaman ini dengan selector cabang global Owner.
    useEffect(() => {
        const applyActiveBranch = (branchCode: string) => {
            setActiveBranch(branchCode)
            setBranchFilter(branchCode)
            setAppliedBranch(branchCode)
        }

        const handleBranchChange = (event: Event) => {
            const customEvent = event as CustomEvent<{ branchCode?: string }>
            const branchCode =
                customEvent.detail?.branchCode ||
                localStorage.getItem(ACTIVE_BRANCH_KEY) ||
                ALL_BRANCHES

            applyActiveBranch(branchCode)
        }

        const handleStorageChange = (event: StorageEvent) => {
            if (event.key === ACTIVE_BRANCH_KEY) {
                applyActiveBranch(event.newValue || ALL_BRANCHES)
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

    const totals = useMemo<FinanceTotals>(() => {
        return reportRows.reduce<FinanceTotals>((result, row) => {
            (Object.keys(EMPTY_TOTALS) as Array<keyof FinanceTotals>).forEach(key => {
                result[key] += Number(row[key] ?? 0)
            })
            return result
        }, { ...EMPTY_TOTALS })
    }, [reportRows])

    const reportPeriod = reportRows[0]
        ? formatPeriod(reportRows[0].MonthStart, reportRows[0].MonthEnd)
        : 'Periode bulan berjalan'

    const handleApplyFilter = () => {
        setPageError('')
        setAppliedBranch(activeBranch === ALL_BRANCHES ? branchFilter : activeBranch)
    }

    const handleResetFilter = () => {
        const resetBranch = activeBranch === ALL_BRANCHES ? ALL_BRANCHES : activeBranch
        setBranchFilter(resetBranch)
        setAppliedBranch(resetBranch)
        setPageError('')
    }

    const handlePrint = () => window.print()

    const handleExport = () => {
        if (reportRows.length === 0) return

        const header = [
            'Cabang',
            'Sewa Lunas Bulan Ini',
            'Sewa Lunas Kumulatif',
            'DP Diperhitungkan Bulan Ini',
            'DP Diperhitungkan Kumulatif',
            'DP Diterima Bulan Ini',
            'DP Diterima Kumulatif',
            'DP Hangus Bulan Ini',
            'DP Hangus Kumulatif',
            'Tunggakan Bulan Ini',
            'Tunggakan Kumulatif',
            'Pengeluaran Bulan Ini',
            'Pengeluaran Kumulatif',
            'Arus Kas Bersih Bulan Ini',
            'Arus Kas Bersih Kumulatif',
        ]

        const values = reportRows.map(row => [
            row.BranchName,
            row.PaidRentMonth,
            row.PaidRent,
            row.DPAppliedMonth,
            row.DPApplied,
            row.DPReceivedMonth,
            row.DPReceivedCum,
            row.DPForfeitedMonth,
            row.DPForfeited,
            row.ArrearsMonth,
            row.Arrears,
            row.ExpensesMonth,
            row.Expenses,
            row.NetIncomeMonth,
            row.NetIncome,
        ])

        const escapeCsv = (value: string | number) => {
            const text = String(value ?? '')
            return /[;"\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
        }

        const csvContent = [
            header.map(escapeCsv).join(';'),
            ...values.map(row => row.map(escapeCsv).join(';')),
        ].join('\r\n')

        const blob = new Blob(['\uFEFF' + csvContent], {
            type: 'text/csv;charset=utf-8;',
        })
        const url = URL.createObjectURL(blob)
        const link = document.createElement('a')
        link.href = url
        link.download = `laporan-keuangan-${new Date().toISOString().slice(0, 7)}.csv`
        link.click()
        URL.revokeObjectURL(url)
    }

    const maxBranchValue = Math.max(
        ...reportRows.map(row =>
            Number(row.PaidRentMonth) +
            Number(row.DPAppliedMonth) +
            Number(row.DPForfeitedMonth) +
            Number(row.ExpensesMonth),
        ),
        1,
    )

    const monthlyIncomeBasis =
        totals.PaidRentMonth + totals.DPAppliedMonth + totals.DPForfeitedMonth
    const monthlyExpenses = totals.ExpensesMonth
    const monthlyNetIncome = totals.NetIncomeMonth
    const monthlyBarTotal = monthlyIncomeBasis + monthlyExpenses
    const incomeBarWidth = monthlyBarTotal > 0
        ? (monthlyIncomeBasis / monthlyBarTotal) * 100
        : 0
    const expenseBarWidth = monthlyBarTotal > 0
        ? (monthlyExpenses / monthlyBarTotal) * 100
        : 0

    const detailItems = [
        {
            key: 'rent',
            name: 'Sewa Lunas',
            category: 'Pemasukan Sewa',
            month: 'PaidRentMonth' as const,
            cumulative: 'PaidRent' as const,
            description: 'Pembayaran sewa yang telah terverifikasi.',
            style: 'finance-amount-income',
        },
        {
            key: 'dp-applied',
            name: 'DP Diperhitungkan',
            category: 'Alokasi Sewa',
            month: 'DPAppliedMonth' as const,
            cumulative: 'DPApplied' as const,
            description: 'DP yang dialokasikan ke tagihan sewa.',
            style: 'finance-amount-income',
        },
        {
            key: 'dp-received',
            name: 'DP Diterima',
            category: 'Informasi Penerimaan DP',
            month: 'DPReceivedMonth' as const,
            cumulative: 'DPReceivedCum' as const,
            description: 'Total DP booking yang diterima; tidak dijumlahkan lagi ke arus kas bersih.',
            style: 'finance-amount-income',
        },
        {
            key: 'dp-forfeited',
            name: 'DP Hangus',
            category: 'Pemasukan Non-Sewa',
            month: 'DPForfeitedMonth' as const,
            cumulative: 'DPForfeited' as const,
            description: 'DP dari booking yang berstatus hangus.',
            style: 'finance-amount-income',
        },
        {
            key: 'arrears',
            name: 'Tunggakan',
            category: 'Piutang',
            month: 'ArrearsMonth' as const,
            cumulative: 'Arrears' as const,
            description: 'Tagihan yang masuk kriteria tunggakan; bukan pemasukan kas.',
            style: 'finance-amount-arrears',
        },
        {
            key: 'expenses',
            name: 'Pengeluaran',
            category: 'Beban Operasional',
            month: 'ExpensesMonth' as const,
            cumulative: 'Expenses' as const,
            description: 'Pengeluaran operasional yang tercatat.',
            style: 'finance-amount-expense',
        },
        {
            key: 'net-income',
            name: 'Arus Kas Bersih',
            category: 'Hasil Perhitungan',
            month: 'NetIncomeMonth' as const,
            cumulative: 'NetIncome' as const,
            description: 'Perhitungan bersih dari sewa lunas, DP diperhitungkan, DP hangus, dikurangi pengeluaran.',
            style: 'finance-amount-income',
        },
    ]

    return (
        <OwnerLayout>
            <div className="finance-page">
                <div className="finance-breadcrumb">
                    Dashboard <span>/</span> Finansial &amp; Kontrol <span>/</span>
                    <strong>Laporan Keuangan</strong>
                </div>

                <div className="finance-heading">
                    <div>
                        <span className="finance-eyebrow">
                            <ChartNoAxesCombined size={15} />
                            FINANSIAL &amp; KONTROL
                        </span>
                        <h1>Laporan Keuangan</h1>
                        <p>
                            Pantau ringkasan keuangan Aprilia Kost berdasarkan cabang,
                            dengan data bulanan dan kumulatif dari server.
                        </p>
                    </div>

                    <div className="finance-heading-actions">
                        <button
                            type="button"
                            className="finance-btn finance-btn-light"
                            onClick={handlePrint}
                            disabled={loadingReport || reportRows.length === 0}
                        >
                            <Printer size={17} />
                            Cetak Laporan
                        </button>
                        <button
                            type="button"
                            className="finance-btn finance-btn-primary"
                            onClick={handleExport}
                            disabled={loadingReport || reportRows.length === 0}
                        >
                            <Download size={17} />
                            Ekspor CSV
                        </button>
                    </div>
                </div>

                {pageError && (
                    <div className="finance-filter-error" role="alert">
                        <AlertTriangle size={16} />
                        {pageError}
                    </div>
                )}

                <section className="finance-filter-card">
                    <div className="finance-section-heading">
                        <div className="finance-section-icon">
                            <CalendarDays size={19} />
                        </div>
                        <div>
                            <h3>Filter Laporan</h3>
                            <p>Pilih cabang yang ingin ditampilkan pada laporan keuangan.</p>
                        </div>
                    </div>

                    <div className="finance-filter-grid">
                        <div className="finance-field">
                            <label htmlFor="finance-branch">Cabang Operasional</label>
                            <select
                                id="finance-branch"
                                value={branchFilter}
                                disabled={loadingBranches || activeBranch !== ALL_BRANCHES}
                                onChange={(event: ChangeEvent<HTMLSelectElement>) => setBranchFilter(event.target.value)}
                            >
                                <option value={ALL_BRANCHES}>Semua Cabang</option>
                                {availableBranches.map(branch => (
                                    <option key={branch.BranchId} value={branch.BranchCode}>
                                        {branch.Name}
                                    </option>
                                ))}
                            </select>
                        </div>

                        <div className="finance-filter-actions">
                            <button
                                type="button"
                                className="finance-btn finance-btn-primary"
                                onClick={handleApplyFilter}
                                disabled={loadingBranches || loadingReport}
                            >
                                <ChartNoAxesCombined size={17} />
                                Terapkan
                            </button>
                            <button
                                type="button"
                                className="finance-reset-btn"
                                onClick={handleResetFilter}
                                title="Atur ulang filter"
                                aria-label="Atur ulang filter"
                                disabled={loadingReport}
                            >
                                <RefreshCw size={17} />
                            </button>
                        </div>
                    </div>

                    <div className="finance-period-info">
                        <span>
                            <CalendarDays size={14} />
                            Periode laporan dari server:
                        </span>
                        <strong>{reportPeriod}</strong>
                    </div>
                </section>

                {loadingBranches || loadingReport ? (
                    <div className="finance-empty" role="status">
                        Memuat laporan keuangan dari server...
                    </div>
                ) : reportRows.length === 0 ? (
                    <div className="finance-empty" role="status">
                        <ReceiptText size={32} />
                        <strong>Belum Ada Data Laporan</strong>
                        <span>
                            Belum ada data keuangan untuk cabang atau periode bulan berjalan yang dipilih.
                        </span>
                    </div>
                ) : (
                    <>
                        <section className="finance-summary-grid">
                            <div className="finance-summary-card">
                                <div className="finance-summary-top">
                                    <span>Sewa Lunas</span>
                                    <div className="finance-summary-icon purple"><Wallet size={19} /></div>
                                </div>
                                <h2>{currency(totals.PaidRentMonth)}</h2>
                                <p>Pembayaran sewa terverifikasi bulan ini</p>
                                <p>Kumulatif: <strong>{currency(totals.PaidRent)}</strong></p>
                            </div>

                            <div className="finance-summary-card">
                                <div className="finance-summary-top">
                                    <span>DP Diperhitungkan</span>
                                    <div className="finance-summary-icon blue"><ReceiptText size={19} /></div>
                                </div>
                                <h2>{currency(totals.DPAppliedMonth)}</h2>
                                <p>DP yang dialokasikan ke tagihan bulan ini</p>
                                <p>Kumulatif: <strong>{currency(totals.DPApplied)}</strong></p>
                            </div>

                            <div className="finance-summary-card">
                                <div className="finance-summary-top">
                                    <span>DP Hangus</span>
                                    <div className="finance-summary-icon pink"><TrendingUp size={19} /></div>
                                </div>
                                <h2>{currency(totals.DPForfeitedMonth)}</h2>
                                <p>DP booking hangus bulan ini</p>
                                <p>Kumulatif: <strong>{currency(totals.DPForfeited)}</strong></p>
                            </div>

                            <div className="finance-summary-card">
                                <div className="finance-summary-top">
                                    <span>Tunggakan</span>
                                    <div className="finance-summary-icon red"><AlertTriangle size={19} /></div>
                                </div>
                                <h2>{currency(totals.ArrearsMonth)}</h2>
                                <p>Tagihan yang masuk kriteria tunggakan bulan ini</p>
                                <p>Kumulatif: <strong>{currency(totals.Arrears)}</strong></p>
                            </div>

                            <div className="finance-summary-card">
                                <div className="finance-summary-top">
                                    <span>Total Pengeluaran</span>
                                    <div className="finance-summary-icon orange"><TrendingDown size={19} /></div>
                                </div>
                                <h2>{currency(totals.ExpensesMonth)}</h2>
                                <p>Pengeluaran operasional bulan ini</p>
                                <p>Kumulatif: <strong>{currency(totals.Expenses)}</strong></p>
                            </div>
                        </section>

                        <section className="finance-middle-grid">
                            <div className="finance-net-card">
                                <div className="finance-card-heading">
                                    <div>
                                        <h3>Arus Kas Bersih Bulan Ini</h3>
                                        <p>Nilai dari perhitungan backend untuk periode laporan.</p>
                                    </div>
                                    <span className="finance-net-badge">
                                        {monthlyNetIncome >= 0 ? 'Surplus' : 'Defisit'}
                                    </span>
                                </div>

                                <div className="finance-net-value">{currency(monthlyNetIncome)}</div>

                                <div className="finance-net-bar">
                                    <div className="finance-net-income" style={{ width: `${incomeBarWidth}%` }} />
                                    <div className="finance-net-expense" style={{ width: `${expenseBarWidth}%` }} />
                                </div>

                                <div className="finance-net-legend">
                                    <div>
                                        <span className="legend-dot income" />
                                        <span>Komponen pemasukan perhitungan</span>
                                        <strong>{currency(monthlyIncomeBasis)}</strong>
                                    </div>
                                    <div>
                                        <span className="legend-dot expense" />
                                        <span>Total Pengeluaran</span>
                                        <strong>{currency(monthlyExpenses)}</strong>
                                    </div>
                                </div>

                                <div className="finance-net-bottom">
                                    <div>
                                        <span>Arus Kas Bersih Kumulatif</span>
                                        <strong>{currency(totals.NetIncome)}</strong>
                                    </div>
                                    <div>
                                        <span>Arus Kas Bersih Bulan Ini</span>
                                        <strong className={monthlyNetIncome < 0 ? 'negative' : ''}>
                                            {currency(monthlyNetIncome)}
                                        </strong>
                                    </div>
                                </div>
                            </div>

                            <div className="finance-branch-card">
                                <div className="finance-card-heading">
                                    <div>
                                        <h3>Distribusi Cabang</h3>
                                        <p>Perbandingan komponen pemasukan dan pengeluaran bulan ini.</p>
                                    </div>
                                    <Building2 size={20} />
                                </div>

                                <div className="finance-branch-list">
                                    {reportRows.map(row => {
                                        const branchIncome =
                                            Number(row.PaidRentMonth) +
                                            Number(row.DPAppliedMonth) +
                                            Number(row.DPForfeitedMonth)
                                        const branchExpense = Number(row.ExpensesMonth)
                                        const percentage = (branchIncome / maxBranchValue) * 100

                                        return (
                                            <div className="finance-branch-item" key={row.BranchId}>
                                                <div className="finance-branch-info">
                                                    <strong>{row.BranchName}</strong>
                                                    <span>{currency(branchIncome)}</span>
                                                </div>
                                                <div className="finance-branch-track">
                                                    <div style={{ width: `${Math.min(percentage, 100)}%` }} />
                                                </div>
                                                <small>Pengeluaran: {currency(branchExpense)}</small>
                                            </div>
                                        )
                                    })}
                                </div>
                            </div>
                        </section>

                        <section className="finance-detail-card">
                            <div className="finance-detail-heading">
                                <div>
                                    <h3>Rincian Laporan Keuangan</h3>
                                    <p>Perbandingan nilai bulan berjalan dan nilai kumulatif berdasarkan cabang.</p>
                                </div>
                                <span className="finance-detail-count">{reportRows.length} Cabang</span>
                            </div>

                            <div className="finance-table-wrapper">
                                <table className="finance-table">
                                    <thead>
                                        <tr>
                                            <th>Komponen Keuangan</th>
                                            <th>Cabang</th>
                                            <th className="text-right">Bulan Ini (Rp)</th>
                                            <th className="text-right">Kumulatif (Rp)</th>
                                            <th>Keterangan</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {reportRows.flatMap(row => detailItems.map(item => (
                                            <tr key={`${row.BranchId}-${item.key}`}>
                                                <td>
                                                    <strong className="finance-row-name">{item.name}</strong>
                                                </td>
                                                <td>{row.BranchName}</td>
                                                <td className="text-right">
                                                    <strong className={item.style}>
                                                        {currency(Number(row[item.month]))}
                                                    </strong>
                                                </td>
                                                <td className="text-right">
                                                    <strong className={item.style}>
                                                        {currency(Number(row[item.cumulative]))}
                                                    </strong>
                                                </td>
                                                <td className="finance-description">
                                                    <span>{item.category}</span>
                                                    {item.description}
                                                </td>
                                            </tr>
                                        )))}
                                    </tbody>
                                    <tfoot>
                                        <tr>
                                            <td colSpan={2}>TOTAL ARUS KAS BERSIH</td>
                                            <td className="text-right"><strong>{currency(totals.NetIncomeMonth)}</strong></td>
                                            <td className="text-right"><strong>{currency(totals.NetIncome)}</strong></td>
                                            <td>Nilai bersih sesuai perhitungan backend.</td>
                                        </tr>
                                    </tfoot>
                                </table>
                            </div>
                        </section>

                        <section className="finance-audit-note">
                            <div className="finance-audit-icon"><ReceiptText size={19} /></div>
                            <div>
                                <strong>Catatan Perhitungan Laporan</strong>
                                <p>
                                    Arus kas bersih mengikuti nilai dari backend: sewa lunas + DP diperhitungkan
                                    + DP hangus − pengeluaran. DP diterima ditampilkan sebagai informasi dan
                                    tidak dijumlahkan kembali. Tunggakan merupakan piutang, bukan pemasukan kas.
                                    Nilai kumulatif mengikuti seluruh data yang tercatat di sistem.
                                </p>
                            </div>
                        </section>
                    </>
                )}
            </div>
        </OwnerLayout>
    )
}

export default FinanceReportPage
