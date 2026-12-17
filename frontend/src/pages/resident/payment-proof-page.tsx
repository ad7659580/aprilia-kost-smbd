import { useCallback, useEffect, useMemo, useState } from 'react'
import { formatRentPeriod } from '../../constants/rent-period'
import type { ChangeEvent } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import ResidentLayout from '../../layouts/resident-layout'
import {
    getResidentPaymentInvoicesApi,
    getResidentPaymentsApi,
    submitResidentTransferPaymentApi,
    uploadResidentPaymentProofApi,
    type ResidentPaymentInvoiceApi,
    type ResidentPaymentRecordApi,
} from '../../services/resident-payments'

const MAX_FILE_SIZE = 5 * 1024 * 1024

const ALLOWED_TYPES = [
    'image/jpeg',
    'image/png',
    'application/pdf',
]

function formatRupiah(value: number) {
    return new Intl.NumberFormat('id-ID', {
        style: 'currency',
        currency: 'IDR',
        maximumFractionDigits: 0,
    }).format(Number(value) || 0)
}

function formatDate(value: string) {
    const date = new Date(value.includes('T') ? value : `${value}T00:00:00`)
    if (Number.isNaN(date.getTime())) return '-'

    return date.toLocaleDateString('id-ID', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        timeZone: 'Asia/Jakarta',
    })
}

function getErrorMessage(error: unknown) {
    if (error instanceof Error && error.message) return error.message
    return 'Terjadi kesalahan saat menghubungi server. Silakan coba kembali.'
}

