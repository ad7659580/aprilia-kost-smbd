import { useEffect, useMemo, useState } from 'react'
import {
    Download,
    FileText,
    MessageCircle,
    Search,
    X,
    RefreshCw,
    ReceiptText,
    Wallet,
    AlertTriangle,
    ExternalLink,
} from 'lucide-react'

import OwnerLayout from '../../layouts/owner-layout'
import { getBranchesApi, type BranchApi } from '../../services/branches'
import {
    getReceiptsApi,
    downloadReceiptPdfApi,
    type ReceiptApi,
} from '../../services/receipts'
import { getBookingWhatsAppApi } from '../../services/bookings'

const ACTIVE_BRANCH_KEY = 'aprilia_kost_active_branch'
const ALL_BRANCHES = 'ALL'

type ReceiptType = 'DP_BOOKING' | 'SEWA'

type Receipt = {
    id: string
    bookingId: string | null
    receiptNumber: string
    type: ReceiptType
    recipientName: string
    branchName: string
    roomNo: string
    date: string
    amount: number
    pdfPath: string | null
}

const formatRupiah = (value: number) =>
    new Intl.NumberFormat('id-ID', {
        style: 'currency',
        currency: 'IDR',
        maximumFractionDigits: 0,
    }).format(Number(value) || 0)

const formatDate = (value?: string | null) => {
    if (!value) return '-'

    const raw = value.length > 10 ? value.slice(0, 10) : value
    const date = new Date(`${raw}T00:00:00`)

    if (Number.isNaN(date.getTime())) return '-'

    return date.toLocaleDateString('id-ID', {
        day: '2-digit',
        month: 'long',
        year: 'numeric',
    })
}

const mapReceipt = (item: ReceiptApi): Receipt => ({
    id: item.ReceiptId,
    bookingId: item.BookingId,
    receiptNumber: item.ReceiptNo,
    type: item.Type === 'SEWA' ? 'SEWA' : 'DP_BOOKING',
    recipientName: item.TenantName || '-',
    branchName: item.BranchName || '-',
    roomNo: item.RoomNo || '-',
    date: item.IssuedAt,
    amount: Number(item.Amount) || 0,
    pdfPath: item.PdfPath,
})

