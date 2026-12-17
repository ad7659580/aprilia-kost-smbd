import PageBreadcrumb from '../../components/common/page-breadcrumb'
import { calculateBookingDp, decodeRentPeriod, encodeRentPeriod, toRentPeriodUnit, type RentPeriodUnit } from '../../constants/rent-period'
import RentPeriodOptions from '../../components/common/rent-period-options'
import { useEffect, useMemo, useState } from 'react'
import OwnerLayout from '../../layouts/owner-layout'
import { getBranchesApi } from '../../services/branches'
import { getRoomsApi } from '../../services/rooms'
import {
    getBookingsApi,
    createBookingApi,
    cancelBookingApi,
    convertBookingApi,
    resolveLapsedBookingApi,
    getBookingWhatsAppApi,
} from '../../services/bookings'
type Branch = {
    branch_id: string
    branch_code: string
    name: string
    address: string
    boarding_type: 'PUTRA' | 'PUTRI' | 'CAMPUR'
}

type Room = {
    room_id: string
    branch_id: string
    room_no: string
    room_type: string
    area: number
    rent_price: number
    occupancy_status: 'KOSONG' | 'TERISI' | 'PERAWATAN'
    branch_code: string
}

type Booking = {
    id: string
    booking_id: string
    room_id: string
    branch_id: string
    candidate_name: string
    gender: 'LAKI-LAKI' | 'PEREMPUAN'
    whatsapp: string
    room_no: string
    branch_code: string
    planned_checkin: string
    period_months: number
    period_unit: RentPeriodUnit
    dp_amount: number
    dp_date: string
    receipt_number: string
    cancellation_deadline: string
    status: string
    dp_status: string
    cancellation_note: string
}

type PinDisplay = {
    name: string
    pin: string
}

const toDateOnly = (value: string | null | undefined) =>
    value ? value.slice(0, 10) : ''
const ACTIVE_BRANCH_KEY = 'aprilia_kost_active_branch'
const ALL_BRANCHES = 'ALL'

type BookingForm = {
    candidate_name: string
    gender: 'LAKI-LAKI' | 'PEREMPUAN'
    whatsapp: string
    branch_code: string
    room_no: string
    planned_checkin: string
    period_months: number
    period_unit: RentPeriodUnit
    dp_date: string
}

