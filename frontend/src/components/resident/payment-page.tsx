
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
    getCurrentResident,
    getInvoices,
    type Invoice,
} from '../../utils/kost-storage'
import ResidentLayout from '../../layouts/resident-layout'

type PaymentMethod = 'TRANSFER' | 'CASH'

const formatRupiah = (value: number) =>
    new Intl.NumberFormat('id-ID', {
        style: 'currency',
        currency: 'IDR',
        maximumFractionDigits: 0,
    }).format(value)

const formatDate = (value: string) =>
    new Date(`${value}T00:00:00`).toLocaleDateString('id-ID', {
        day: '2-digit',
        month: 'long',
        year: 'numeric',
    })

function PaymentPage() {
    const navigate = useNavigate()
    const resident = getCurrentResident()

    const [invoices] = useState<Invoice[]>(() => getInvoices())
    const [selectedInvoiceId, setSelectedInvoiceId] = useState<number | null>(null)
    const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('TRANSFER')
    const [showCashInfo, setShowCashInfo] = useState(false)

    const residentInvoices = useMemo(() => {
        if (!resident) return []

        return invoices.filter(
            invoice => invoice.resident_id === resident.id
        )
    }, [invoices, resident])

    const payableInvoices = residentInvoices.filter(
        invoice =>
            invoice.status === 'BELUM_BAYAR' ||
            invoice.status === 'TUNGGAK'
    )

    const selectedInvoice = payableInvoices.find(
        invoice => invoice.id === selectedInvoiceId
    ) ?? null

    const pendingInvoice = residentInvoices.find(
        invoice => invoice.status === 'MENUNGGU_VERIFIKASI'
    )

    const handleContinue = () => {
        if (!selectedInvoice) {
            alert('Pilih tagihan yang ingin dibayar terlebih dahulu.')
            return
        }

        if (paymentMethod === 'TRANSFER') {
            navigate(
                `/resident/payment/proof?invoiceId=${selectedInvoice.id}`
            )
            return
        }

        setShowCashInfo(true)
    }

    if (!resident) {
        return (
            <ResidentLayout>
                <div className="payment-page">
                    <div className="payment-empty">
                        <h2>Sesi penghuni tidak ditemukan</h2>
                        <p>Silakan masuk kembali menggunakan akun penghuni.</p>
                        <button onClick={() => navigate('/login')}>
                            Kembali ke Login
                        </button>
                    </div>
                </div>
            </ResidentLayout>
        )
    }

    return (
        <ResidentLayout>
            <main className="payment-page">
                <div className="payment-breadcrumb">
                    Portal Penghuni <span>›</span> Pembayaran Sewa
                </div>

                <div className="payment-heading">
                    <div>
                        <h1>Pembayaran Sewa</h1>
                        <p>
                            Pilih tagihan dan metode pembayaran untuk
                            menyelesaikan kewajiban sewa Anda.
                        </p>
                    </div>
                </div>

                <section className="payment-resident-card">
                    <div>
                        <span className="payment-label">Nama Penghuni</span>
                        <strong>{resident.name}</strong>
                    </div>
                    <div>
                        <span className="payment-label">Nomor Kamar</span>
                        <strong>{resident.room_no}</strong>
                    </div>
                    <div>
                        <span className="payment-label">Kode Cabang</span>
                        <strong>{resident.branch_code}</strong>
                    </div>
                </section>

                {pendingInvoice && (
                    <div className="payment-alert">
                        <strong>Pembayaran sedang diverifikasi</strong>
                        <p>
                            Anda sudah mengirim bukti pembayaran untuk tagihan
                            periode {formatDate(pendingInvoice.period_start)}.
                            Silakan tunggu konfirmasi dari admin sebelum
                            mengirim pembayaran berikutnya.
                        </p>
                    </div>
                )}

                <section className="payment-section">
                    <div className="payment-section-heading">
                        <div>
                            <h2>Pilih Tagihan</h2>
                            <p>Pilih salah satu tagihan yang ingin dibayarkan.</p>
                        </div>
                    </div>

                    {payableInvoices.length === 0 ? (
                        <div className="payment-empty">
                            <div className="payment-empty-icon">✓</div>
                            <h3>Tidak Ada Tagihan yang Perlu Dibayar</h3>
                            <p>
                                Saat ini tidak terdapat tagihan yang berstatus
                                belum dibayar atau tunggakan.
                            </p>
                        </div>
                    ) : (
                        <div className="payment-invoice-list">
                            {payableInvoices.map(invoice => (
                                <button
                                    type="button"
                                    key={invoice.id}
                                    className={`payment-invoice-card ${selectedInvoiceId === invoice.id
                                        ? 'selected'
                                        : ''
                                        }`}
                                    onClick={() => {
                                        setSelectedInvoiceId(invoice.id)
                                        setShowCashInfo(false)
                                    }}
                                >
                                    <span className="payment-invoice-radio">
                                        {selectedInvoiceId === invoice.id
                                            ? '●'
                                            : '○'}
                                    </span>

                                    <span className="payment-invoice-content">
                                        <strong>
                                            Periode Sewa {invoice.period_months} Bulan
                                        </strong>
                                        <span>
                                            {formatDate(invoice.period_start)}
                                            {' – '}
                                            {formatDate(invoice.period_end)}
                                        </span>
                                        <span className="payment-invoice-amount">
                                            {formatRupiah(invoice.amount_due)}
                                        </span>
                                    </span>

                                    <span className={`payment-status ${invoice.status === 'TUNGGAK'
                                        ? 'overdue'
                                        : ''
                                        }`}>
                                        {invoice.status === 'TUNGGAK'
                                            ? 'Tunggak'
                                            : 'Belum Bayar'}
                                    </span>
                                </button>
                            ))}
                        </div>
                    )}
                </section>

                {selectedInvoice && (
                    <>
                        <section className="payment-section">
                            <h2>Rincian Pembayaran</h2>

                            <div className="payment-detail-card">
                                <div className="payment-detail-row">
                                    <span>Total Sewa</span>
                                    <strong>
                                        {formatRupiah(selectedInvoice.rent_total)}
                                    </strong>
                                </div>

                                <div className="payment-detail-row">
                                    <span>Potongan Uang Muka (DP)</span>
                                    <strong className="payment-deduction">
                                        - {formatRupiah(selectedInvoice.dp_deduction)}
                                    </strong>
                                </div>

                                <div className="payment-detail-row">
                                    <span>Jatuh Tempo</span>
                                    <strong>
                                        {formatDate(selectedInvoice.due_date)}
                                    </strong>
                                </div>

                                <div className="payment-detail-total">
                                    <span>Total yang Harus Dibayar</span>
                                    <strong>
                                        {formatRupiah(selectedInvoice.amount_due)}
                                    </strong>
                                </div>

                                <p className="payment-readonly-note">
                                    Nominal pembayaran dihitung otomatis
                                    berdasarkan total sewa setelah dikurangi DP.
                                </p>
                            </div>
                        </section>

                        <section className="payment-section">
                            <h2>Pilih Metode Pembayaran</h2>
                            <p className="payment-section-description">
                                Silakan pilih metode pembayaran yang tersedia.
                            </p>

                            <div className="payment-method-list">
                                <button
                                    type="button"
                                    className={`payment-method-card ${paymentMethod === 'TRANSFER'
                                        ? 'selected'
                                        : ''
                                        }`}
                                    onClick={() => {
                                        setPaymentMethod('TRANSFER')
                                        setShowCashInfo(false)
                                    }}
                                >
                                    <span className="payment-method-icon">↗</span>
                                    <span>
                                        <strong>Transfer Bank</strong>
                                        <small>
                                            Bayar melalui transfer dan unggah
                                            bukti pembayaran.
                                        </small>
                                    </span>
                                    <span className="payment-method-radio">
                                        {paymentMethod === 'TRANSFER' ? '●' : '○'}
                                    </span>
                                </button>

                                <button
                                    type="button"
                                    className={`payment-method-card ${paymentMethod === 'CASH'
                                        ? 'selected'
                                        : ''
                                        }`}
                                    onClick={() => {
                                        setPaymentMethod('CASH')
                                        setShowCashInfo(false)
                                    }}
                                >
                                    <span className="payment-method-icon">Rp</span>
                                    <span>
                                        <strong>Tunai</strong>
                                        <small>
                                            Pembayaran langsung kepada admin
                                            kost.
                                        </small>
                                    </span>
                                    <span className="payment-method-radio">
                                        {paymentMethod === 'CASH' ? '●' : '○'}
                                    </span>
                                </button>
                            </div>
                        </section>

                        {showCashInfo && (
                            <div className="payment-alert">
                                <strong>Pembayaran Tunai</strong>
                                <p>
                                    Silakan lakukan pembayaran langsung kepada pemilik kost.
                                    Pembayaran akan dicatat dan dikonfirmasi oleh pemilik setelah
                                    uang diterima. Tagihan belum dianggap lunas sebelum dikonfirmasi.                                </p>                                <button
                                        type="button"
                                        className="payment-secondary-button"
                                        onClick={() => setShowCashInfo(false)}
                                    >
                                    Mengerti
                                </button>
                            </div>
                        )}

                        <div className="payment-actions">
                            <button
                                type="button"
                                className="payment-back-button"
                                onClick={() => navigate('/resident/portal')}
                            >
                                Kembali
                            </button>

                            <button
                                type="button"
                                className="payment-continue-button"
                                onClick={handleContinue}
                            >
                                {paymentMethod === 'TRANSFER'
                                    ? 'Lanjutkan Pembayaran'
                                    : 'Lihat Instruksi Pembayaran'}
                            </button>
                        </div>
                    </>
                )}
            </main>
        </ResidentLayout>
    )
}

export default PaymentPage
