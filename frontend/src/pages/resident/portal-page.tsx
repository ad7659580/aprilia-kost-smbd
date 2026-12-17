import PageBreadcrumb from '../../components/common/page-breadcrumb'
import { formatRentPeriod } from '../../constants/rent-period'

import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
    Wallet,
    CalendarDays,
    ReceiptText,
    Clock3,
    CheckCircle2,
    AlertTriangle,
    CreditCard,
    FileDown,
    MessageCircle,
    ShieldCheck,
    Info,
    ArrowRight,
    X,
    History,
    CircleDollarSign,
} from 'lucide-react'

import ResidentLayout from '../../layouts/resident-layout'

import { getResidentAuthSession } from '../../utils/kost-storage'
import {
    getMyInvoicesApi,
    getMyPaymentsApi,
    getMyBookingDpApi,
    getMyReceiptsApi,
    getResidentContactInfoApi,
    toWhatsAppLink,
    type ResidentContactInfoApi,
    type ResidentInvoiceApi,
    type ResidentPaymentApi,
    type ResidentReceiptApi,
    type ResidentBookingDpApi,
} from '../../services/resident-portal'

type PortalInvoice = {
    id: string
    period_months: number
    status: string
    amount_due: number
    due_date: string
    room_no: string
    period_start: string
    period_end: string
    rent_total: number
    dp_deduction: number
    submitted_at?: string
    payment_method?: string
    paid_at?: string
    verified_at?: string
    rejection_reason?: string | null
    rejection_note?: string | null
    rejectionReason?: string | null
}

type PortalReceipt = {
    id: string
    number: string
    type: 'SEWA' | 'DP'
    date: string
    amount: number
    branchName: string
    roomNo: string
    period: string
    residentName: string
}


const currency = (value: number) =>
    new Intl.NumberFormat('id-ID', {
        style: 'currency',
        currency: 'IDR',
        maximumFractionDigits: 0,
    }).format(Number(value) || 0)

const formatDate = (value?: string) => {
    if (!value) return '-'

    const date = new Date(`${value.slice(0, 10)}T00:00:00`)

    if (Number.isNaN(date.getTime())) return '-'

    return date.toLocaleDateString('id-ID', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
    })
}

const getInvoiceStatus = (status: string) => {
    switch (status) {
        case 'BELUM_DIBAYAR':
        case 'BELUM_BAYAR':
            return 'Belum Dibayar'
        case 'DITOLAK':
            return 'Pembayaran Ditolak'
        case 'MENUNGGU_VERIFIKASI':
            return 'Menunggu Verifikasi'
        case 'LUNAS':
            return 'Lunas'
        case 'TUNGGAK':
            return 'Tunggak'
        case 'DIBAYAR':
            return 'DP Dibayar'
        case 'DIPERHITUNGKAN':
            return 'DP Diperhitungkan ke Tagihan'
        case 'HANGUS':
            return 'DP Hangus'
        default:
            return status
    }
}

const getStatusClass = (status: string) => {
    switch (status) {
        case 'LUNAS':
        case 'DIBAYAR':
        case 'DIPERHITUNGKAN':
            return 'portal-status-paid'
        case 'MENUNGGU_VERIFIKASI':
            return 'portal-status-pending'
        case 'TUNGGAK':
        case 'DITOLAK':
        case 'HANGUS':
            return 'portal-status-overdue'
        default:
            return 'portal-status-unpaid'
    }
}

const escapeHtml = (value: string) =>
    value
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;')

