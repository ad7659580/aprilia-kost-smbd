
import { useEffect, useMemo, useState } from 'react'
import OwnerLayout from '../../layouts/owner-layout'
import { getBranchesApi } from '../../services/branches'
import { getInvoicesApi, type InvoiceApi } from '../../services/invoices'
import {
    getPendingPaymentsApi,
    getPaymentHistoryApi,
    verifyPaymentApi,
    rejectPaymentApi,
    recordCashPaymentApi,
    getPaymentProofBlobApi,
    getPaymentSummaryApi,
    type PaymentSummaryApi,
    type PendingPaymentApi,
    type PaymentHistoryApi,
} from '../../services/payments'

type PaymentStatus =
    | 'BELUM_DIBAYAR'
    | 'TUNGGAK'
    | 'MENUNGGU_VERIFIKASI'
    | 'LUNAS'
    | 'DITOLAK'

interface Resident {
    id: string
    name: string
    branch_code: string
    room_no: string
}

interface Invoice {
    id: string
    invoice_id: string
    payment_id?: string
    resident_id: string
    branch_id: string
    resident_name: string
    branch_code: string
    room_no: string
    period_start: string
    period_end: string
    period_months: number
    rent_total: number
    dp_deduction: number
    amount_due: number
    due_date: string
    status: PaymentStatus
    payment_method?: 'TRANSFER' | 'CASH'
    proof_path?: string | null
    proof_file_name?: string
    proof_file_type?: string
    proof_file_size?: number
    submitted_at?: string
    rejection_reason?: string
    verified_at?: string
    payment_date?: string
    receipt_number?: string
}

const ACTIVE_BRANCH_KEY = 'aprilia_kost_active_branch'
const ALL_BRANCHES = 'ALL'

const formatRupiah = (value: number) =>
    new Intl.NumberFormat('id-ID', {
        style: 'currency',
        currency: 'IDR',
        maximumFractionDigits: 0,
    }).format(value)

const toDateOnly = (value: string | null | undefined) =>
    value ? value.slice(0, 10) : ''

function formatDate(value?: string) {
    if (!value) return '-'

    return new Date(`${value.slice(0, 10)}T00:00:00`)
        .toLocaleDateString('id-ID', {
            day: '2-digit',
            month: 'long',
            year: 'numeric',
        })
}