function ReceiptsPage() {
    const [branches, setBranches] = useState<BranchApi[]>([])
    const [branchesLoaded, setBranchesLoaded] = useState(false)
    const [receipts, setReceipts] = useState<Receipt[]>([])
    const [activeBranch, setActiveBranch] = useState(
        () => localStorage.getItem(ACTIVE_BRANCH_KEY) || ALL_BRANCHES,
    )

    const [search, setSearch] = useState('')
    const [typeFilter, setTypeFilter] = useState<'SEMUA' | ReceiptType>('SEMUA')
    const [selectedReceiptId, setSelectedReceiptId] = useState<string | null>(null)
    const [isLoading, setIsLoading] = useState(true)
    const [isDownloading, setIsDownloading] = useState(false)
    const [isOpeningWhatsapp, setIsOpeningWhatsapp] = useState(false)
    const [loadError, setLoadError] = useState('')
    const [actionError, setActionError] = useState('')

    useEffect(() => {
        let cancelled = false

        const loadBranches = async () => {
            try {
                const data = await getBranchesApi()
                if (!cancelled) setBranches(data)
            } catch (error) {
                if (!cancelled) {
                    setLoadError(
                        error instanceof Error
                            ? error.message
                            : 'Gagal memuat daftar cabang.',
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
            const branchCode =
                customEvent.detail?.branchCode ||
                localStorage.getItem(ACTIVE_BRANCH_KEY) ||
                ALL_BRANCHES

            setActiveBranch(branchCode)
            setSelectedReceiptId(null)
        }

        const handleStorageChange = (event: StorageEvent) => {
            if (event.key === ACTIVE_BRANCH_KEY || event.key === null) {
                setActiveBranch(
                    localStorage.getItem(ACTIVE_BRANCH_KEY) || ALL_BRANCHES,
                )
                setSelectedReceiptId(null)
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

        let cancelled = false

        const loadReceipts = async () => {
            setIsLoading(true)
            setLoadError('')

            try {
                let branchId: string | undefined

                if (activeBranch !== ALL_BRANCHES) {
                    const branch = branches.find(
                        item => item.BranchCode === activeBranch,
                    )

                    if (!branch) {
                        setReceipts([])
                        setLoadError('Cabang aktif tidak ditemukan pada data backend.')
                        return
                    }

                    branchId = branch.BranchId
                }

                const data = await getReceiptsApi({ branchId })
                if (cancelled) return

                const mapped = data.map(mapReceipt)
                setReceipts(mapped)
                setSelectedReceiptId(current =>
                    current && mapped.some(item => item.id === current)
                        ? current
                        : null,
                )
            } catch (error) {
                if (!cancelled) {
                    setReceipts([])
                    setSelectedReceiptId(null)
                    setLoadError(
                        error instanceof Error
                            ? error.message
                            : 'Gagal memuat daftar kuitansi dari server.',
                    )
                }
            } finally {
                if (!cancelled) setIsLoading(false)
            }
        }

        void loadReceipts()
        return () => {
            cancelled = true
        }
    }, [activeBranch, branches, branchesLoaded])

    const filteredReceipts = useMemo(() => {
        const keyword = search.toLowerCase().trim()

        return receipts.filter(receipt => {
            const matchSearch =
                !keyword ||
                receipt.receiptNumber.toLowerCase().includes(keyword) ||
                receipt.recipientName.toLowerCase().includes(keyword) ||
                receipt.roomNo.toLowerCase().includes(keyword) ||
                receipt.branchName.toLowerCase().includes(keyword)

            const matchType =
                typeFilter === 'SEMUA' || receipt.type === typeFilter

            return matchSearch && matchType
        })
    }, [receipts, search, typeFilter])

    const selectedReceipt =
        receipts.find(item => item.id === selectedReceiptId) || null

    const dpReceipts = receipts.filter(item => item.type === 'DP_BOOKING')
    const rentReceipts = receipts.filter(item => item.type === 'SEWA')
    const totalAmount = receipts.reduce((total, item) => total + item.amount, 0)

    const handleDownload = async (receipt: Receipt) => {
        if (isDownloading) return

        setIsDownloading(true)
        setActionError('')

        try {
            const blob = await downloadReceiptPdfApi(receipt.id)
            const pdfBlob = blob.type === 'application/pdf'
                ? blob
                : new Blob([blob], { type: 'application/pdf' })
            const objectUrl = URL.createObjectURL(pdfBlob)
            const link = document.createElement('a')

            link.href = objectUrl
            link.download = `${receipt.receiptNumber || 'kuitansi'}.pdf`
            document.body.appendChild(link)
            link.click()
            link.remove()
            window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000)
        } catch (error) {
            setActionError(
                error instanceof Error
                    ? error.message
                    : 'Gagal mengunduh PDF kuitansi.',
            )
        } finally {
            setIsDownloading(false)
        }
    }

    const handleWhatsApp = async (receipt: Receipt) => {
        if (!receipt.bookingId || isOpeningWhatsapp) return

        const popup = window.open('', '_blank')
        if (!popup) {
            setActionError('Izinkan pop-up browser untuk membuka WhatsApp.')
            return
        }

        setIsOpeningWhatsapp(true)
        setActionError('')

        try {
            const result = await getBookingWhatsAppApi(receipt.bookingId)
            popup.location.href = result.whatsappUrl
        } catch (error) {
            popup.close()
            setActionError(
                error instanceof Error
                    ? error.message
                    : 'Gagal menyiapkan tautan WhatsApp kuitansi DP.',
            )
        } finally {
            setIsOpeningWhatsapp(false)
        }
    }

    const getTypeLabel = (type: ReceiptType) =>
        type === 'DP_BOOKING' ? 'DP Booking' : 'Sewa'

    return (
        <OwnerLayout>
            <div className="receipts-page">
                <div className="receipts-breadcrumb">
                    Finansial &amp; Kontrak <span>/</span> Kuitansi
                </div>

                <div className="receipts-heading">
                    <div>
                        <h1>Kuitansi</h1>
                        <p>
                            Lihat kuitansi pembayaran DP booking maupun pembayaran sewa yang diterbitkan oleh sistem.
                        </p>
                    </div>
                </div>

                {(loadError || actionError) && (
                    <div className="receipts-error" role="alert">
                        <AlertTriangle size={16} />
                        <span>{loadError || actionError}</span>
                    </div>
                )}

                <div className="receipts-summary">
                    <div className="receipts-summary-card">
                        <div className="receipts-summary-icon"><ReceiptText size={20} /></div>
                        <span>Total Kuitansi</span>
                        <h2>{receipts.length}</h2>
                        <small>Jumlah kuitansi dari server</small>
                    </div>

                    <div className="receipts-summary-card">
                        <div className="receipts-summary-icon"><Wallet size={20} /></div>
                        <span>Kuitansi Sewa</span>
                        <h2>{rentReceipts.length}</h2>
                        <small>Pembayaran sewa</small>
                    </div>

                    <div className="receipts-summary-card">
                        <div className="receipts-summary-icon"><FileText size={20} /></div>
                        <span>Kuitansi DP Booking</span>
                        <h2>{dpReceipts.length}</h2>
                        <small>Bukti pembayaran uang muka</small>
                    </div>

                    <div className="receipts-summary-card">
                        <div className="receipts-summary-icon">Rp</div>
                        <span>Total Nominal</span>
                        <h2>{formatRupiah(totalAmount)}</h2>
                        <small>Akumulasi nominal kuitansi</small>
                    </div>
                </div>

                <section className="receipts-list-panel">
                    <div className="receipts-panel-heading">
                        <div>
                            <h2>Daftar Kuitansi</h2>
                            <p>
                                Pilih kuitansi untuk melihat rincian dan mengunduh PDF resmi dari backend.
                            </p>
                        </div>

                        <span className="receipts-count">
                            {filteredReceipts.length} kuitansi
                        </span>
                    </div>

                    <div className="receipts-toolbar">
                        <div className="receipts-search">
                            <Search size={17} />
                            <input
                                value={search}
                                onChange={event => setSearch(event.target.value)}
                                placeholder="Cari nomor kuitansi, nama, cabang, atau kamar..."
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

                        <select
                            value={typeFilter}
                            onChange={event => setTypeFilter(event.target.value as 'SEMUA' | ReceiptType)}
                            aria-label="Filter jenis kuitansi"
                        >
                            <option value="SEMUA">Semua Jenis</option>
                            <option value="SEWA">Kuitansi Sewa</option>
                            <option value="DP_BOOKING">Kuitansi DP Booking</option>
                        </select>

                        <button
                            type="button"
                            className="receipts-secondary-button"
                            onClick={() => {
                                setSearch('')
                                setTypeFilter('SEMUA')
                                setSelectedReceiptId(null)
                            }}
                            title="Atur ulang filter"
                        >
                            <RefreshCw size={16} />
                        </button>
                    </div>

                    <div className="receipts-table-wrapper">
                        <table className="receipts-table">
                            <thead>
                                <tr>
                                    <th>No.</th>
                                    <th>Nomor Kuitansi</th>
                                    <th>Penerima</th>
                                    <th>Cabang / Kamar</th>
                                    <th>Jenis</th>
                                    <th>Tanggal Terbit</th>
                                    <th>Nominal</th>
                                    <th>Status</th>
                                    <th>Aksi</th>
                                </tr>
                            </thead>

                            <tbody>
                                {filteredReceipts.map((receipt, index) => (
                                    <tr key={receipt.id}>
                                        <td>{index + 1}</td>
                                        <td>
                                            <strong className="receipts-number">{receipt.receiptNumber}</strong>
                                        </td>
                                        <td><strong>{receipt.recipientName}</strong></td>
                                        <td>
                                            {receipt.branchName}
                                            <small>Kamar {receipt.roomNo}</small>
                                        </td>
                                        <td>
                                            <span className={`receipts-type ${receipt.type.toLowerCase()}`}>
                                                {getTypeLabel(receipt.type)}
                                            </span>
                                        </td>
                                        <td>{formatDate(receipt.date)}</td>
                                        <td><strong>{formatRupiah(receipt.amount)}</strong></td>
                                        <td>
                                            <span className="receipts-status diterbitkan">Diterbitkan</span>
                                        </td>
                                        <td>
                                            <button
                                                type="button"
                                                className="receipts-detail-button"
                                                onClick={() => {
                                                    setSelectedReceiptId(receipt.id)
                                                    setActionError('')
                                                }}
                                            >
                                                Detail
                                            </button>
                                        </td>
                                    </tr>
                                ))}

                                {!isLoading && filteredReceipts.length === 0 && (
                                    <tr>
                                        <td colSpan={9} className="receipts-empty">
                                            <div><ReceiptText size={30} /></div>
                                            <strong>Kuitansi Tidak Ditemukan</strong>
                                            <small>
                                                {loadError
                                                    ? 'Data kuitansi belum berhasil dimuat dari backend.'
                                                    : 'Belum ada kuitansi yang sesuai dengan pencarian atau filter.'}
                                            </small>
                                        </td>
                                    </tr>
                                )}

                                {isLoading && (
                                    <tr>
                                        <td colSpan={9} className="receipts-empty">
                                            Memuat data kuitansi dari server...
                                        </td>
                                    </tr>
                                )}
                            </tbody>
                        </table>
                    </div>
                </section>

                {selectedReceipt && (
                    <div className="receipts-modal-overlay">
                        <div className="receipts-modal" role="dialog" aria-modal="true" aria-labelledby="receipt-modal-title">
                            <div className="receipts-modal-header">
                                <div>
                                    <span>DETAIL KUITANSI</span>
                                    <h2 id="receipt-modal-title">Kuitansi Pembayaran</h2>
                                </div>

                                <button
                                    type="button"
                                    className="receipts-close-button"
                                    onClick={() => setSelectedReceiptId(null)}
                                    aria-label="Tutup detail kuitansi"
                                >
                                    <X size={20} />
                                </button>
                            </div>

                            <div className="receipts-print-area">
                                <div className="receipts-document-brand">
                                    <div className="receipts-brand-mark">AK</div>
                                    <div>
                                        <h2>APRILIA KOST</h2>
                                        <p>Bukti Pembayaran Resmi</p>
                                    </div>
                                </div>

                                <div className="receipts-document-title">
                                    <h3>KUITANSI</h3>
                                    <span>{getTypeLabel(selectedReceipt.type)}</span>
                                </div>

                                <div className="receipts-document-number">
                                    <span>Nomor Kuitansi</span>
                                    <strong>{selectedReceipt.receiptNumber}</strong>
                                </div>

                                <div className="receipts-document-divider" />

                                <div className="receipts-document-details">
                                    <div>
                                        <span>Telah diterima dari</span>
                                        <strong>{selectedReceipt.recipientName}</strong>
                                    </div>
                                    <div>
                                        <span>Cabang</span>
                                        <strong>{selectedReceipt.branchName}</strong>
                                    </div>
                                    <div>
                                        <span>Nomor Kamar</span>
                                        <strong>{selectedReceipt.roomNo}</strong>
                                    </div>
                                    <div>
                                        <span>Tanggal Terbit</span>
                                        <strong>{formatDate(selectedReceipt.date)}</strong>
                                    </div>
                                    <div>
                                        <span>Keperluan</span>
                                        <strong>{selectedReceipt.type === 'DP_BOOKING' ? 'Pembayaran uang muka booking kamar' : 'Pembayaran sewa kamar'}</strong>
                                    </div>
                                    <div>
                                        <span>Status Kuitansi</span>
                                        <strong>Diterbitkan oleh sistem</strong>
                                    </div>
                                </div>

                                <div className="receipts-document-amount">
                                    <span>Jumlah Pembayaran</span>
                                    <strong>{formatRupiah(selectedReceipt.amount)}</strong>
                                </div>

                                <div className="receipts-document-footer">
                                    <p>Dokumen PDF resmi tersedia melalui server Aprilia Kost.</p>
                                    <div>
                                        <span>Aprilia Kost</span>
                                        <strong>Pengelola</strong>
                                    </div>
                                </div>
                            </div>

                            <div className="receipts-modal-actions no-print">
                                {selectedReceipt.type === 'DP_BOOKING' && selectedReceipt.bookingId && (
                                    <button
                                        type="button"
                                        className="receipts-whatsapp-button"
                                        onClick={() => void handleWhatsApp(selectedReceipt)}
                                        disabled={isOpeningWhatsapp}
                                    >
                                        <MessageCircle size={16} />
                                        {isOpeningWhatsapp ? 'Menyiapkan...' : 'Kirim via WhatsApp'}
                                        <ExternalLink size={14} />
                                    </button>
                                )}

                                <button
                                    type="button"
                                    className="receipts-secondary-button"
                                    onClick={() => setSelectedReceiptId(null)}
                                >
                                    Tutup
                                </button>

                                <button
                                    type="button"
                                    className="receipts-primary-button"
                                    onClick={() => void handleDownload(selectedReceipt)}
                                    disabled={isDownloading}
                                >
                                    <Download size={16} />
                                    {isDownloading ? 'Mengunduh...' : 'Unduh PDF Resmi'}
                                </button>
                            </div>
                        </div>
                    </div>
                )}
            </div>
        </OwnerLayout>
    )
}

export default ReceiptsPage
