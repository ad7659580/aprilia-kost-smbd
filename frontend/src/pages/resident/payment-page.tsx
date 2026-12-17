import { useCallback, useEffect, useMemo, useState } from 'react'
import { formatRentPeriod } from '../../constants/rent-period'
import { useNavigate } from 'react-router-dom'
import ResidentLayout from '../../layouts/resident-layout'
import PageBreadcrumb from '../../components/common/page-breadcrumb'
import {
    getResidentContactInfoApi,
    type ResidentContactInfoApi,
} from '../../services/resident-portal'
import {
    getResidentPaymentInvoicesApi,
    type ResidentPaymentInvoiceApi,
} from '../../services/resident-payments'

type PaymentMethod = 'TRANSFER' | 'CASH'

const formatRupiah = (value: number) =>
    new Intl.NumberFormat('id-ID', {
        style: 'currency',
        currency: 'IDR',
        maximumFractionDigits: 0,
    }).format(Number(value) || 0)

const formatDate = (value: string) => {
    const date = new Date(value)
    if (Number.isNaN(date.getTime())) return '-'

    return date.toLocaleDateString('id-ID', {
        day: '2-digit',
        month: 'long',
        year: 'numeric',
        timeZone: 'Asia/Jakarta',
    })
}

function getErrorMessage(error: unknown): string {
    if (error instanceof Error && error.message) return error.message
    return 'Tagihan belum dapat dimuat. Silakan coba kembali.'
}