const today = () => {
    const date = new Date()
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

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

const getDeadline = (date: string) => {
    const result = new Date(`${date}T00:00:00`)
    result.setDate(result.getDate() - 7)
    return `${result.getFullYear()}-${String(result.getMonth() + 1).padStart(2, '0')}-${String(result.getDate()).padStart(2, '0')}`
}

function BookingsPage() {
    const [branches, setBranches] = useState<Branch[]>([])
    const [rooms, setRooms] = useState<Room[]>([])
    const [bookings, setBookings] = useState<Booking[]>([])

    const [isLoadingData, setIsLoadingData] = useState(true)
    const [loadError, setLoadError] = useState<string | null>(null)
    const [activeBranchCode, setActiveBranchCode] = useState(
        () => localStorage.getItem(ACTIVE_BRANCH_KEY) || ALL_BRANCHES
    )

    const [showForm, setShowForm] = useState(false)
    const [search, setSearch] = useState('')
    const [activeTab, setActiveTab] = useState<'AKTIF' | 'RIWAYAT'>('AKTIF')
    const [message, setMessage] = useState('')
    const [selectedPin, setSelectedPin] = useState<PinDisplay | null>(null)
    const [showPin, setShowPin] = useState(false)
    const [form, setForm] = useState<BookingForm>({
        candidate_name: '',
        gender: 'LAKI-LAKI',
        whatsapp: '',
        branch_code: '',
        room_no: '',
        planned_checkin: '',
        period_months: 3,
        period_unit: 'BULAN',
        dp_date: today(),
    })

    const loadMasterData = async () => {
        setIsLoadingData(true)
        setLoadError(null)

        try {
            const [branchData, roomData, bookingData] = await Promise.all([
                getBranchesApi(),
                getRoomsApi(),
                getBookingsApi(),
            ])

            const mappedBranches: Branch[] = branchData.map((branch) => ({
                branch_id: branch.BranchId,
                branch_code: branch.BranchCode,
                name: branch.Name,
                address: branch.Address,
                boarding_type: branch.BoardingType,
            }))

            const branchCodeById = new Map(
                mappedBranches.map((branch) => [
                    branch.branch_id,
                    branch.branch_code,
                ]),
            )

            const mappedRooms: Room[] = roomData.map((room) => ({
                room_id: room.RoomId,
                branch_id: room.BranchId,
                room_no: room.RoomNo,
                room_type: room.RoomType,
                area: Number(room.Area),
                rent_price: Number(room.RentPrice),
                occupancy_status: room.OccupancyStatus,
                branch_code: branchCodeById.get(room.BranchId) ?? '',
            }))

            const mappedBookings: Booking[] = bookingData.map((booking) => ({
                id: booking.BookingId,
                booking_id: booking.BookingId,
                room_id: booking.RoomId,
                branch_id: booking.BranchId,
                candidate_name: booking.CandidateName,
                gender: booking.Gender === 'PUTRI'
                    ? 'PEREMPUAN'
                    : 'LAKI-LAKI',
                whatsapp: booking.Contact,
                room_no: booking.RoomNo,
                branch_code: branchCodeById.get(booking.BranchId) ?? '',
                planned_checkin: toDateOnly(booking.PlannedCheckin),
                period_months: Number(booking.Period),
                period_unit: toRentPeriodUnit(booking.PeriodUnit),
                dp_amount: Number(booking.DPAmount),
                dp_date: toDateOnly(booking.DPDate),
                receipt_number: booking.DpReceiptNo ?? '-',
                cancellation_deadline: toDateOnly(booking.Deadline),
                status: booking.Status,
                dp_status: booking.DPStatus,
                cancellation_note: '',
            }))

            setBranches(mappedBranches)
            setRooms(mappedRooms)
            setBookings(mappedBookings)
        } catch (error) {
            setLoadError(
                error instanceof Error
                    ? error.message
                    : 'Gagal mengambil data Booking dari server.',
            )
            throw error
        } finally {
            setIsLoadingData(false)
        }
    }

    // Sinkronisasi Cabang Aktif dari sidebar
    useEffect(() => {
        const handleBranchChange = (event: Event) => {
            const customEvent = event as CustomEvent<{ branchCode?: string }>

            const nextBranch =
                customEvent.detail?.branchCode ||
                localStorage.getItem(ACTIVE_BRANCH_KEY) ||
                ALL_BRANCHES

            setActiveBranchCode(nextBranch)

            setForm(previous => ({
                ...previous,
                branch_code: nextBranch === ALL_BRANCHES ? '' : nextBranch,
                room_no: '',
            }))
        }

        const handleStorageChange = (event: StorageEvent) => {
            if (event.key !== ACTIVE_BRANCH_KEY) return

            const nextBranch = event.newValue || ALL_BRANCHES

            setActiveBranchCode(nextBranch)

            setForm(previous => ({
                ...previous,
                branch_code: nextBranch === ALL_BRANCHES ? '' : nextBranch,
                room_no: '',
            }))
        }

        window.addEventListener(
            'aprilia-kost-branch-change',
            handleBranchChange
        )

        window.addEventListener('storage', handleStorageChange)

        return () => {
            window.removeEventListener(
                'aprilia-kost-branch-change',
                handleBranchChange
            )

            window.removeEventListener('storage', handleStorageChange)
        }
    }, [])

    useEffect(() => {
        void loadMasterData().catch((error) => {
            console.error('[BOOKINGS API]', error)
        })
    }, [])
    // Cabang yang boleh dipilih pada form
    const visibleBranches = activeBranchCode === ALL_BRANCHES
        ? branches
        : branches.filter(
            branch => branch.branch_code === activeBranchCode
        )

    const selectedBranch = branches.find(
        branch => branch.branch_code === form.branch_code
    )

    // Kamar tersedia mengikuti cabang aktif
    const availableRooms = useMemo(() => {
        return rooms.filter(room => {
            const branchMatch =
                room.branch_code === form.branch_code &&
                (
                    activeBranchCode === ALL_BRANCHES ||
                    room.branch_code === activeBranchCode
                )

            const empty = room.occupancy_status === 'KOSONG'

            const notBooked = !bookings.some(
                booking =>
                    booking.branch_code === room.branch_code &&
                    booking.room_no === room.room_no &&
                    booking.status === 'AKTIF'
            )

            const genderMatch =
                !selectedBranch ||
                selectedBranch.boarding_type === 'CAMPUR' ||
                (
                    selectedBranch.boarding_type === 'PUTRA' &&
                    form.gender === 'LAKI-LAKI'
                ) ||
                (
                    selectedBranch.boarding_type === 'PUTRI' &&
                    form.gender === 'PEREMPUAN'
                )

            return branchMatch && empty && notBooked && genderMatch
        })
    }, [
        rooms,
        bookings,
        form.branch_code,
        form.gender,
        selectedBranch,
        activeBranchCode,
    ])

    const selectedRoom = rooms.find(
        room =>
            room.room_no === form.room_no &&
            room.branch_code === form.branch_code
    )

    const dpAmount = selectedRoom
        ? calculateBookingDp(selectedRoom.rent_price, form.period_months, form.period_unit)
        : 0

    // Filter tabel booking berdasarkan cabang, pencarian, dan tab
    const filteredBookings = bookings.filter(booking => {
        const keyword = search.toLowerCase()

        const matchSearch =
            booking.candidate_name.toLowerCase().includes(keyword) ||
            booking.room_no.toLowerCase().includes(keyword) ||
            booking.receipt_number.toLowerCase().includes(keyword)

        const matchTab =
            activeTab === 'AKTIF'
                ? booking.status === 'AKTIF'
                : booking.status !== 'AKTIF'

        const matchBranch =
            activeBranchCode === ALL_BRANCHES ||
            booking.branch_code === activeBranchCode

        return matchSearch && matchTab && matchBranch
    })

    const updateForm = <K extends keyof BookingForm>(
        field: K,
        value: BookingForm[K]
    ) => {
        setForm(previous => ({
            ...previous,
            [field]: value,
            ...(field === 'branch_code' ? { room_no: '' } : {}),
            ...(field === 'gender' ? { room_no: '' } : {}),
        }))
    }

    const resetForm = () => {
        setForm({
            candidate_name: '',
            gender: 'LAKI-LAKI',
            whatsapp: '',
            branch_code: activeBranchCode === ALL_BRANCHES
                ? ''
                : activeBranchCode,
            room_no: '',
            planned_checkin: '',
            period_months: 3,
            period_unit: 'BULAN',
            dp_date: today(),
        })

        setShowForm(false)
    }

    // Menyimpan booking melalui backend.
    const handleSave = async (event: React.FormEvent<HTMLFormElement>) => {
        event.preventDefault()

        const name = form.candidate_name.trim()
        const whatsapp = form.whatsapp.replace(/\D/g, '')

        if (
            !name ||
            !form.branch_code ||
            !form.room_no ||
            !form.planned_checkin
        ) {
            alert('Lengkapi semua data booking terlebih dahulu.')
            return
        }

        if (
            activeBranchCode !== ALL_BRANCHES &&
            form.branch_code !== activeBranchCode
        ) {
            alert('Cabang booking harus sesuai dengan Cabang Aktif di sidebar.')
            return
        }

        if (whatsapp.length < 9 || whatsapp.length > 15) {
            alert('Nomor WhatsApp tidak valid.')
            return
        }

        if (!form.dp_date || !form.planned_checkin) {
            alert('Tanggal DP dan rencana check-in wajib diisi.')
            return
        }

        if (form.dp_date > today()) {
            alert('Tanggal DP tidak boleh melebihi hari ini.')
            return
        }

        // Tahun rencana check-in booking: tahun berjalan atau satu tahun setelahnya.
        const currentYear = new Date().getFullYear()
        const plannedYear = Number(form.planned_checkin.slice(0, 4))
        if (plannedYear !== currentYear && plannedYear !== currentYear + 1) {
            alert(`Tahun rencana check-in harus ${currentYear} atau ${currentYear + 1}.`)
            return
        }

        if (form.planned_checkin < form.dp_date) {
            alert('Rencana check-in tidak boleh sebelum tanggal DP.')
            return
        }

        const room = rooms.find(
            item =>
                item.room_no === form.room_no &&
                item.branch_code === form.branch_code,
        )

        if (!room || room.occupancy_status !== 'KOSONG') {
            alert('Kamar sudah tidak tersedia.')
            return
        }

        if (!room.room_id) {
            alert('ID kamar tidak ditemukan. Muat ulang halaman terlebih dahulu.')
            return
        }

        const alreadyBooked = bookings.some(
            booking =>
                booking.room_no === form.room_no &&
                booking.branch_code === form.branch_code &&
                booking.status === 'AKTIF',
        )

        if (alreadyBooked) {
            alert('Kamar sudah memiliki booking aktif.')
            return
        }

        const branch = branches.find(
            item => item.branch_code === form.branch_code,
        )

        if (!branch) {
            alert('Cabang tidak ditemukan.')
            return
        }

        const genderAllowed =
            branch.boarding_type === 'CAMPUR' ||
            (branch.boarding_type === 'PUTRA' && form.gender === 'LAKI-LAKI') ||
            (branch.boarding_type === 'PUTRI' && form.gender === 'PEREMPUAN')

        if (!genderAllowed) {
            alert('Gender calon penghuni tidak sesuai dengan jenis kost.')
            return
        }

        if (room.rent_price <= 0) {
            alert('Harga sewa kamar belum valid.')
            return
        }

        const normalizedWhatsapp = whatsapp.startsWith('0')
            ? `62${whatsapp.slice(1)}`
            : whatsapp

        try {
            const result = await createBookingApi({
                candidateName: name,
                contact: normalizedWhatsapp,
                gender: form.gender === 'PEREMPUAN' ? 'PUTRI' : 'PUTRA',
                roomId: room.room_id,
                period: form.period_months,
                periodUnit: form.period_unit,
                plannedCheckin: form.planned_checkin,
                dpAmount: calculateBookingDp(room.rent_price, form.period_months, form.period_unit),
                dpDate: form.dp_date,
            })

            setMessage(
                `Booking berhasil disimpan. Nomor kuitansi: ${result.receiptNo}`,
            )

            resetForm()

            try {
                await loadMasterData()
            } catch (refreshError) {
                console.error('Booking berhasil, tetapi daftar belum diperbarui:', refreshError)
            }
        } catch (error) {
            alert(
                error instanceof Error
                    ? error.message
                    : 'Gagal menyimpan booking.',
            )
        }
    }

    // Membatalkan booking melalui backend.
    const handleCancel = async (booking: Booking) => {
        const note = window.prompt('Catatan pembatalan (opsional):')

        if (note === null) return

        if (today() > booking.cancellation_deadline) {
            alert(
                'Booking sudah melewati batas pembatalan biasa. Gunakan penyelesaian booking kedaluwarsa.',
            )
            return
        }

        if (!window.confirm(
            `Batalkan booking ${booking.candidate_name}? DP akan berstatus HANGUS.`,
        )) {
            return
        }

        try {
            await cancelBookingApi(booking.booking_id, {
                decisionAt: today(),
                note: note.trim(),
            })

            setMessage(`Booking ${booking.candidate_name} berhasil dibatalkan.`)

            try {
                await loadMasterData()
            } catch (refreshError) {
                console.error('Pembatalan berhasil, tetapi daftar belum diperbarui:', refreshError)
            }
        } catch (error) {
            alert(
                error instanceof Error
                    ? error.message
                    : 'Gagal membatalkan booking.',
            )
        }
    }

    // Membuka WhatsApp menggunakan tautan dari backend.
    const handleWhatsApp = async (booking: Booking) => {
        // Membuka tab kosong secara langsung agar tidak diblokir browser.
        const popup = window.open('about:blank', '_blank')

        try {
            const result = await getBookingWhatsAppApi(booking.booking_id)

            if (popup) {
                popup.location.href = result.whatsappUrl
            } else {
                window.location.href = result.whatsappUrl
            }
        } catch (error) {
            popup?.close()

            alert(
                error instanceof Error
                    ? error.message
                    : 'Gagal mengambil tautan WhatsApp.',
            )
        }
    }

    // Mengonversi booking menjadi check-in melalui backend.
    const handleConvert = async (booking: Booking) => {
        if (booking.status !== 'AKTIF') {
            alert('Hanya booking aktif yang dapat dikonversi.')
            return
        }

        if (
            activeBranchCode !== ALL_BRANCHES &&
            booking.branch_code !== activeBranchCode
        ) {
            alert('Booking tidak sesuai dengan Cabang Aktif.')
            return
        }

        const room = rooms.find(
            item =>
                item.room_no === booking.room_no &&
                item.branch_code === booking.branch_code,
        )

        if (!room || room.occupancy_status !== 'KOSONG') {
            alert('Kamar sudah tidak tersedia. Konversi check-in dibatalkan.')
            return
        }

        const branch = branches.find(
            item => item.branch_code === booking.branch_code,
        )

        if (!branch) {
            alert('Cabang booking tidak ditemukan.')
            return
        }

        const genderAllowed =
            branch.boarding_type === 'CAMPUR' ||
            (branch.boarding_type === 'PUTRA' && booking.gender === 'LAKI-LAKI') ||
            (branch.boarding_type === 'PUTRI' && booking.gender === 'PEREMPUAN')

        if (!genderAllowed) {
            alert('Gender calon penghuni tidak sesuai dengan jenis kost.')
            return
        }

        if (!window.confirm(
            `Konversi booking ${booking.candidate_name} menjadi penghuni aktif?`,
        )) {
            return
        }

        try {
            const result = await convertBookingApi(
                booking.booking_id,
                booking.planned_checkin,
            )

            // PIN dan data penghuni berasal dari backend.
            setSelectedPin({
                name: booking.candidate_name,
                pin: result.pin,
            })

            setShowPin(true)
            setMessage(
                `Booking ${booking.candidate_name} berhasil dikonversi menjadi penghuni.`,
            )

            try {
                await loadMasterData()
            } catch (refreshError) {
                console.error('Konversi berhasil, tetapi daftar belum diperbarui:', refreshError)
            }
        } catch (error) {
            alert(
                error instanceof Error
                    ? error.message
                    : 'Gagal mengonversi booking menjadi check-in.',
            )
        }
    }

    // Menyelesaikan booking kedaluwarsa melalui backend.
    const handleResolveExpired = async (booking: Booking) => {
        if (booking.status !== 'AKTIF') return

        if (
            activeBranchCode !== ALL_BRANCHES &&
            booking.branch_code !== activeBranchCode
        ) {
            alert('Booking tidak sesuai dengan Cabang Aktif.')
            return
        }

        if (today() <= booking.planned_checkin) {
            alert('Booking belum melewati tanggal rencana check-in.')
            return
        }

        const note = window.prompt(
            `Booking ${booking.candidate_name} sudah melewati tanggal check-in. Masukkan catatan penyelesaian (wajib):`,
        )

        if (note === null) return

        if (!note.trim()) {
            alert('Catatan penyelesaian wajib diisi.')
            return
        }

        if (!window.confirm(
            `Selesaikan booking ${booking.candidate_name} sebagai kedaluwarsa? DP akan berstatus HANGUS.`,
        )) {
            return
        }

        try {
            await resolveLapsedBookingApi(
                booking.booking_id,
                note.trim(),
                today(),
            )

            setMessage(
                `Booking ${booking.candidate_name} berhasil diselesaikan sebagai kedaluwarsa.`,
            )

            try {
                await loadMasterData()
            } catch (refreshError) {
                console.error('Penyelesaian berhasil, tetapi daftar belum diperbarui:', refreshError)
            }
        } catch (error) {
            alert(
                error instanceof Error
                    ? error.message
                    : 'Gagal menyelesaikan booking kedaluwarsa.',
            )
        }
    }

    const copyPin = async () => {
        if (!selectedPin) return

        try {
            await navigator.clipboard.writeText(selectedPin.pin)
            alert('PIN berhasil disalin.')
        } catch {
            alert(`PIN penghuni: ${selectedPin.pin}`)
        }
    }

    return (
        <OwnerLayout>
            <div className="bookings-page">
                <div className="bookings-page-header">
                    <PageBreadcrumb items={['Operasional', 'Booking & DP']} />

                    <div className="dashboard-heading">
                        <div>
                            <h1>Booking &amp; DP</h1>
                            <p>
                                Kelola pemesanan kamar dan pembayaran uang muka calon penghuni.
                            </p>
                        </div>

                        <button
                            className="bookings-primary-button"
                            onClick={() => {
                                setMessage('')

                                setForm(previous => ({
                                    ...previous,
                                    branch_code: activeBranchCode === ALL_BRANCHES
                                        ? ''
                                        : activeBranchCode,
                                    room_no: '',
                                }))

                                setShowForm(true)
                            }}
                        >
                            + Tambah Booking
                        </button>
                    </div>
                </div>

                {isLoadingData && (
                    <p role="status">
                        Memuat data Booking dari server...
                    </p>
                )}

                {loadError && (
                    <div role="alert">
                        <p>Gagal memuat data Booking: {loadError}</p>
                        <button
                            type="button"
                            onClick={() => {
                                void loadMasterData().catch((error) => {
                                    console.error('[BOOKINGS API]', error)
                                })
                            }}
                        >
                            Coba Lagi
                        </button>
                    </div>
                )}

                {message && (
                    <div className="bookings-success-message">
                        {message}
                        <button onClick={() => setMessage('')}>×</button>
                    </div>
                )}

                {showForm && (
                    <form className="bookings-form" onSubmit={handleSave}>
                        <div className="bookings-form-heading">
                            <h2>Form Booking Kamar</h2>
                            <button type="button" onClick={resetForm}>×</button>
                        </div>

                        <div className="bookings-form-grid">
                            <div className="bookings-field">
                                <label>Nama Calon Penghuni *</label>
                                <input
                                    value={form.candidate_name}
                                    onChange={e =>
                                        updateForm('candidate_name', e.target.value)
                                    }
                                    placeholder="Masukkan nama lengkap"
                                    required
                                />
                            </div>

                            <div className="bookings-field">
                                <label>Nomor WhatsApp *</label>
                                <input
                                    value={form.whatsapp}
                                    onChange={e =>
                                        updateForm('whatsapp', e.target.value)
                                    }
                                    placeholder="Contoh: 081234567890"
                                    inputMode="numeric"
                                    required
                                />
                            </div>

                            <div className="bookings-field">
                                <label>Gender *</label>
                                <select
                                    value={form.gender}
                                    onChange={e =>
                                        updateForm(
                                            'gender',
                                            e.target.value as BookingForm['gender']
                                        )
                                    }
                                >
                                    <option value="LAKI-LAKI">Laki-laki</option>
                                    <option value="PEREMPUAN">Perempuan</option>
                                </select>
                            </div>

                            <div className="bookings-field">
                                <label>Cabang *</label>
                                <select
                                    value={form.branch_code}
                                    onChange={e =>
                                        updateForm('branch_code', e.target.value)
                                    }
                                    required
                                >
                                    <option value="">Pilih cabang</option>

                                    {visibleBranches.map(branch => (
                                        <option
                                            key={branch.branch_code}
                                            value={branch.branch_code}
                                        >
                                            {branch.name}
                                        </option>
                                    ))}
                                </select>

                                {activeBranchCode !== ALL_BRANCHES && (
                                    <small>
                                        Cabang mengikuti pilihan Cabang Aktif di sidebar.
                                    </small>
                                )}
                            </div>

                            <div className="bookings-field">
                                <label>Nomor Kamar *</label>
                                <select
                                    value={form.room_no}
                                    onChange={e =>
                                        updateForm('room_no', e.target.value)
                                    }
                                    disabled={!form.branch_code}
                                    required
                                >
                                    <option value="">Pilih kamar</option>

                                    {availableRooms.map(room => (
                                        <option
                                            key={room.room_no}
                                            value={room.room_no}
                                        >
                                            {room.room_no} — {room.room_type}
                                        </option>
                                    ))}
                                </select>

                                {form.branch_code && availableRooms.length === 0 && (
                                    <small>
                                        Tidak ada kamar kosong yang sesuai.
                                    </small>
                                )}
                            </div>

                            <div className="bookings-field">
                                <label>Periode Sewa *</label>
                                <select
                                    value={encodeRentPeriod(form.period_months, form.period_unit)}
                                    onChange={e => {
                                        const { period, unit } = decodeRentPeriod(e.target.value)
                                        setForm(previous => ({ ...previous, period_months: period, period_unit: unit }))
                                    }}
                                >
                                    <RentPeriodOptions />
                                </select>
                            </div>

                            <div className="bookings-field">
                                <label>Rencana Check-in *</label>
                                <input
                                    type="date"
                                    min={
                                        form.dp_date && form.dp_date > `${new Date().getFullYear()}-01-01`
                                            ? form.dp_date
                                            : `${new Date().getFullYear()}-01-01`
                                    }
                                    max={`${new Date().getFullYear() + 1}-12-31`}
                                    value={form.planned_checkin}
                                    onChange={e =>
                                        updateForm('planned_checkin', e.target.value)
                                    }
                                    required
                                />
                            </div>

                            <div className="bookings-field">
                                <label>Tanggal Pembayaran DP *</label>
                                <input
                                    type="date"
                                    max={today()}
                                    value={form.dp_date}
                                    onChange={e =>
                                        updateForm('dp_date', e.target.value)
                                    }
                                    required
                                />
                            </div>

                            <div className="bookings-field">
                                <label>Nominal DP (otomatis)</label>
                                <input
                                    value={formatRupiah(dpAmount)}
                                    readOnly
                                />
                                <small>
                                    Nominal DP = nilai terkecil antara harga sewa 1 bulan dan total sewa durasi terpilih.
                                </small>
                            </div>

                            <div className="bookings-field">
                                <label>Batas Pembatalan</label>
                                <input
                                    value={
                                        form.planned_checkin
                                            ? formatDate(getDeadline(form.planned_checkin))
                                            : 'Pilih tanggal check-in'
                                    }
                                    readOnly
                                />
                                <small>
                                    Default 7 hari sebelum rencana check-in.
                                </small>
                            </div>
                        </div>

                        <div className="bookings-form-actions">
                            <button
                                type="button"
                                className="bookings-secondary-button"
                                onClick={resetForm}
                            >
                                Batal
                            </button>

                            <button
                                type="submit"
                                className="bookings-primary-button"
                            >
                                Simpan Booking
                            </button>
                        </div>
                    </form>
                )}

                <div className="bookings-tabs">
                    <button
                        className={activeTab === 'AKTIF' ? 'active' : ''}
                        onClick={() => setActiveTab('AKTIF')}
                    >
                        Booking Aktif ({
                            bookings.filter(item =>
                                item.status === 'AKTIF' &&
                                (
                                    activeBranchCode === ALL_BRANCHES ||
                                    item.branch_code === activeBranchCode
                                )
                            ).length
                        })
                    </button>

                    <button
                        className={activeTab === 'RIWAYAT' ? 'active' : ''}
                        onClick={() => setActiveTab('RIWAYAT')}
                    >
                        Riwayat Booking ({
                            bookings.filter(item =>
                                item.status !== 'AKTIF' &&
                                (
                                    activeBranchCode === ALL_BRANCHES ||
                                    item.branch_code === activeBranchCode
                                )
                            ).length
                        })
                    </button>
                </div>

                <div className="bookings-search">
                    <input
                        value={search}
                        onChange={e => setSearch(e.target.value)}
                        placeholder="Cari nama, nomor kamar, atau nomor kuitansi..."
                    />
                </div>

                <div className="bookings-table-wrapper">
                    <table className="bookings-table">
                        <thead>
                            <tr>
                                <th>No.</th>
                                <th>Calon Penghuni</th>
                                <th>Cabang / Kamar</th>
                                <th>Rencana Check-in</th>
                                <th>Nominal DP</th>
                                <th>Nomor Kuitansi</th>
                                <th>Status</th>
                                <th>Aksi</th>
                            </tr>
                        </thead>

                        <tbody>
                            {filteredBookings.length === 0 ? (
                                <tr>
                                    <td colSpan={8} className="bookings-empty">
                                        Belum ada data booking.
                                    </td>
                                </tr>
                            ) : (
                                filteredBookings.map((booking, index) => {
                                    const branch = branches.find(
                                        item =>
                                            item.branch_code === booking.branch_code
                                    )

                                    return (
                                        <tr key={booking.id}>
                                            <td>{index + 1}</td>

                                            <td>
                                                <strong>
                                                    {booking.candidate_name}
                                                </strong>
                                                <small>{booking.whatsapp}</small>
                                            </td>

                                            <td>
                                                {branch?.name ?? booking.branch_code}
                                                <small>
                                                    Kamar {booking.room_no}
                                                </small>
                                            </td>

                                            <td>
                                                {formatDate(booking.planned_checkin)}
                                            </td>

                                            <td>
                                                {formatRupiah(booking.dp_amount)}
                                            </td>

                                            <td>{booking.receipt_number}</td>

                                            <td>
                                                <span
                                                    className={`bookings-status ${booking.status.toLowerCase()}`}
                                                >
                                                    {booking.status}
                                                </span>
                                                <small>
                                                    DP: {booking.dp_status}
                                                </small>
                                            </td>

                                            <td>
                                                <div className="bookings-actions">
                                                    <button
                                                        className="bookings-secondary-button"
                                                        onClick={() =>
                                                            handleWhatsApp(booking)
                                                        }
                                                    >
                                                        WhatsApp
                                                    </button>

                                                    {booking.status === 'AKTIF' && (
                                                        <>
                                                            <button
                                                                className="bookings-primary-button"
                                                                onClick={() =>
                                                                    handleConvert(booking)
                                                                }
                                                            >
                                                                Konversi Check-in
                                                            </button>

                                                            <button
                                                                className="bookings-danger-button"
                                                                onClick={() =>
                                                                    handleCancel(booking)
                                                                }
                                                            >
                                                                Batalkan
                                                            </button>

                                                            {today() > booking.planned_checkin && (
                                                                <button
                                                                    className="bookings-danger-button"
                                                                    onClick={() =>
                                                                        handleResolveExpired(booking)
                                                                    }
                                                                >
                                                                    Selesaikan Kedaluwarsa
                                                                </button>
                                                            )}
                                                        </>
                                                    )}
                                                </div>
                                            </td>
                                        </tr>
                                    )
                                })
                            )}
                        </tbody>
                    </table>
                </div>

                {showPin && selectedPin && (
                    <div className="residents-modal-overlay">
                        <div className="residents-modal residents-pin-modal">
                            <h2>PIN Penghuni</h2>
                            <p>PIN untuk {selectedPin.name}</p>

                            <div className="residents-pin-value">
                                {selectedPin.pin}
                            </div>

                            <p>Simpan PIN ini untuk akses penghuni.</p>

                            <div className="residents-modal-actions">
                                <button
                                    className="residents-secondary-button"
                                    onClick={() => setShowPin(false)}
                                >
                                    Tutup
                                </button>

                                <button
                                    className="residents-primary-button"
                                    onClick={copyPin}
                                >
                                    Salin PIN
                                </button>
                            </div>
                        </div>
                    </div>
                )}
            </div>
        </OwnerLayout>
    )
}

export default BookingsPage