function PaymentVerificationPage() {
    const [invoices, setInvoices] = useState<Invoice[]>([])
    const [residents, setResidents] = useState<Resident[]>([])
    const [pendingPayments, setPendingPayments] = useState<Invoice[]>([])
    const [paymentHistory, setPaymentHistory] = useState<Invoice[]>([])

    const [paymentSummary, setPaymentSummary] =
        useState<PaymentSummaryApi>({
            pendingTransferCount: 0,
            verifiedTransferCount: 0,
            rejectedTransferCount: 0,
            cashCount: 0,
        })

    const [activeBranchCode, setActiveBranchCode] = useState(
        () => localStorage.getItem(ACTIVE_BRANCH_KEY) || ALL_BRANCHES,
    )

    const [activeTab, setActiveTab] = useState<'transfer' | 'cash'>('transfer')
    const [statusFilter, setStatusFilter] = useState('MENUNGGU_VERIFIKASI')
    const [selectedInvoiceId, setSelectedInvoiceId] = useState<string | null>(null)
    const [proofPreviewUrl, setProofPreviewUrl] = useState<string | null>(null)
    const [proofPreviewMimeType, setProofPreviewMimeType] = useState('')
    const [isLoadingProof, setIsLoadingProof] = useState(false)
    const [isDownloadingProof, setIsDownloadingProof] = useState(false)
    const [proofPreviewError, setProofPreviewError] = useState('')

    const [rejectionReason, setRejectionReason] = useState('')
    const [showRejectForm, setShowRejectForm] = useState(false)

    const [cashResidentId, setCashResidentId] = useState('')
    const [cashInvoiceId, setCashInvoiceId] = useState('')
    const [cashAmount, setCashAmount] = useState('')
    const getJakartaToday = () =>
        new Intl.DateTimeFormat('en-CA', {
            timeZone: 'Asia/Jakarta',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
        }).format(new Date())
    const [cashDate, setCashDate] = useState(getJakartaToday)
    const [message, setMessage] = useState('')
    const [error, setError] = useState('')
    const [isProcessing, setIsProcessing] = useState(false)
    const [isLoadingData, setIsLoadingData] = useState(true)

    // Mengambil data tagihan, cabang, dan antrean pembayaran dari backend.
    const loadMasterData = async () => {
        setIsLoadingData(true)
        setError('')

        try {
            const [
                branchData,
                invoiceData,
                pendingData,
                summaryData,
                historyData,
            ] = await Promise.all([
                getBranchesApi(),
                getInvoicesApi(),
                getPendingPaymentsApi(),
                getPaymentSummaryApi(
                    activeBranchCode === ALL_BRANCHES
                        ? undefined
                        : activeBranchCode,
                ),
                getPaymentHistoryApi(),
            ])

            const branchCodeById = new Map(
                branchData.map(branch => [
                    branch.BranchId,
                    branch.BranchCode,
                ]),
            )

            const mappedInvoices: Invoice[] = invoiceData.map(
                (invoice: InvoiceApi) => ({
                    id: invoice.InvoiceId,
                    invoice_id: invoice.InvoiceId,
                    resident_id: invoice.ResidentId,
                    branch_id: invoice.BranchId,
                    resident_name: invoice.ResidentName,
                    branch_code: branchCodeById.get(invoice.BranchId) ?? '',
                    room_no: invoice.RoomNo,
                    period_start: toDateOnly(invoice.StartDate),
                    period_end: toDateOnly(invoice.EndDate),
                    period_months: Number(invoice.Period),
                    rent_total: Number(invoice.TotalAmount),
                    dp_deduction: Number(invoice.DPApplied),
                    amount_due: Number(invoice.AmountDue),
                    due_date: toDateOnly(invoice.DueDate),
                    status: invoice.Status as PaymentStatus,
                }),
            )

            const invoiceById = new Map(
                mappedInvoices.map(invoice => [
                    invoice.invoice_id,
                    invoice,
                ]),
            )

            const mappedPending: Invoice[] = pendingData.map(
                (payment: PendingPaymentApi) => {
                    const relatedInvoice = invoiceById.get(payment.InvoiceId)
                    const proofName = payment.ProofPath
                        ?.split(/[\\/]/)
                        .pop()

                    return {
                        id: payment.PaymentId,
                        invoice_id: payment.InvoiceId,
                        payment_id: payment.PaymentId,
                        resident_id: payment.ResidentId,
                        branch_id: payment.BranchId,
                        resident_name: payment.ResidentName,
                        branch_code: branchCodeById.get(payment.BranchId) ?? '',
                        room_no: payment.RoomNo,
                        period_start: relatedInvoice?.period_start ?? '',
                        period_end: relatedInvoice?.period_end ?? '',
                        period_months: Number(payment.Period),
                        rent_total: relatedInvoice?.rent_total ?? Number(payment.Amount),
                        dp_deduction: relatedInvoice?.dp_deduction ?? 0,
                        amount_due: Number(payment.Amount),
                        due_date: toDateOnly(payment.DueDate),
                        status: 'MENUNGGU_VERIFIKASI',
                        payment_method: 'TRANSFER',
                        submitted_at: payment.SubmittedAt,
                        proof_path: payment.ProofPath,
                        proof_file_name: proofName || undefined,
                    }
                },
            )

            const residentMap = new Map<string, Resident>()

            for (const invoice of mappedInvoices) {
                residentMap.set(invoice.resident_id, {
                    id: invoice.resident_id,
                    name: invoice.resident_name,
                    branch_code: invoice.branch_code,
                    room_no: invoice.room_no,
                })
            }

            for (const payment of mappedPending) {
                if (!residentMap.has(payment.resident_id)) {
                    residentMap.set(payment.resident_id, {
                        id: payment.resident_id,
                        name: payment.resident_name,
                        branch_code: payment.branch_code,
                        room_no: payment.room_no,
                    })
                }
            }

            setInvoices(mappedInvoices)
            setPendingPayments(mappedPending)

            const historyStatusMap: Record<PaymentHistoryApi['VerificationStatus'], PaymentStatus> = {
                MENUNGGU: 'MENUNGGU_VERIFIKASI',
                TERVERIFIKASI: 'LUNAS',
                DITOLAK: 'DITOLAK',
            }
            setPaymentHistory(historyData.map((payment: PaymentHistoryApi) => {
                const relatedInvoice = invoiceById.get(payment.InvoiceId)
                return {
                    id: payment.PaymentId,
                    invoice_id: payment.InvoiceId,
                    payment_id: payment.PaymentId,
                    resident_id: payment.ResidentId,
                    branch_id: payment.BranchId,
                    resident_name: payment.ResidentName,
                    branch_code: branchCodeById.get(payment.BranchId) ?? '',
                    room_no: payment.RoomNo,
                    period_start: relatedInvoice?.period_start ?? '',
                    period_end: relatedInvoice?.period_end ?? '',
                    period_months: Number(payment.Period),
                    rent_total: relatedInvoice?.rent_total ?? Number(payment.Amount),
                    dp_deduction: relatedInvoice?.dp_deduction ?? 0,
                    amount_due: Number(payment.Amount),
                    due_date: toDateOnly(payment.DueDate),
                    status: historyStatusMap[payment.VerificationStatus] ?? 'MENUNGGU_VERIFIKASI',
                    payment_method: payment.Method,
                    submitted_at: payment.SubmittedAt,
                    proof_path: payment.ProofPath,
                    proof_file_name: payment.ProofPath?.split(/[\\/]/).pop() || undefined,
                    rejection_reason: payment.RejectionReason ?? undefined,
                    verified_at: payment.VerifiedAt ?? undefined,
                }
            }))
            setResidents(Array.from(residentMap.values()))
            setPaymentSummary(summaryData)
        } catch (err) {
            setError(
                err instanceof Error
                    ? err.message
                    : 'Gagal mengambil data pembayaran dari server.',
            )
            throw err
        } finally {
            setIsLoadingData(false)
        }
    }

    useEffect(() => {
        void loadMasterData().catch(err => {
            console.error('[PAYMENTS API]', err)
        })
    }, [activeBranchCode])

    // Sinkronisasi dengan Cabang Aktif di sidebar.
    useEffect(() => {
        const resetSelection = (nextBranch: string) => {
            setActiveBranchCode(nextBranch)
            setSelectedInvoiceId(null)
            setCashResidentId('')
            setCashInvoiceId('')
            setCashAmount('')
            setError('')
            setMessage('')
            setShowRejectForm(false)
        }

        const handleBranchChange = (event: Event) => {
            const customEvent = event as CustomEvent<{ branchCode?: string }>
            resetSelection(
                customEvent.detail?.branchCode ||
                localStorage.getItem(ACTIVE_BRANCH_KEY) ||
                ALL_BRANCHES,
            )
        }

        const handleStorageChange = (event: StorageEvent) => {
            if (event.key !== ACTIVE_BRANCH_KEY) return
            resetSelection(event.newValue || ALL_BRANCHES)
        }

        window.addEventListener(
            'aprilia-kost-branch-change',
            handleBranchChange,
        )
        window.addEventListener('storage', handleStorageChange)

        return () => {
            window.removeEventListener(
                'aprilia-kost-branch-change',
                handleBranchChange,
            )
            window.removeEventListener('storage', handleStorageChange)
        }
    }, [])

    // Segarkan data saat pengguna kembali ke halaman.
    useEffect(() => {
        const handleFocus = () => {
            void loadMasterData().catch(err => {
                console.error('[PAYMENTS API REFRESH]', err)
            })
        }

        window.addEventListener('focus', handleFocus)
        return () => window.removeEventListener('focus', handleFocus)
    }, [])

    const branchInvoices = useMemo(
        () => invoices.filter(invoice =>
            activeBranchCode === ALL_BRANCHES ||
            invoice.branch_code === activeBranchCode,
        ),
        [invoices, activeBranchCode],
    )

    const pendingInvoices = useMemo(
        () => pendingPayments.filter(invoice =>
            activeBranchCode === ALL_BRANCHES ||
            invoice.branch_code === activeBranchCode,
        ),
        [pendingPayments, activeBranchCode],
    )

    const branchPaymentHistory = useMemo(
        () => paymentHistory.filter(payment =>
            activeBranchCode === ALL_BRANCHES ||
            payment.branch_code === activeBranchCode,
        ),
        [paymentHistory, activeBranchCode],
    )

    // Filter status memakai riwayat pembayaran dari backend (GET /payments/history).
    const filteredInvoices = useMemo(() => {
        if (statusFilter === 'MENUNGGU_VERIFIKASI') return pendingInvoices
        if (statusFilter === 'SEMUA') return branchPaymentHistory
        return branchPaymentHistory.filter(payment => payment.status === statusFilter)
    }, [pendingInvoices, branchPaymentHistory, statusFilter])

    const selectedInvoice =
        filteredInvoices.find(invoice => invoice.id === selectedInvoiceId) ??
        pendingInvoices.find(invoice => invoice.id === selectedInvoiceId)

    const selectedResident = selectedInvoice
        ? residents.find(resident => resident.id === selectedInvoice.resident_id) ?? {
            id: selectedInvoice.resident_id,
            name: selectedInvoice.resident_name,
            branch_code: selectedInvoice.branch_code,
            room_no: selectedInvoice.room_no,
        }
        : undefined


    useEffect(() => {
        let cancelled = false
        let objectUrl: string | null = null

        const paymentId = selectedInvoice?.payment_id

        if (!paymentId || !selectedInvoice?.proof_path) {
            setProofPreviewUrl(null)
            setProofPreviewMimeType('')
            setProofPreviewError('')
            setIsLoadingProof(false)
            return
        }

        setIsLoadingProof(true)
        setProofPreviewUrl(null)
        setProofPreviewMimeType('')
        setProofPreviewError('')

        getPaymentProofBlobApi(paymentId, 'preview')
            .then(blob => {
                if (cancelled) return

                const mimeType = blob.type.toLowerCase()

                if (
                    !mimeType.startsWith('image/') &&
                    mimeType !== 'application/pdf'
                ) {
                    throw new Error('Format bukti transfer tidak dapat dipratinjau.')
                }

                objectUrl = URL.createObjectURL(blob)
                setProofPreviewUrl(objectUrl)
                setProofPreviewMimeType(mimeType)
            })
            .catch(err => {
                if (!cancelled) {
                    setProofPreviewError(
                        err instanceof Error
                            ? err.message
                            : 'Gagal memuat bukti transfer.',
                    )
                }
            })
            .finally(() => {
                if (!cancelled) {
                    setIsLoadingProof(false)
                }
            })

        return () => {
            cancelled = true

            if (objectUrl) {
                URL.revokeObjectURL(objectUrl)
            }
        }
    }, [selectedInvoice?.payment_id, selectedInvoice?.proof_path])

    // Riwayat pembayaran yang sudah diputuskan belum tersedia melalui API.
    const totalPending = pendingInvoices.reduce(
        (total, invoice) => total + invoice.amount_due,
        0,
    )

    const availableCashInvoices = branchInvoices.filter(invoice =>
        ['BELUM_DIBAYAR', 'TUNGGAK'].includes(invoice.status),
    )

    const target = availableCashInvoices.find(
        invoice =>
            invoice.id === cashInvoiceId &&
            invoice.resident_id === cashResidentId,
    )

    const availableCashResidents = residents.filter(resident =>
        (
            activeBranchCode === ALL_BRANCHES ||
            resident.branch_code === activeBranchCode
        ) &&
        availableCashInvoices.some(
            invoice => invoice.resident_id === resident.id,
        ),
    )

    const selectedCashInvoice = branchInvoices.find(
        invoice => invoice.id === cashInvoiceId,
    )

    const cashResidentInvoices = availableCashInvoices.filter(
        invoice => invoice.resident_id === cashResidentId,
    )

    const getStatusLabel = (status: PaymentStatus) => {
        const labels: Record<PaymentStatus, string> = {
            BELUM_DIBAYAR: 'Belum Bayar',
            TUNGGAK: 'Tunggak',
            MENUNGGU_VERIFIKASI: 'Menunggu Verifikasi',
            LUNAS: 'Terverifikasi',
            DITOLAK: 'Ditolak',
        }

        return labels[status]
    }


    async function handleDownloadProof() {
        if (!selectedInvoice?.payment_id) return

        setIsDownloadingProof(true)
        setProofPreviewError('')

        try {
            const blob = await getPaymentProofBlobApi(
                selectedInvoice.payment_id,
                'download',
            )

            const downloadUrl = URL.createObjectURL(blob)
            const link = document.createElement('a')

            link.href = downloadUrl
            link.download =
                selectedInvoice.proof_file_name ||
                `bukti-transfer-${selectedInvoice.payment_id}`

            document.body.appendChild(link)
            link.click()
            link.remove()

            window.setTimeout(() => {
                URL.revokeObjectURL(downloadUrl)
            }, 1000)
        } catch (err) {
            setProofPreviewError(
                err instanceof Error
                    ? err.message
                    : 'Gagal mengunduh bukti transfer.',
            )
        } finally {
            setIsDownloadingProof(false)
        }
    }


    async function handleApprove() {
        if (!selectedInvoice?.payment_id) return

        if (
            activeBranchCode !== ALL_BRANCHES &&
            selectedInvoice.branch_code !== activeBranchCode
        ) {
            setError('Pembayaran tidak sesuai dengan Cabang Aktif.')
            return
        }

        if (!window.confirm(
            'Setujui pembayaran transfer ini? Tagihan akan ditandai lunas.',
        )) return

        setIsProcessing(true)
        setError('')
        setMessage('')

        try {
            const result = await verifyPaymentApi(selectedInvoice.payment_id)

            setMessage(result.message || 'Pembayaran berhasil disetujui.')
            setSelectedInvoiceId(null)
            setShowRejectForm(false)

            try {
                await loadMasterData()
            } catch {
                setError('Pembayaran berhasil disetujui, tetapi data tampilan gagal diperbarui.')
            }
        } catch (err) {
            setError(
                err instanceof Error
                    ? err.message
                    : 'Gagal menyetujui pembayaran.',
            )
        } finally {
            setIsProcessing(false)
        }
    }

    async function handleReject() {
        if (!selectedInvoice?.payment_id) return

        if (
            activeBranchCode !== ALL_BRANCHES &&
            selectedInvoice.branch_code !== activeBranchCode
        ) {
            setError('Pembayaran tidak sesuai dengan Cabang Aktif.')
            return
        }

        if (!rejectionReason.trim()) {
            setError('Alasan penolakan wajib diisi.')
            return
        }

        if (!window.confirm('Yakin ingin menolak pembayaran ini?')) return

        setIsProcessing(true)
        setError('')
        setMessage('')

        try {
            const result = await rejectPaymentApi(
                selectedInvoice.payment_id,
                rejectionReason.trim(),
            )

            setMessage(result.message || 'Pembayaran berhasil ditolak.')
            setRejectionReason('')
            setShowRejectForm(false)
            setSelectedInvoiceId(null)

            try {
                await loadMasterData()
            } catch {
                setError('Pembayaran berhasil ditolak, tetapi data tampilan gagal diperbarui.')
            }
        } catch (err) {
            setError(
                err instanceof Error
                    ? err.message
                    : 'Gagal menolak pembayaran.',
            )
        } finally {
            setIsProcessing(false)
        }
    }

    async function handleCashSubmit(event: React.FormEvent<HTMLFormElement>) {
        event.preventDefault()
        setError('')
        setMessage('')

        if (!cashResidentId || !cashInvoiceId) {
            setError('Pilih penghuni dan tagihan terlebih dahulu.')
            return
        }

        const amount = Number(cashAmount)

        if (!Number.isInteger(amount) || amount <= 0) {
            setError('Nominal pembayaran harus berupa angka positif.')
            return
        }

        if (!cashDate) {
            setError('Tanggal pembayaran wajib diisi.')
            return
        }

        if (cashDate > getJakartaToday()) {
            setError('Tanggal pembayaran tidak boleh di masa depan.')
            return
        }

        if (!target) {
            setError('Tagihan tidak ditemukan.')
            return
        }

        if (
            activeBranchCode !== ALL_BRANCHES &&
            target.branch_code !== activeBranchCode
        ) {
            setError('Tagihan tidak sesuai dengan Cabang Aktif.')
            return
        }

        if (amount !== target.amount_due) {
            setError(
                `Nominal harus sama dengan sisa tagihan, yaitu ${formatRupiah(target.amount_due)}.`,
            )
            return
        }

        if (!window.confirm(
            `Konfirmasi bahwa uang tunai sebesar ${formatRupiah(amount)} telah diterima?`,
        )) return

        setIsProcessing(true)

        try {
            const result = await recordCashPaymentApi({
                invoiceId: target.invoice_id,
                residentId: target.resident_id,
                amount,
                paidAt: cashDate,
            })

            setMessage(
                `Pembayaran cash berhasil dicatat. Nomor kuitansi: ${result.receiptNo}`,
            )

            setCashResidentId('')
            setCashInvoiceId('')
            setCashAmount('')
            setCashDate(getJakartaToday())
            try {
                await loadMasterData()
            } catch {
                setError('Pembayaran berhasil dicatat, tetapi data tampilan gagal diperbarui.')
            }
        } catch (err) {
            setError(
                err instanceof Error
                    ? err.message
                    : 'Gagal menyimpan pembayaran cash.',
            )
        } finally {
            setIsProcessing(false)
        }
    }
    return (
        <OwnerLayout>
            <div className="verification-page">
                <div className="verification-breadcrumb">
                    Finansial &amp; Kontrak <span>/</span> Verifikasi Pembayaran
                </div>

                <div className="verification-heading">
                    <div>
                        <h1>Verifikasi Pembayaran</h1>
                        <p>
                            Periksa bukti transfer dan catat pembayaran
                            cash dari penghuni secara tepat.
                        </p>
                    </div>
                </div>

                {isLoadingData && (
                    <p role="status">Memuat data pembayaran dari server...</p>
                )}

                <div className="verification-summary">
                    <div className="verification-summary-card">
                        <div className="verification-summary-icon">◷</div>
                        <span>Menunggu Verifikasi</span>
                        <h2>{paymentSummary.pendingTransferCount}</h2>
                        <small>{formatRupiah(totalPending)}</small>
                    </div>

                    <div className="verification-summary-card">
                        <div className="verification-summary-icon">✓</div>
                        <span>Terverifikasi</span>
                        <h2>{paymentSummary.verifiedTransferCount}</h2>
                        <small>Pembayaran transfer disetujui</small>
                    </div>

                    <div className="verification-summary-card danger">
                        <div className="verification-summary-icon">!</div>
                        <span>Pembayaran Ditolak</span>
                        <h2>{paymentSummary.rejectedTransferCount}</h2>
                        <small>Memerlukan tindak lanjut</small>
                    </div>

                    <div className="verification-summary-card">
                        <div className="verification-summary-icon">Rp</div>
                        <span>Pembayaran Cash</span>
                        <h2>{paymentSummary.cashCount}</h2>
                        <small>Transaksi berhasil dicatat</small>
                    </div>
                </div>
                <div className="verification-tabs">
                    <button
                        className={activeTab === 'transfer' ? 'active' : ''}
                        onClick={() => {
                            setActiveTab('transfer')
                            setError('')
                            setMessage('')
                        }}
                    >
                        Antrean Bukti Transfer
                        <span>{pendingInvoices.length}</span>
                    </button>

                    <button
                        className={activeTab === 'cash' ? 'active' : ''}
                        onClick={() => {
                            setActiveTab('cash')
                            setError('')
                            setMessage('')
                        }}
                    >
                        Input Pembayaran Cash
                    </button>
                </div>

                {message && (
                    <div className="verification-alert success">
                        {message}
                    </div>
                )}

                {error && (
                    <div className="verification-alert error">
                        {error}
                    </div>
                )}

                {activeTab === 'transfer' && (
                    <div className="verification-content">
                        <section className="verification-list-panel">
                            <div className="verification-panel-heading">
                                <div>
                                    <h2>Daftar Pembayaran Sewa</h2>
                                    <p>
                                        Periksa transaksi masuk dari penghuni.
                                    </p>
                                </div>

                                <select
                                    value={statusFilter}
                                    onChange={event => {
                                        setStatusFilter(event.target.value)
                                        setSelectedInvoiceId(null)
                                    }}
                                >
                                    <option value="MENUNGGU_VERIFIKASI">
                                        Menunggu Verifikasi
                                    </option>
                                    <option value="LUNAS">
                                        Terverifikasi
                                    </option>
                                    <option value="DITOLAK">
                                        Ditolak
                                    </option>
                                    <option value="SEMUA">
                                        Semua Status
                                    </option>
                                </select>
                            </div>

                            <div className="verification-table-wrapper">
                                <table className="verification-table">
                                    <thead>
                                        <tr>
                                            <th>Penghuni &amp; Kamar</th>
                                            <th>Total Bayar</th>
                                            <th>Tanggal</th>
                                            <th>Metode</th>
                                            <th>Status</th>
                                            <th></th>
                                        </tr>
                                    </thead>

                                    <tbody>
                                        {filteredInvoices.map(invoice => {
                                            const resident = residents.find(
                                                item =>
                                                    item.id === invoice.resident_id
                                            )

                                            return (
                                                <tr
                                                    key={invoice.id}
                                                    className={
                                                        selectedInvoiceId === invoice.id
                                                            ? 'selected'
                                                            : ''
                                                    }
                                                >
                                                    <td>
                                                        <strong>
                                                            {resident?.name ?? invoice.resident_name ?? 'Penghuni'}
                                                        </strong>
                                                        <small>
                                                            {invoice.branch_code} ·
                                                            Kamar {invoice.room_no}
                                                        </small>
                                                    </td>

                                                    <td>
                                                        <strong>
                                                            {formatRupiah(invoice.amount_due)}
                                                        </strong>
                                                    </td>

                                                    <td>
                                                        {formatDate(
                                                            invoice.submitted_at ??
                                                            invoice.payment_date
                                                        )}
                                                    </td>

                                                    <td>
                                                        <span className="verification-method">
                                                            {invoice.payment_method ?? 'TRANSFER'}
                                                        </span>
                                                    </td>

                                                    <td>
                                                        <span
                                                            className={`verification-status ${invoice.status.toLowerCase()}`}
                                                        >
                                                            {getStatusLabel(invoice.status)}
                                                        </span>
                                                    </td>

                                                    <td>
                                                        <button
                                                            className="verification-detail-button"
                                                            onClick={() => {
                                                                setSelectedInvoiceId(invoice.id)
                                                                setShowRejectForm(false)
                                                                setRejectionReason('')
                                                                setError('')
                                                            }}
                                                        >
                                                            Detail
                                                        </button>
                                                    </td>
                                                </tr>
                                            )
                                        })}

                                        {filteredInvoices.length === 0 && (
                                            <tr>
                                                <td
                                                    colSpan={6}
                                                    className="verification-empty"
                                                >
                                                    <strong>
                                                        Tidak Ada Pembayaran
                                                    </strong>
                                                    <small>
                                                        Belum ada transaksi pada
                                                        kategori status ini.
                                                    </small>
                                                </td>
                                            </tr>
                                        )}
                                    </tbody>
                                </table>
                            </div>
                        </section>

                        <aside className="verification-detail-panel">
                            {selectedInvoice && selectedResident ? (
                                <>
                                    <div className="verification-detail-heading">
                                        <div>
                                            <span>DETAIL VERIFIKASI</span>
                                            <h2>{selectedResident.name}</h2>
                                            <small>
                                                {selectedInvoice.branch_code} ·
                                                Kamar {selectedInvoice.room_no}
                                            </small>
                                        </div>

                                        <span
                                            className={`verification-status ${selectedInvoice.status.toLowerCase()}`}
                                        >
                                            {getStatusLabel(selectedInvoice.status)}
                                        </span>
                                    </div>

                                    <div className="verification-detail-info">
                                        <div>
                                            <span>Periode Sewa</span>
                                            <strong>
                                                {formatDate(selectedInvoice.period_start)}
                                                {' - '}
                                                {formatDate(selectedInvoice.period_end)}
                                            </strong>
                                        </div>

                                        <div>
                                            <span>Jatuh Tempo</span>
                                            <strong>
                                                {formatDate(selectedInvoice.due_date)}
                                            </strong>
                                        </div>

                                        <div>
                                            <span>Metode Pembayaran</span>
                                            <strong>Transfer Bank</strong>
                                        </div>

                                        <div>
                                            <span>Waktu Pengajuan</span>
                                            <strong>
                                                {selectedInvoice.submitted_at
                                                    ? new Date(
                                                        selectedInvoice.submitted_at
                                                    ).toLocaleString('id-ID')
                                                    : '-'}
                                            </strong>
                                        </div>
                                    </div>

                                    <div className="verification-amount-box">
                                        <span>Nominal Diajukan</span>
                                        <h2>
                                            {formatRupiah(selectedInvoice.amount_due)}
                                        </h2>
                                        <small>
                                            Total tagihan setelah pengurangan DP
                                        </small>
                                    </div>


                                    <div className="verification-proof">
                                        <h3>Bukti Transfer</h3>

                                        {selectedInvoice.proof_file_name ? (
                                            <>
                                                <div className="verification-file">
                                                    <span className="verification-file-icon">
                                                        {selectedInvoice.proof_file_name.toLowerCase().endsWith('.pdf')
                                                            ? 'PDF'
                                                            : 'IMG'}
                                                    </span>

                                                    <div>
                                                        <strong>{selectedInvoice.proof_file_name}</strong>
                                                        <small>
                                                            {selectedInvoice.proof_file_size
                                                                ? `${(
                                                                    selectedInvoice.proof_file_size / (1024 * 1024)
                                                                ).toFixed(2)} MB`
                                                                : 'Ukuran file tidak tersedia'}
                                                        </small>
                                                    </div>
                                                </div>

                                                {isLoadingProof && (
                                                    <p>Memuat pratinjau bukti transfer...</p>
                                                )}

                                                {proofPreviewError && (
                                                    <p role="alert" style={{ color: '#dc2626' }}>
                                                        {proofPreviewError}
                                                    </p>
                                                )}

                                                {proofPreviewUrl && (
                                                    <div
                                                        style={{
                                                            marginTop: '16px',
                                                            border: '1px solid #ddd',
                                                            borderRadius: '10px',
                                                            overflow: 'hidden',
                                                            background: '#f8f8f8',
                                                        }}
                                                    >
                                                        {proofPreviewMimeType === 'application/pdf' ? (
                                                            <iframe
                                                                src={proofPreviewUrl}
                                                                title="Pratinjau bukti transfer"
                                                                style={{
                                                                    width: '100%',
                                                                    height: '500px',
                                                                    border: 'none',
                                                                }}
                                                            />
                                                        ) : (
                                                            <img
                                                                src={proofPreviewUrl}
                                                                alt="Bukti transfer penghuni"
                                                                style={{
                                                                    display: 'block',
                                                                    maxWidth: '100%',
                                                                    maxHeight: '500px',
                                                                    margin: '0 auto',
                                                                    objectFit: 'contain',
                                                                }}
                                                            />
                                                        )}
                                                    </div>
                                                )}

                                                <div style={{ marginTop: '16px' }}>
                                                    <button
                                                        type="button"
                                                        className="verification-detail-button"
                                                        onClick={handleDownloadProof}
                                                        disabled={isDownloadingProof || isLoadingProof}
                                                    >
                                                        {isDownloadingProof
                                                            ? 'Mengunduh...'
                                                            : 'Unduh Bukti Transfer'}
                                                    </button>
                                                </div>
                                            </>
                                        ) : (
                                            <p>Bukti transfer belum tersedia.</p>
                                        )}

                                        <small className="verification-proof-note">
                                            Bukti transfer diambil langsung dari penyimpanan server
                                            untuk keperluan verifikasi pembayaran.
                                        </small>
                                    </div>
                                    {selectedInvoice.status ===
                                        'MENUNGGU_VERIFIKASI' && (
                                            <div className="verification-decision">
                                                {showRejectForm ? (
                                                    <>
                                                        <label htmlFor="reject-reason">
                                                            Alasan Penolakan *
                                                        </label>

                                                        <textarea
                                                            id="reject-reason"
                                                            value={rejectionReason}
                                                            onChange={event =>
                                                                setRejectionReason(
                                                                    event.target.value
                                                                )
                                                            }
                                                            placeholder="Tuliskan alasan penolakan yang jelas..."
                                                            rows={4}
                                                        />

                                                        <div className="verification-actions">
                                                            <button
                                                                className="verification-cancel-button"
                                                                onClick={() => {
                                                                    setShowRejectForm(false)
                                                                    setRejectionReason('')
                                                                }}
                                                            >
                                                                Batal
                                                            </button>

                                                            <button
                                                                className="verification-reject-button"
                                                                onClick={handleReject}
                                                                disabled={isProcessing}
                                                            >
                                                                Tolak Pembayaran
                                                            </button>
                                                        </div>
                                                    </>
                                                ) : (
                                                    <>
                                                        <h3>Keputusan Verifikasi</h3>

                                                        <div className="verification-actions">
                                                            <button
                                                                className="verification-reject-button"
                                                                onClick={() =>
                                                                    setShowRejectForm(true)
                                                                }
                                                                disabled={isProcessing}
                                                            >
                                                                Tolak
                                                            </button>

                                                            <button
                                                                className="verification-approve-button"
                                                                onClick={handleApprove}
                                                                disabled={isProcessing}
                                                            >
                                                                {isProcessing
                                                                    ? 'Memproses...'
                                                                    : 'Setujui Pembayaran'}
                                                            </button>
                                                        </div>
                                                    </>
                                                )}
                                            </div>
                                        )}

                                    {selectedInvoice.rejection_reason && (<div className="verification-rejection-info">
                                        <strong>Alasan Penolakan</strong>
                                        <p>
                                            {selectedInvoice.rejection_reason ??
                                                'Tidak ada alasan yang tercatat.'}
                                        </p>
                                    </div>
                                    )}

                                    {selectedInvoice.receipt_number && (
                                        <div className="verification-receipt">
                                            <strong>Nomor Kuitansi</strong>
                                            <p>{selectedInvoice.receipt_number}</p>
                                        </div>
                                    )}
                                </>
                            ) : (
                                <div className="verification-detail-empty">
                                    <div>▤</div>
                                    <h3>Pilih Pembayaran</h3>
                                    <p>
                                        Pilih transaksi dari daftar untuk
                                        melihat detail dan melakukan verifikasi.
                                    </p>
                                </div>
                            )}
                        </aside>
                    </div>
                )}

                {activeTab === 'cash' && (
                    <section className="verification-cash-panel">
                        <div className="verification-panel-heading">
                            <div>
                                <h2>Input Pembayaran Cash</h2>
                                <p>
                                    Catat pembayaran tunai yang sudah
                                    diterima langsung oleh pemilik.
                                </p>
                            </div>
                        </div>

                        <form
                            className="verification-cash-form"
                            onSubmit={handleCashSubmit}
                        >
                            <div className="verification-form-grid">
                                <div className="verification-form-field">
                                    <label htmlFor="cash-resident">
                                        Penghuni *
                                    </label>

                                    <select
                                        id="cash-resident"
                                        value={cashResidentId}
                                        onChange={event => {
                                            setCashResidentId(event.target.value)
                                            setCashInvoiceId('')
                                            setCashAmount('')
                                        }}
                                        required
                                    >
                                        <option value="">
                                            Pilih penghuni
                                        </option>

                                        {availableCashResidents.map(resident => (
                                            <option
                                                key={resident.id}
                                                value={resident.id}
                                            >
                                                {resident.name} — {resident.branch_code} — Kamar {resident.room_no}
                                            </option>
                                        ))}
                                    </select>
                                </div>

                                <div className="verification-form-field">
                                    <label htmlFor="cash-invoice">
                                        Tagihan *
                                    </label>

                                    <select
                                        id="cash-invoice"
                                        value={cashInvoiceId}
                                        onChange={event => {
                                            setCashInvoiceId(event.target.value)

                                            const invoice = branchInvoices.find(
                                                item =>
                                                    item.id === event.target.value)

                                            setCashAmount(
                                                invoice
                                                    ? String(invoice.amount_due)
                                                    : ''
                                            )
                                        }}
                                        required
                                        disabled={!cashResidentId}
                                    >
                                        <option value="">
                                            Pilih tagihan
                                        </option>

                                        {cashResidentInvoices.map(invoice => (
                                            <option
                                                key={invoice.id}
                                                value={invoice.id}
                                            >
                                                {invoice.branch_code} ·
                                                Kamar {invoice.room_no} ·
                                                {formatRupiah(invoice.amount_due)} ·
                                                {getStatusLabel(invoice.status)}
                                            </option>
                                        ))}
                                    </select>
                                </div>

                                <div className="verification-form-field">
                                    <label htmlFor="cash-amount">
                                        Nominal Pembayaran *
                                    </label>

                                    <input
                                        id="cash-amount"
                                        type="number"
                                        min="1"
                                        step="1"
                                        value={cashAmount}
                                        onChange={event =>
                                            setCashAmount(event.target.value)
                                        }
                                        placeholder="Masukkan nominal"
                                        required
                                    />

                                    {selectedCashInvoice && (
                                        <small>
                                            Nominal tagihan:{' '}
                                            <strong>
                                                {formatRupiah(
                                                    selectedCashInvoice.amount_due
                                                )}
                                            </strong>
                                        </small>
                                    )}
                                </div>

                                <div className="verification-form-field">
                                    <label htmlFor="cash-date">
                                        Tanggal Pembayaran *
                                    </label>

                                    <input
                                        id="cash-date"
                                        type="date"
                                        value={cashDate}
                                        max={getJakartaToday()}
                                        onChange={event =>
                                            setCashDate(event.target.value)
                                        }
                                        required
                                    />
                                </div>
                            </div>

                            <div className="verification-cash-note">
                                <strong>Perhatian</strong>
                                <p>
                                    Pastikan uang telah diterima secara fisik.
                                    Pembayaran sebagian tidak diperbolehkan.
                                    Nominal harus sama persis dengan sisa tagihan.
                                </p>
                            </div>

                            <div className="verification-cash-actions">
                                <button
                                    type="button"
                                    className="verification-cancel-button"
                                    onClick={() => {
                                        setCashResidentId('')
                                        setCashInvoiceId('')
                                        setCashAmount('')
                                        setCashDate(
                                            new Date().toISOString().slice(0, 10)
                                        )
                                        setError('')
                                        setMessage('')
                                    }}
                                >
                                    Reset
                                </button>

                                <button
                                    type="submit"
                                    className="verification-approve-button"
                                    disabled={isProcessing}
                                >
                                    {isProcessing
                                        ? 'Menyimpan...'
                                        : 'Simpan Pembayaran Cash'}
                                </button>
                            </div>
                        </form>
                    </section>
                )}
            </div>
        </OwnerLayout >
    )
}

export default PaymentVerificationPage