function PaymentProofPage() {
    const navigate = useNavigate()
    const [searchParams] = useSearchParams()
    const invoiceId = searchParams.get('invoiceId') || ''

    const [invoice, setInvoice] = useState<ResidentPaymentInvoiceApi | null>(null)
    const [existingPayment, setExistingPayment] = useState<ResidentPaymentRecordApi | null>(null)
    const [pendingPaymentId, setPendingPaymentId] = useState<string | null>(null)
    const [isLoading, setIsLoading] = useState(true)
    const [selectedFile, setSelectedFile] = useState<File | null>(null)
    const [previewUrl, setPreviewUrl] = useState('')
    const [confirmation, setConfirmation] = useState(false)
    const [errorMessage, setErrorMessage] = useState('')
    const [isSubmitting, setIsSubmitting] = useState(false)

    const loadPageData = useCallback(async () => {
        setIsLoading(true)
        setErrorMessage('')

        if (!invoiceId) {
            setInvoice(null)
            setExistingPayment(null)
            setErrorMessage('ID tagihan tidak ditemukan. Silakan pilih tagihan kembali.')
            setIsLoading(false)
            return
        }

        try {
            const [invoices, payments] = await Promise.all([
                getResidentPaymentInvoicesApi(),
                getResidentPaymentsApi(),
            ])

            const selectedInvoice = invoices.find(
                (item) => item.InvoiceId === invoiceId,
            ) ?? null

            if (!selectedInvoice) {
                setInvoice(null)
                setExistingPayment(null)
                setErrorMessage('Tagihan tidak ditemukan atau bukan milik akun penghuni ini.')
                return
            }

            const pendingPayment = payments.find(
                (payment) =>
                    payment.InvoiceId === invoiceId &&
                    payment.Method === 'TRANSFER' &&
                    payment.VerificationStatus === 'MENUNGGU',
            ) ?? null

            setInvoice(selectedInvoice)
            setExistingPayment(pendingPayment)
            setPendingPaymentId(pendingPayment?.PaymentId ?? null)
        } catch (error) {
            setInvoice(null)
            setExistingPayment(null)
            setErrorMessage(getErrorMessage(error))
        } finally {
            setIsLoading(false)
        }
    }, [invoiceId])

    useEffect(() => {
        void loadPageData()
    }, [loadPageData])

    useEffect(() => {
        if (!selectedFile) {
            setPreviewUrl('')
            return
        }

        const url = URL.createObjectURL(selectedFile)
        setPreviewUrl(url)

        return () => URL.revokeObjectURL(url)
    }, [selectedFile])

    const proofAlreadyUploaded = Boolean(existingPayment?.ProofPath)

    const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0]

        setErrorMessage('')
        setSelectedFile(null)
        setConfirmation(false)

        if (!file) return

        const extension = file.name.split('.').pop()?.toLowerCase()
        const validType =
            ALLOWED_TYPES.includes(file.type) ||
            (file.type === '' && ['jpg', 'jpeg', 'png', 'pdf'].includes(extension ?? ''))

        if (!validType) {
            setErrorMessage('Format file tidak sesuai. Gunakan JPG, PNG, atau PDF.')
            event.target.value = ''
            return
        }

        if (file.size > MAX_FILE_SIZE) {
            setErrorMessage('Ukuran file melebihi 5 MB. Silakan pilih file lain.')
            event.target.value = ''
            return
        }

        if (file.size === 0) {
            setErrorMessage('File kosong tidak dapat diunggah. Silakan pilih file lain.')
            event.target.value = ''
            return
        }

        setSelectedFile(file)
    }

    const handleRemoveFile = () => {
        setSelectedFile(null)
        setPreviewUrl('')
        setConfirmation(false)
        setErrorMessage('')

        const input = document.getElementById('payment-proof-input') as HTMLInputElement | null
        if (input) input.value = ''
    }

    const handleSubmit = async () => {
        if (!invoice) return

        if (proofAlreadyUploaded) {
            setErrorMessage('Bukti pembayaran untuk tagihan ini sudah dikirim dan sedang menunggu verifikasi.')
            return
        }

        if (!selectedFile) {
            setErrorMessage('Silakan pilih bukti pembayaran terlebih dahulu.')
            return
        }

        if (!confirmation) {
            setErrorMessage('Silakan centang konfirmasi sebelum mengirim bukti pembayaran.')
            return
        }

        if (isSubmitting) return

        setIsSubmitting(true)
        setErrorMessage('')

        try {
            // Jika pengajuan transfer pernah berhasil dibuat tetapi upload gagal,
            // gunakan PaymentId yang sama agar tidak membuat pembayaran ganda.
            let paymentId = pendingPaymentId

            if (!paymentId) {
                const submitted = await submitResidentTransferPaymentApi(invoice.InvoiceId)
                paymentId = submitted.paymentId
                setPendingPaymentId(paymentId)
            }

            await uploadResidentPaymentProofApi(paymentId, selectedFile)
            navigate('/resident/payment', {
                state: {
                    paymentProofSubmitted: true,
                },
            })
        } catch (error) {
            setErrorMessage(getErrorMessage(error))
        } finally {
            setIsSubmitting(false)
        }
    }

    const isInvoiceWaitingWithoutPayment = useMemo(
        () => invoice?.Status === 'MENUNGGU_VERIFIKASI' && !existingPayment,
        [invoice, existingPayment],
    )

    if (isLoading) {
        return (
            <ResidentLayout>
                <div className="payment-proof-page">
                    <div className="payment-proof-card">
                        <h2>Memuat tagihan...</h2>
                        <p>Data tagihan sedang diambil dari server.</p>
                    </div>
                </div>
            </ResidentLayout>
        )
    }

    if (!invoice) {
        return (
            <ResidentLayout>
                <div className="payment-proof-page">
                    <div className="payment-proof-card">
                        <h2>Tagihan tidak tersedia</h2>
                        <p>{errorMessage || 'Data tagihan tidak ditemukan.'}</p>
                        <button
                            className="payment-proof-primary"
                            onClick={() => navigate('/resident/payment')}
                        >
                            Kembali ke Pembayaran
                        </button>
                    </div>
                </div>
            </ResidentLayout>
        )
    }

    if (proofAlreadyUploaded) {
        return (
            <ResidentLayout>
                <div className="payment-proof-page">
                    <div className="payment-proof-card">
                        <div className="payment-proof-icon">✓</div>
                        <h2>Bukti Pembayaran Sudah Dikirim</h2>
                        <p>
                            Bukti transfer untuk tagihan ini sudah diterima server dan sedang menunggu verifikasi pemilik.
                            Anda tidak perlu mengunggahnya kembali.
                        </p>
                        <button
                            className="payment-proof-primary"
                            onClick={() => navigate('/resident/payment')}
                        >
                            Kembali ke Pembayaran
                        </button>
                    </div>
                </div>
            </ResidentLayout>
        )
    }

    return (
        <ResidentLayout>
            <div className="payment-proof-page">
                <div className="payment-proof-container">
                    <button
                        className="payment-proof-back"
                        onClick={() => navigate('/resident/payment')}
                        disabled={isSubmitting}
                    >
                        ← Kembali ke Pembayaran Sewa
                    </button>

                    <div className="payment-proof-heading">
                        <h1>Unggah Bukti Pembayaran</h1>
                        <p>
                            Unggah bukti transfer untuk menyelesaikan pembayaran sewa kamar.
                        </p>
                    </div>

                    <section className="payment-proof-card">
                        <h2>Ringkasan Tagihan</h2>

                        <div className="payment-proof-detail">
                            <span>Nama Penghuni</span>
                            <strong>{invoice.ResidentName}</strong>
                        </div>
                        <div className="payment-proof-detail">
                            <span>Cabang</span>
                            <strong>{invoice.BranchName}</strong>
                        </div>
                        <div className="payment-proof-detail">
                            <span>Nomor Kamar</span>
                            <strong>{invoice.RoomNo}</strong>
                        </div>
                        <div className="payment-proof-detail">
                            <span>Periode Sewa</span>
                            <strong>
                                {formatDate(invoice.StartDate)} - {formatDate(invoice.EndDate)}
                            </strong>
                        </div>
                        <div className="payment-proof-detail">
                            <span>Durasi Sewa</span>
                            <strong>{formatRentPeriod(invoice.Period, invoice.PeriodUnit)}</strong>
                        </div>
                        <div className="payment-proof-detail">
                            <span>Total Pembayaran</span>
                            <strong className="payment-proof-amount">
                                {formatRupiah(invoice.AmountDue)}
                            </strong>
                        </div>
                    </section>

                    {isInvoiceWaitingWithoutPayment && (
                        <div className="payment-proof-error" role="alert">
                            Status tagihan sudah menunggu verifikasi, tetapi data pengajuan transfer tidak ditemukan.
                            Silakan kembali ke halaman pembayaran dan hubungi pemilik jika status tetap sama.
                        </div>
                    )}

                    <section className="payment-proof-card">
                        <h2>Bukti Transfer</h2>
                        <p className="payment-proof-description">
                            Pilih bukti transfer yang ingin Anda kirim. Pastikan gambar atau dokumen terbaca dengan jelas.
                        </p>

                        <div className="payment-proof-upload">
                            <input
                                id="payment-proof-input"
                                type="file"
                                accept=".jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf"
                                onChange={handleFileChange}
                                disabled={isSubmitting || isInvoiceWaitingWithoutPayment}
                            />

                            <label htmlFor="payment-proof-input">
                                <span className="payment-proof-upload-icon">↑</span>
                                <strong>Pilih File Bukti Transfer</strong>
                                <span>Format JPG, PNG, atau PDF</span>
                                <span>Maksimal ukuran file 5 MB</span>
                            </label>
                        </div>

                        {errorMessage && (
                            <div className="payment-proof-error" role="alert">
                                {errorMessage}
                            </div>
                        )}

                        {selectedFile && (
                            <div className="payment-proof-preview">
                                <div className="payment-proof-file-info">
                                    <div>
                                        <strong>{selectedFile.name}</strong>
                                        <span>{(selectedFile.size / 1024 / 1024).toFixed(2)} MB</span>
                                    </div>

                                    <button
                                        type="button"
                                        onClick={handleRemoveFile}
                                        disabled={isSubmitting}
                                    >
                                        Hapus
                                    </button>
                                </div>

                                {selectedFile.type.startsWith('image/') && (
                                    <img
                                        src={previewUrl}
                                        alt="Pratinjau bukti transfer"
                                        className="payment-proof-image"
                                    />
                                )}

                                {selectedFile.type === 'application/pdf' && (
                                    <div className="payment-proof-pdf">
                                        <span>PDF</span>
                                        <strong>{selectedFile.name}</strong>
                                        <p>File PDF siap dikirim.</p>
                                    </div>
                                )}
                            </div>
                        )}
                    </section>

                    <section className="payment-proof-confirmation">
                        <label>
                            <input
                                type="checkbox"
                                checked={confirmation}
                                onChange={(event) => setConfirmation(event.target.checked)}
                                disabled={!selectedFile || isSubmitting || isInvoiceWaitingWithoutPayment}
                            />
                            <span>
                                Saya menyatakan bahwa bukti transfer yang diunggah benar dan sesuai dengan pembayaran tagihan yang dipilih.
                            </span>
                        </label>
                    </section>

                    <button
                        className="payment-proof-primary"
                        onClick={() => void handleSubmit()}
                        disabled={
                            !selectedFile ||
                            !confirmation ||
                            isSubmitting ||
                            isInvoiceWaitingWithoutPayment
                        }
                    >
                        {isSubmitting ? 'Mengirim...' : 'Kirim Bukti Pembayaran'}
                    </button>

                    <p className="payment-proof-note">
                        Setelah bukti berhasil diunggah, status pembayaran menunggu verifikasi pemilik.
                    </p>
                </div>
            </div>
        </ResidentLayout>
    )
}

export default PaymentProofPage