function PortalPage() {
    const authResident = getResidentAuthSession()
    const resident = authResident
        ? {
            id: authResident.id,
            name: authResident.fullName,
            room_no: authResident.roomNo,
            branch_code: authResident.branchId,
        }
        : null

    const [invoices, setInvoices] = useState<PortalInvoice[]>([])
    const [payments, setPayments] = useState<ResidentPaymentApi[]>([])
    const [bookingDps, setBookingDps] = useState<ResidentBookingDpApi[]>([])
    const [apiReceipts, setApiReceipts] = useState<ResidentReceiptApi[]>([])
    const [isLoading, setIsLoading] = useState(Boolean(resident))
    const [selectedReceipt, setSelectedReceipt] =
        useState<PortalReceipt | null>(null)
    const [notice, setNotice] = useState('')
    const [contactInfo, setContactInfo] = useState<ResidentContactInfoApi | null>(null)
    const [contactLoading, setContactLoading] = useState(Boolean(resident))

    // Nomor WhatsApp Admin Kost diambil dari Pengaturan Sistem cabang penghuni.
    const hasResident = Boolean(resident)

    useEffect(() => {
        if (!hasResident) return
        let isActive = true

        getResidentContactInfoApi()
            .then((data) => {
                if (isActive) setContactInfo(data)
            })
            .catch((error) => {
                console.error('Gagal memuat kontak Admin Kost:', error)
            })
            .finally(() => {
                if (isActive) setContactLoading(false)
            })

        return () => {
            isActive = false
        }
    }, [hasResident])

    const branchName = authResident?.branchName || resident?.branch_code || '-'
    const residentId = resident?.id

    useEffect(() => {
        let isActive = true

        if (!residentId) {
            setIsLoading(false)
            return () => {
                isActive = false
            }
        }

        async function loadPortalData() {
            setIsLoading(true)
            setNotice('')

            try {
                const [apiInvoices, apiPayments, receipts, apiBookingDps] = await Promise.all([
                    getMyInvoicesApi(),
                    getMyPaymentsApi(),
                    getMyReceiptsApi(),
                    // DP booking bersifat pelengkap: kegagalan endpoint ini tidak boleh menggagalkan portal.
                    getMyBookingDpApi().catch(() => [] as ResidentBookingDpApi[]),
                ])

                if (!isActive) return

                const mappedInvoices: PortalInvoice[] = apiInvoices.map((invoice: ResidentInvoiceApi) => {
                    const relatedPayments = apiPayments
                        .filter((payment: ResidentPaymentApi) => payment.InvoiceId === invoice.InvoiceId)
                        .sort((a: ResidentPaymentApi, b: ResidentPaymentApi) =>
                            b.SubmittedAt.localeCompare(a.SubmittedAt),
                        )
                    const latestPayment = relatedPayments[0]
                    const verifiedPayment = relatedPayments.find(
                        (payment: ResidentPaymentApi) => payment.VerificationStatus === 'TERVERIFIKASI',
                    )

                    return {
                        id: invoice.InvoiceId,
                        period_months: Number(invoice.Period) || 0,
                        status: invoice.Status,
                        amount_due: Number(invoice.AmountDue) || 0,
                        due_date: invoice.DueDate,
                        room_no: resident?.room_no || '-',
                        period_start: invoice.StartDate,
                        period_end: invoice.EndDate,
                        rent_total: Number(invoice.TotalAmount) || 0,
                        dp_deduction: Number(invoice.DPApplied) || 0,
                        submitted_at: latestPayment?.SubmittedAt,
                        payment_method: latestPayment?.Method,
                        paid_at: verifiedPayment?.VerifiedAt || undefined,
                        verified_at: verifiedPayment?.VerifiedAt || undefined,
                        rejection_reason:
                            latestPayment?.VerificationStatus === 'DITOLAK'
                                ? latestPayment.RejectionReason
                                : null,
                    }
                })

                setInvoices(mappedInvoices)
                setPayments(apiPayments)
                setBookingDps(apiBookingDps)
                setApiReceipts(receipts)
            } catch (error) {
                if (!isActive) return
                setNotice(
                    error instanceof Error
                        ? `Gagal mengambil data portal dari server: ${error.message}`
                        : 'Gagal mengambil data portal. Periksa koneksi server lalu coba lagi.',
                )
            } finally {
                if (isActive) setIsLoading(false)
            }
        }

        void loadPortalData()

        return () => {
            isActive = false
        }
    }, [residentId])

    const myInvoices = useMemo(() => {
        return invoices.slice().sort((a, b) =>
            b.period_start.localeCompare(a.period_start),
        )
    }, [invoices])

    const outstandingInvoices = myInvoices.filter(
        (invoice) => invoice.status !== 'LUNAS',
    )

    const totalOutstanding = outstandingInvoices.reduce(
        (total, invoice) => total + Number(invoice.amount_due || 0),
        0,
    )

    const pendingInvoices = myInvoices.filter(
        (invoice) => invoice.status === 'MENUNGGU_VERIFIKASI',
    )

    const payableInvoices = outstandingInvoices.filter(
        (invoice) =>
            invoice.status === 'BELUM_DIBAYAR' ||
            invoice.status === 'BELUM_BAYAR' ||
            invoice.status === 'TUNGGAK',
    )

    const nextDueInvoice = payableInvoices
        .slice()
        .sort((a, b) => a.due_date.localeCompare(b.due_date))[0]

    const receipts = useMemo(() => {
        if (!resident) return []

        const mappedReceipts: PortalReceipt[] = apiReceipts.map((receipt) => ({
            id: receipt.ReceiptId,
            number: receipt.ReceiptNo,
            type: receipt.Type.toUpperCase().includes('DP') ? 'DP' : 'SEWA',
            date: receipt.IssuedAt,
            amount: Number(receipt.Amount) || 0,
            branchName: receipt.BranchName || branchName,
            roomNo: receipt.RoomNo || resident.room_no,
            period: String(receipt.Period ?? '-'),
            residentName: resident.name,
        }))

        return mappedReceipts.sort((a, b) => b.date.localeCompare(a.date))
    }, [apiReceipts, residentId, branchName])

    const transactions = useMemo(() => {
        // DP booking tercatat di dbo.booking, bukan dbo.pembayaran, sehingga tidak tumpang tindih.
        const dpTransactions = bookingDps.map((dp) => ({
            id: `DP-${dp.BookingId}`,
            date: dp.DPDate,
            description: `DP Booking · sewa ${formatRentPeriod(dp.Period, dp.PeriodUnit).toLowerCase()}`,
            method: dp.RoomNo ? `Kamar ${dp.RoomNo}` : '-',
            amount: Number(dp.Amount) || 0,
            status: dp.DPStatus,
        }))

        return payments.map((payment) => {
            const status = payment.VerificationStatus === 'TERVERIFIKASI'
                ? 'LUNAS'
                : payment.VerificationStatus === 'MENUNGGU'
                    ? 'MENUNGGU_VERIFIKASI'
                    : payment.VerificationStatus === 'DITOLAK'
                        ? 'DITOLAK'
                        : payment.VerificationStatus

            return {
                id: payment.PaymentId,
                date: payment.SubmittedAt,
                description: `Pembayaran tagihan sewa ${formatRentPeriod(payment.Period, payment.PeriodUnit).toLowerCase()}`,
                method: payment.Method === 'CASH'
                    ? 'Cash'
                    : payment.Method === 'TRANSFER'
                        ? 'Transfer'
                        : payment.Method,
                amount: Number(payment.Amount) || 0,
                status,
            }
        }).concat(dpTransactions).sort((a, b) => b.date.localeCompare(a.date))
    }, [payments, bookingDps])

    if (!resident) {
        return (
            <ResidentLayout>
                <div className="portal-page">
                    <div className="portal-no-session">
                        <AlertTriangle size={35} />
                        <h2>Sesi Penghuni Tidak Ditemukan</h2>
                        <p>
                            Silakan masuk kembali menggunakan nomor kamar
                            dan PIN penghuni.
                        </p>
                        <Link to="/login" className="portal-primary-btn">
                            Kembali ke Login
                        </Link>
                    </div>
                </div>
            </ResidentLayout>
        )
    }

    if (isLoading) {
        return (
            <ResidentLayout>
                <div className="portal-page">
                    <div className="portal-empty-state">
                        <Clock3 size={30} />
                        <strong>Memuat data tagihan dan transaksi...</strong>
                        <p>Data sedang diambil dari database Aprilia Kost.</p>
                    </div>
                </div>
            </ResidentLayout>
        )
    }

    const handlePrintReceipt = (receipt: PortalReceipt) => {
        const printWindow = window.open(
            '',
            '_blank',
            'width=850,height=900',
        )

        if (!printWindow) {
            setNotice(
                'Jendela cetak diblokir browser. Izinkan pop-up untuk mencetak kuitansi.',
            )
            return
        }

        const html = `
            <!DOCTYPE html>
            <html lang="id">
            <head>
                <meta charset="UTF-8" />
                <title>Kuitansi ${escapeHtml(receipt.number)}</title>
                <style>
                    * { box-sizing: border-box; }

                    body {
                        margin: 0;
                        padding: 40px;
                        font-family: Arial, sans-serif;
                        color: #453747;
                    }

                    .receipt {
                        max-width: 680px;
                        margin: 0 auto;
                        padding: 35px;
                        border: 1px solid #e5d9e7;
                        border-radius: 14px;
                    }

                    .brand {
                        color: #805782;
                        font-size: 13px;
                        font-weight: bold;
                        letter-spacing: 1px;
                    }

                    h1 {
                        margin: 20px 0 5px;
                        color: #68466f;
                        font-size: 25px;
                    }

                    .number {
                        color: #8a5f8a;
                        font-size: 13px;
                    }

                    .line {
                        height: 1px;
                        margin: 25px 0;
                        background: #e8d9e8;
                    }

                    .row {
                        display: flex;
                        justify-content: space-between;
                        gap: 20px;
                        padding: 13px 0;
                        border-bottom: 1px solid #f0e8f1;
                        font-size: 13px;
                    }

                    .row span {
                        color: #887b89;
                    }

                    .row strong {
                        text-align: right;
                    }

                    .amount {
                        margin-top: 25px;
                        padding: 20px;
                        border-radius: 10px;
                        background: #f5edf6;
                        color: #68466f;
                        font-size: 23px;
                        font-weight: bold;
                        text-align: center;
                    }

                    @media print {
                        body { padding: 0; }
                        .receipt { border: none; }
                    }
                </style>
            </head>
            <body>
                <div class="receipt">
                    <div class="brand">APRILIA KOST</div>

                    <h1>
                        ${receipt.type === 'DP'
                ? 'Kuitansi Uang Muka'
                : 'Kuitansi Pembayaran Sewa'}
                    </h1>

                    <div class="number">
                        ${escapeHtml(receipt.number)}
                    </div>

                    <div class="line"></div>

                    <div class="row">
                        <span>Nama Penghuni</span>
                        <strong>${escapeHtml(receipt.residentName)}</strong>
                    </div>

                    <div class="row">
                        <span>Cabang</span>
                        <strong>${escapeHtml(receipt.branchName)}</strong>
                    </div>

                    <div class="row">
                        <span>Nomor Kamar</span>
                        <strong>${escapeHtml(receipt.roomNo)}</strong>
                    </div>

                    <div class="row">
                        <span>Tanggal</span>
                        <strong>${escapeHtml(formatDate(receipt.date))}</strong>
                    </div>

                    <div class="row">
                        <span>Periode</span>
                        <strong>${escapeHtml(receipt.period)}</strong>
                    </div>

                    <div class="amount">
                        ${escapeHtml(currency(receipt.amount))}
                    </div>
                </div>
            </body>
            </html>
        `

        printWindow.document.open()
        printWindow.document.write(html)
        printWindow.document.close()
        printWindow.focus()
        printWindow.print()
    }

    const adminWhatsAppLink = toWhatsAppLink(
        contactInfo?.ownerWhatsApp,
        resident
            ? `Halo Admin Aprilia Kost, saya ${resident.name} (kamar ${resident.room_no || '-'}) ingin bertanya terkait tagihan.`
            : undefined,
    )

    const handleContactAdmin = () => {
        if (!adminWhatsAppLink) return
        window.open(adminWhatsAppLink, '_blank', 'noopener,noreferrer')
    }

    if (!resident) {
        return (
            <ResidentLayout>
                <div className="portal-page">
                    <div className="portal-no-session">
                        <AlertTriangle size={35} />

                        <h2>Sesi Penghuni Tidak Ditemukan</h2>

                        <p>
                            Silakan masuk kembali menggunakan nomor kamar
                            dan PIN penghuni.
                        </p>

                        <Link
                            to="/login"
                            className="portal-primary-btn"
                        >
                            Kembali ke Login
                        </Link>
                    </div>
                </div>
            </ResidentLayout>
        )
    }

    return (
        <ResidentLayout>
            <div className="portal-page">
                <PageBreadcrumb items={['Portal Penghuni', 'Tagihan Saya']} />

                <div className="portal-heading">
                    <div>

                        <h1 className="page-title-standard">Tagihan & Kuitansi</h1>

                        <p>
                            Halo, {resident.name}. Pantau tagihan sewa,
                            riwayat transaksi, dan kuitansi digital
                            Aprilia Kost.
                        </p>
                    </div>
                </div>

                {notice && (
                    <div className="portal-notice">
                        <Info size={16} />
                        <span>{notice}</span>

                        <button
                            type="button"
                            onClick={() => setNotice('')}
                            aria-label="Tutup pesan"
                        >
                            <X size={15} />
                        </button>
                    </div>
                )}

                <section className="portal-top-summary">
                    <div className="portal-balance-card">
                        <div className="portal-summary-label">
                            <span>Sisa Tagihan</span>
                            <div><Wallet size={20} /></div>
                        </div>

                        <h2>{currency(totalOutstanding)}</h2>

                        <p>
                            {outstandingInvoices.length === 0
                                ? 'Tidak ada tagihan yang perlu dibayar.'
                                : `${outstandingInvoices.length} tagihan belum lunas.`}
                        </p>
                    </div>

                    <div className="portal-due-card">
                        <div className="portal-summary-label">
                            <span>Jatuh Tempo</span>
                            <div><CalendarDays size={20} /></div>
                        </div>

                        <h2>
                            {nextDueInvoice
                                ? formatDate(nextDueInvoice.due_date)
                                : '-'}
                        </h2>

                        <p>
                            {nextDueInvoice
                                ? `Kamar ${nextDueInvoice.room_no}`
                                : 'Tidak ada jatuh tempo aktif.'}
                        </p>
                    </div>

                    <div className="portal-pending-card">
                        <div className="portal-summary-label">
                            <span>Dalam Verifikasi</span>
                            <div><Clock3 size={20} /></div>
                        </div>

                        <h2>{pendingInvoices.length} Tagihan</h2>

                        <p>Pembayaran menunggu konfirmasi pemilik.</p>
                    </div>
                </section>

                <section className="portal-main-grid">
                    <div className="portal-left-column">
                        <section className="portal-panel">
                            <div className="portal-panel-heading">
                                <div>
                                    <h3>
                                        <ReceiptText size={18} />
                                        Tagihan Aktif Berjalan
                                    </h3>

                                    <p>
                                        Informasi periode dan nominal tagihan
                                        kamar Anda.
                                    </p>
                                </div>

                                <span className="portal-panel-count">
                                    {outstandingInvoices.length} Aktif
                                </span>
                            </div>

                            {outstandingInvoices.length === 0 ? (
                                <div className="portal-empty-state">
                                    <div className="portal-empty-icon">
                                        <CheckCircle2 size={34} />
                                    </div>

                                    <strong>
                                        Tidak Ada Tagihan yang Perlu Dibayar
                                    </strong>

                                    <p>
                                        Saat ini tidak terdapat tagihan
                                        berstatus belum dibayar atau tunggakan.
                                    </p>
                                </div>
                            ) : (
                                <div className="portal-invoice-list">
                                    {outstandingInvoices.map((invoice) => {
                                        const rejectionReason =
                                            invoice.rejection_reason ||
                                            invoice.rejection_note ||
                                            invoice.rejectionReason

                                        const isPending =
                                            invoice.status ===
                                            'MENUNGGU_VERIFIKASI'

                                        return (
                                            <article
                                                key={invoice.id}
                                                className="portal-invoice-card"
                                            >
                                                <div className="portal-invoice-top">
                                                    <div>
                                                        <span className="portal-invoice-label">
                                                            TAGIHAN SEWA
                                                        </span>

                                                        <h4>
                                                            Kamar {invoice.room_no}
                                                        </h4>

                                                        <p>{branchName}</p>
                                                    </div>

                                                    <span
                                                        className={`portal-status ${getStatusClass(invoice.status)}`}
                                                    >
                                                        {getInvoiceStatus(invoice.status)}
                                                    </span>
                                                </div>

                                                <div className="portal-invoice-info-grid">
                                                    <div>
                                                        <span>Periode Sewa</span>
                                                        <strong>
                                                            {formatDate(invoice.period_start)}
                                                            {' – '}
                                                            {formatDate(invoice.period_end)}
                                                        </strong>
                                                    </div>

                                                    <div>
                                                        <span>Jatuh Tempo</span>
                                                        <strong>
                                                            {formatDate(invoice.due_date)}
                                                        </strong>
                                                    </div>
                                                </div>

                                                <div className="portal-invoice-calculation">
                                                    <div>
                                                        <span>Total Sewa</span>
                                                        <strong>
                                                            {currency(invoice.rent_total)}
                                                        </strong>
                                                    </div>

                                                    <div>
                                                        <span>DP Diperhitungkan</span>
                                                        <strong className="portal-deduction">
                                                            - {currency(invoice.dp_deduction)}
                                                        </strong>
                                                    </div>

                                                    <div className="portal-invoice-total">
                                                        <span>Sisa Tagihan</span>
                                                        <strong>
                                                            {currency(invoice.amount_due)}
                                                        </strong>
                                                    </div>
                                                </div>

                                                {rejectionReason && (
                                                    <div className="portal-rejection-note">
                                                        <AlertTriangle size={16} />

                                                        <div>
                                                            <strong>
                                                                Pembayaran Ditolak
                                                            </strong>
                                                            <p>{rejectionReason}</p>
                                                        </div>
                                                    </div>
                                                )}

                                                {isPending ? (
                                                    <div className="portal-pending-info">
                                                        <Clock3 size={16} />
                                                        <span>
                                                            Pembayaran sedang
                                                            menunggu verifikasi
                                                            pemilik. Pengajuan
                                                            pembayaran untuk
                                                            tagihan ini dinonaktifkan
                                                            agar tidak terjadi
                                                            pengajuan ganda.
                                                        </span>
                                                    </div>
                                                ) : (
                                                    <Link
                                                        to="/resident/payment"
                                                        className="portal-pay-btn"
                                                    >
                                                        {rejectionReason
                                                            ? 'Bayar Ulang'
                                                            : 'Bayar Tagihan'}
                                                        <ArrowRight size={16} />
                                                    </Link>
                                                )}
                                            </article>
                                        )
                                    })}
                                </div>
                            )}
                        </section>

                        <section className="portal-panel">
                            <div className="portal-panel-heading">
                                <div>
                                    <h3>
                                        <CreditCard size={18} />
                                        Konfirmasi Pembayaran Mandiri
                                    </h3>

                                    <p>
                                        Pilih metode pembayaran untuk tagihan
                                        sewa yang belum dibayar.
                                    </p>
                                </div>
                            </div>

                            <div className="portal-method-grid">
                                <div className="portal-method-card">
                                    <div className="portal-method-icon">
                                        <CreditCard size={21} />
                                    </div>

                                    <div>
                                        <strong>Transfer Bank</strong>
                                        <p>
                                            Lakukan transfer dan unggah bukti
                                            pembayaran melalui halaman
                                            pembayaran.
                                        </p>
                                    </div>

                                    <span>Online</span>
                                </div>

                                <div className="portal-method-card">
                                    <div className="portal-method-icon">
                                        <Wallet size={21} />
                                    </div>

                                    <div>
                                        <strong>Bayar Cash</strong>
                                        <p>
                                            Serahkan pembayaran kepada pemilik.
                                            Status lunas setelah dikonfirmasi.
                                        </p>
                                    </div>

                                    <span>Offline</span>
                                </div>
                            </div>

                            {payableInvoices.length > 0 && (
                                <Link
                                    to="/resident/payment"
                                    className="portal-method-action"
                                >
                                    Lanjut ke Pembayaran
                                    <ArrowRight size={16} />
                                </Link>
                            )}

                            {pendingInvoices.length > 0 && (
                                <div className="portal-pending-info portal-payment-pending">
                                    <Clock3 size={16} />
                                    <span>
                                        Terdapat pembayaran yang masih
                                        menunggu verifikasi.
                                    </span>
                                </div>
                            )}

                            <p className="portal-payment-rule">
                                <ShieldCheck size={14} />
                                <span>
                                    Pembayaran dilakukan penuh sesuai sisa
                                    tagihan. Tidak tersedia cicilan dan tidak
                                    ada biaya tambahan.
                                </span>
                            </p>
                        </section>

                        <section className="portal-panel portal-adjustment-panel">
                            <div className="portal-adjustment-icon">
                                <CalendarDays size={20} />
                            </div>

                            <div>
                                <h3>
                                    Penyesuaian Tanggal atau Perpanjangan Sewa
                                </h3>

                                <p>
                                    Untuk perubahan jadwal pembayaran atau
                                    perpanjangan masa sewa, silakan
                                    koordinasikan dengan pengelola kost.
                                </p>
                            </div>
                        </section>
                    </div>

                    <div className="portal-right-column">
                        <section
                            className="portal-panel"
                            id="riwayat-transaksi"
                        >
                            <div className="portal-panel-heading">
                                <div>
                                    <h3>
                                        <History size={18} />
                                        Riwayat Transaksi
                                    </h3>

                                    <p>
                                        Daftar tagihan dan transaksi yang
                                        terkait dengan kamar Anda.
                                    </p>
                                </div>

                                <span className="portal-panel-count">
                                    {transactions.length} Data
                                </span>
                            </div>

                            {transactions.length === 0 ? (
                                <div className="portal-small-empty">
                                    Belum terdapat riwayat transaksi.
                                </div>
                            ) : (
                                <div className="portal-transaction-list">
                                    {transactions.map((transaction) => (
                                        <div
                                            className="portal-transaction-item"
                                            key={transaction.id}
                                        >
                                            <div className="portal-transaction-icon">
                                                {transaction.id.startsWith('DP-')
                                                    ? <CircleDollarSign size={18} />
                                                    : <Wallet size={18} />}
                                            </div>

                                            <div className="portal-transaction-info">
                                                <strong>
                                                    {transaction.description}
                                                </strong>

                                                <span>
                                                    {formatDate(transaction.date)}
                                                    {' · '}
                                                    {transaction.method}
                                                </span>

                                                <small
                                                    className={`portal-transaction-status ${getStatusClass(transaction.status)}`}
                                                >
                                                    {getInvoiceStatus(transaction.status)}
                                                </small>
                                            </div>

                                            <strong className="portal-transaction-amount">
                                                {currency(transaction.amount)}
                                            </strong>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </section>

                        <section className="portal-panel">
                            <div className="portal-panel-heading">
                                <div>
                                    <h3>
                                        <ReceiptText size={18} />
                                        Kuitansi Resmi Saya
                                    </h3>

                                    <p>
                                        Kuitansi transaksi yang sudah
                                        diterbitkan.
                                    </p>
                                </div>

                                <span className="portal-panel-count">
                                    {receipts.length} Dokumen
                                </span>
                            </div>

                            {receipts.length === 0 ? (
                                <div className="portal-small-empty">
                                    <FileDown size={29} />
                                    <strong>Belum Ada Kuitansi</strong>
                                    <span>
                                        Kuitansi akan tersedia setelah
                                        pembayaran diverifikasi dan
                                        diterbitkan.
                                    </span>
                                </div>
                            ) : (
                                <div className="portal-receipt-list">
                                    {receipts.map((receipt) => (
                                        <div
                                            className="portal-receipt-item"
                                            key={receipt.id}
                                        >
                                            <div className="portal-receipt-icon">
                                                <ReceiptText size={19} />
                                            </div>

                                            <div className="portal-receipt-info">
                                                <strong>
                                                    {receipt.type === 'DP'
                                                        ? 'Kuitansi DP Booking'
                                                        : 'Kuitansi Pelunasan'}
                                                </strong>

                                                <span>{receipt.number}</span>

                                                <small>
                                                    {formatDate(receipt.date)}
                                                    {' · '}
                                                    {currency(receipt.amount)}
                                                </small>
                                            </div>

                                            <button
                                                type="button"
                                                className="portal-receipt-download"
                                                onClick={() =>
                                                    setSelectedReceipt(receipt)
                                                }
                                                title="Lihat kuitansi"
                                            >
                                                <FileDown size={17} />
                                            </button>
                                        </div>
                                    ))}
                                </div>
                            )}

                            <div className="portal-receipt-note">
                                <ShieldCheck size={15} />
                                <span>
                                    Kuitansi hanya ditampilkan untuk
                                    transaksi yang sudah diverifikasi.
                                </span>
                            </div>
                        </section>

                        <section
                            className="portal-help-card"
                            id="bantuan-penghuni"
                        >
                            <div className="portal-help-heading">
                                <MessageCircle size={19} />

                                <div>
                                    <strong>Bantuan Penghuni</strong>
                                    <span>
                                        Butuh bantuan terkait tagihan?
                                    </span>
                                </div>
                            </div>

                            <p>
                                Hubungi pengelola apabila terdapat
                                ketidaksesuaian nominal atau status
                                pembayaran.
                            </p>

                            <button
                                type="button"
                                onClick={handleContactAdmin}
                                disabled={!adminWhatsAppLink}
                                title={adminWhatsAppLink ? 'Buka WhatsApp Admin Kost' : 'Nomor WhatsApp Admin Kost belum diatur'}
                                style={adminWhatsAppLink ? undefined : { opacity: 0.55, cursor: 'not-allowed' }}
                            >
                                <MessageCircle size={15} />
                                Hubungi Admin Kost
                            </button>

                            {!contactLoading && !adminWhatsAppLink && (
                                <p style={{ marginTop: '8px', fontSize: '12px' }}>
                                    Nomor WhatsApp Admin Kost belum diatur oleh pengelola.
                                </p>
                            )}
                        </section>
                    </div>
                </section>

                <div className="portal-bottom-note">
                    <Info size={15} />
                    <span>
                        Pembayaran transfer atau cash hanya dinyatakan lunas
                        setelah dikonfirmasi oleh pemilik kost.
                    </span>
                </div>
            </div>

            {selectedReceipt && (
                <div
                    className="portal-modal-overlay"
                    onClick={() => setSelectedReceipt(null)}
                >
                    <div
                        className="portal-receipt-modal"
                        onClick={(event) => event.stopPropagation()}
                    >
                        <div className="portal-modal-header">
                            <div>
                                <span>KUITANSI RESMI</span>
                                <h3>Detail Kuitansi</h3>
                            </div>

                            <button
                                type="button"
                                onClick={() => setSelectedReceipt(null)}
                                aria-label="Tutup detail"
                            >
                                <X size={19} />
                            </button>
                        </div>

                        <div className="portal-modal-body">
                            <div className="portal-modal-brand">
                                APRILIA KOST
                            </div>

                            <h2>
                                {selectedReceipt.type === 'DP'
                                    ? 'Kuitansi Uang Muka'
                                    : 'Kuitansi Pembayaran Sewa'}
                            </h2>

                            <span className="portal-modal-number">
                                {selectedReceipt.number}
                            </span>

                            <div className="portal-modal-divider" />

                            <div className="portal-modal-row">
                                <span>Nama Penghuni</span>
                                <strong>
                                    {selectedReceipt.residentName}
                                </strong>
                            </div>

                            <div className="portal-modal-row">
                                <span>Cabang</span>
                                <strong>
                                    {selectedReceipt.branchName}
                                </strong>
                            </div>

                            <div className="portal-modal-row">
                                <span>Nomor Kamar</span>
                                <strong>
                                    {selectedReceipt.roomNo}
                                </strong>
                            </div>

                            <div className="portal-modal-row">
                                <span>Tanggal</span>
                                <strong>
                                    {formatDate(selectedReceipt.date)}
                                </strong>
                            </div>

                            <div className="portal-modal-row">
                                <span>Periode</span>
                                <strong>
                                    {selectedReceipt.period}
                                </strong>
                            </div>

                            <div className="portal-modal-total">
                                <span>Nominal</span>
                                <strong>
                                    {currency(selectedReceipt.amount)}
                                </strong>
                            </div>

                            <p className="portal-print-disclaimer">
                                Tampilan cetak ini merupakan representasi
                                lokal untuk prototipe frontend.
                            </p>

                            <button
                                type="button"
                                className="portal-modal-print-btn"
                                onClick={() =>
                                    handlePrintReceipt(selectedReceipt)
                                }
                            >
                                <FileDown size={17} />
                                Cetak / Simpan PDF
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </ResidentLayout>
    )
}

export default PortalPage