function PaymentPage() {
    const navigate = useNavigate()

    const [invoices, setInvoices] = useState<ResidentPaymentInvoiceApi[]>([])
    const [isLoading, setIsLoading] = useState(true)
    const [loadError, setLoadError] = useState('')
    const [selectedInvoiceId, setSelectedInvoiceId] = useState<string | null>(null)
    const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('TRANSFER')
    const [showCashInfo, setShowCashInfo] = useState(false)
    const [contactInfo, setContactInfo] = useState<ResidentContactInfoApi | null>(null)
    const [contactLoading, setContactLoading] = useState(true)
    const [contactError, setContactError] = useState('')

    // Rekening penerima berasal dari Pengaturan Sistem cabang (diisi Owner).
    useEffect(() => {
        let isActive = true

        getResidentContactInfoApi()
            .then((data) => {
                if (isActive) setContactInfo(data)
            })
            .catch((error) => {
                if (isActive) setContactError(getErrorMessage(error))
            })
            .finally(() => {
                if (isActive) setContactLoading(false)
            })

        return () => {
            isActive = false
        }
    }, [])

    const loadInvoices = useCallback(async () => {
        setIsLoading(true)
        setLoadError('')

        try {
            const data = await getResidentPaymentInvoicesApi()
            setInvoices(data)

            setSelectedInvoiceId((currentId) => {
                if (currentId && data.some((invoice) => invoice.InvoiceId === currentId)) {
                    return currentId
                }
                return null
            })
        } catch (error) {
            setLoadError(getErrorMessage(error))
        } finally {
            setIsLoading(false)
        }
    }, [])

    useEffect(() => {
        void loadInvoices()
    }, [loadInvoices])

    const payableInvoices = useMemo(
        () => invoices.filter(
            (invoice) =>
                invoice.Status === 'BELUM_DIBAYAR' ||
                invoice.Status === 'TUNGGAK',
        ),
        [invoices],
    )

    const selectedInvoice = payableInvoices.find(
        (invoice) => invoice.InvoiceId === selectedInvoiceId,
    ) ?? null

    const pendingInvoice = invoices.find(
        (invoice) => invoice.Status === 'MENUNGGU_VERIFIKASI',
    )

    // Data identitas ditampilkan dari respons API yang sudah dibatasi oleh sesi penghuni.
    const residentInfo = invoices[0]

    const handleContinue = () => {
        if (!selectedInvoice) {
            alert('Pilih tagihan yang ingin dibayar terlebih dahulu.')
            return
        }

        if (paymentMethod === 'TRANSFER') {
            navigate(
                `/resident/payment/proof?invoiceId=${encodeURIComponent(selectedInvoice.InvoiceId)}`,
            )
            return
        }

        setShowCashInfo(true)
    }

    return (
        <ResidentLayout>
            <main className="payment-page">
                <PageBreadcrumb items={['Portal Penghuni', 'Pembayaran Sewa']} />

                <div className="payment-heading">
                    <div>
                        <h1 className="page-title-standard">Pembayaran Sewa</h1>
                        <p>
                            Pilih tagihan dan metode pembayaran untuk
                            menyelesaikan kewajiban sewa Anda.
                        </p>
                    </div>
                </div>

                {residentInfo && (
                    <section className="payment-resident-card">
                        <div>
                            <span className="payment-label">Nama Penghuni</span>
                            <strong>{residentInfo.ResidentName}</strong>
                        </div>
                        <div>
                            <span className="payment-label">Nomor Kamar</span>
                            <strong>{residentInfo.RoomNo}</strong>
                        </div>
                        <div>
                            <span className="payment-label">Cabang</span>
                            <strong>{residentInfo.BranchName}</strong>
                        </div>
                    </section>
                )}

                {loadError && (
                    <div className="payment-alert" role="alert">
                        <strong>Tagihan gagal dimuat</strong>
                        <p>{loadError}</p>
                        <button
                            type="button"
                            className="payment-secondary-button"
                            onClick={() => void loadInvoices()}
                        >
                            Coba Lagi
                        </button>
                    </div>
                )}

                {pendingInvoice && !loadError && (
                    <div className="payment-alert">
                        <strong>Pembayaran sedang diverifikasi</strong>
                        <p>
                            Anda sudah mengirim bukti pembayaran untuk tagihan
                            periode {formatDate(pendingInvoice.StartDate)}.
                            Silakan tunggu konfirmasi dari pemilik sebelum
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

                    {isLoading ? (
                        <div className="payment-empty">
                            <h3>Memuat tagihan...</h3>
                            <p>Data sedang diambil dari server.</p>
                        </div>
                    ) : loadError ? null : payableInvoices.length === 0 ? (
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
                            {payableInvoices.map((invoice) => (
                                <button
                                    type="button"
                                    key={invoice.InvoiceId}
                                    className={`payment-invoice-card ${selectedInvoiceId === invoice.InvoiceId ? 'selected' : ''}`}
                                    onClick={() => {
                                        setSelectedInvoiceId(invoice.InvoiceId)
                                        setShowCashInfo(false)
                                    }}
                                >
                                    <span className="payment-invoice-radio">
                                        {selectedInvoiceId === invoice.InvoiceId ? '●' : '○'}
                                    </span>

                                    <span className="payment-invoice-content">
                                        <strong>
                                            Periode Sewa {formatRentPeriod(invoice.Period, invoice.PeriodUnit)}
                                        </strong>
                                        <span>
                                            {formatDate(invoice.StartDate)}
                                            {' – '}
                                            {formatDate(invoice.EndDate)}
                                        </span>
                                        <span className="payment-invoice-amount">
                                            {formatRupiah(invoice.AmountDue)}
                                        </span>
                                    </span>

                                    <span className={`payment-status ${invoice.Status === 'TUNGGAK' ? 'overdue' : ''}`}>
                                        {invoice.Status === 'TUNGGAK' ? 'Tunggak' : 'Belum Bayar'}
                                    </span>
                                </button>
                            ))}
                        </div>
                    )}
                </section>

                {selectedInvoice && !isLoading && !loadError && (
                    <>
                        <section className="payment-section">
                            <h2>Rincian Pembayaran</h2>

                            <div className="payment-detail-card">
                                <div className="payment-detail-row">
                                    <span>Total Sewa</span>
                                    <strong>{formatRupiah(selectedInvoice.TotalAmount)}</strong>
                                </div>

                                <div className="payment-detail-row">
                                    <span>Potongan Uang Muka (DP)</span>
                                    <strong className="payment-deduction">
                                        - {formatRupiah(selectedInvoice.DPApplied)}
                                    </strong>
                                </div>

                                <div className="payment-detail-row">
                                    <span>Jatuh Tempo</span>
                                    <strong>{formatDate(selectedInvoice.DueDate)}</strong>
                                </div>

                                <div className="payment-detail-total">
                                    <span>Total yang Harus Dibayar</span>
                                    <strong>{formatRupiah(selectedInvoice.AmountDue)}</strong>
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
                                    className={`payment-method-card ${paymentMethod === 'TRANSFER' ? 'selected' : ''}`}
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
                                    className={`payment-method-card ${paymentMethod === 'CASH' ? 'selected' : ''}`}
                                    onClick={() => {
                                        setPaymentMethod('CASH')
                                        setShowCashInfo(false)
                                    }}
                                >
                                    <span className="payment-method-icon">Rp</span>
                                    <span>
                                        <strong>Tunai</strong>
                                        <small>
                                            Pembayaran langsung kepada pemilik kost.
                                        </small>
                                    </span>
                                    <span className="payment-method-radio">
                                        {paymentMethod === 'CASH' ? '●' : '○'}
                                    </span>
                                </button>
                            </div>
                        </section>

                        {paymentMethod === 'TRANSFER' && (
                            <div className="payment-alert payment-bank-info" role="status">
                                <strong>Rekening Penerima Transfer</strong>
                                {contactLoading ? (
                                    <p>Memuat informasi rekening...</p>
                                ) : contactError ? (
                                    <p>Informasi rekening belum dapat dimuat: {contactError}</p>
                                ) : contactInfo?.bankAccount ? (
                                    <>
                                        <p className="payment-bank-account">{contactInfo.bankAccount}</p>
                                        <p>
                                            Transfer sesuai nominal tagihan ke rekening di atas
                                            {contactInfo.branchName ? ` (cabang ${contactInfo.branchName})` : ''},
                                            lalu unggah bukti pembayaran pada langkah berikutnya.
                                        </p>
                                    </>
                                ) : (
                                    <p>
                                        Rekening penerima belum diatur oleh pengelola kost. Silakan
                                        hubungi pengelola sebelum melakukan transfer.
                                    </p>
                                )}
                            </div>
                        )}

                        {showCashInfo && (
                            <div className="payment-alert">
                                <strong>Pembayaran Tunai</strong>
                                <p>
                                    Silakan lakukan pembayaran langsung kepada
                                    pemilik kost. Pembayaran akan dicatat dan
                                    dikonfirmasi oleh pemilik setelah uang
                                    diterima. Tagihan belum dianggap lunas
                                    sebelum dikonfirmasi.
                                </p>
                                <button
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
                                disabled={
                                    Boolean(pendingInvoice) ||
                                    (paymentMethod === 'CASH' && showCashInfo)
                                }
                                aria-disabled={
                                    Boolean(pendingInvoice) ||
                                    (paymentMethod === 'CASH' && showCashInfo)
                                }
                            >
                                {paymentMethod === 'TRANSFER'
                                    ? 'Lanjutkan Pembayaran'
                                    : showCashInfo
                                        ? 'Instruksi Ditampilkan'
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
