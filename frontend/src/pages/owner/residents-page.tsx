import PageBreadcrumb from '../../components/common/page-breadcrumb'
import { decodeRentPeriod, encodeRentPeriod, formatRentPeriod, toRentPeriodUnit, type RentPeriodUnit } from '../../constants/rent-period'
import RentPeriodOptions from '../../components/common/rent-period-options'
import { useEffect, useMemo, useState } from 'react'
import OwnerLayout from '../../layouts/owner-layout'
import { getBranchesApi } from '../../services/branches'
import { getRoomsApi } from '../../services/rooms'
import {
    getResidentsApi,
    checkinResidentApi,
    checkoutResidentApi,
    revealResidentPinApi,
    updateResidentPinApi,
} from '../../services/residents'
type Branch = {
    branch_id: string
    branch_code: string
    name: string
    address: string
    boarding_type: 'PUTRA' | 'PUTRI' | 'CAMPUR'
}

type Room = {
    room_id?: string
    branch_id?: string
    room_no: string
    room_type: string
    area: number
    rent_price: number
    occupancy_status: 'KOSONG' | 'TERISI' | 'PERAWATAN'
    branch_code: string
}

type Resident = {
    id: number | string
    resident_id?: string
    room_id?: string
    name: string
    gender: 'LAKI-LAKI' | 'PEREMPUAN'
    whatsapp: string
    room_no: string
    branch_code: string
    start_date: string
    period_months: number
    period_unit: RentPeriodUnit
    pin: string
    checkout_date: string | null
}

const toDateOnly = (value: string | null | undefined) =>
    value ? value.slice(0, 10) : ''

const getJakartaToday = () =>
    new Date(Date.now() + 7 * 60 * 60 * 1000)
        .toISOString()
        .slice(0, 10)

const ACTIVE_BRANCH_KEY = 'aprilia_kost_active_branch'
const ALL_BRANCHES = 'ALL'

function ResidentsPage() {
    const [branches, setBranches] = useState<Branch[]>([])
    const [rooms, setRooms] = useState<Room[]>([])
    const [residents, setResidents] = useState<Resident[]>([])

    const [isLoadingData, setIsLoadingData] = useState(true)
    const [loadError, setLoadError] = useState<string | null>(null)
    const [activeBranchCode, setActiveBranchCode] = useState(
        () => localStorage.getItem(ACTIVE_BRANCH_KEY) || ALL_BRANCHES
    )

    const [activeTab, setActiveTab] = useState<'active' | 'history'>('active')
    const [searchTerm, setSearchTerm] = useState('')
    const [showCheckinForm, setShowCheckinForm] = useState(false)
    const [isSubmittingCheckin, setIsSubmittingCheckin] = useState(false)

    // State untuk tampilan dan pemulihan PIN
    const [selectedPin, setSelectedPin] = useState<Resident | null>(null)
    const [showPin, setShowPin] = useState(false)
    const [pinRecoveryRequired, setPinRecoveryRequired] = useState<Set<string>>(new Set())
    const [recoveringResidentId, setRecoveringResidentId] = useState<string | null>(null)
    const [pinWasRecovered, setPinWasRecovered] = useState(false)

    // State untuk check-out
    const [checkoutResident, setCheckoutResident] = useState<Resident | null>(null)
    const [checkoutDate, setCheckoutDate] = useState('')
    const [form, setForm] = useState({
        name: '',
        gender: 'LAKI-LAKI' as 'LAKI-LAKI' | 'PEREMPUAN',
        whatsapp: '',
        branch_code: '',
        room_no: '',
        start_date: '',
        period_months: 3,
        period_unit: 'BULAN' as RentPeriodUnit,
    })

    const loadMasterData = async () => {
        setIsLoadingData(true)
        setLoadError(null)

        try {
            const [branchData, roomData, residentData] = await Promise.all([
                getBranchesApi(),
                getRoomsApi(),
                getResidentsApi(),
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

            const mappedResidents: Resident[] = residentData.map(
                (resident, index) => ({
                    id: `${resident.ResidentId}-${resident.CheckInId ?? index}`,
                    resident_id: resident.ResidentId,
                    room_id: resident.RoomId ?? '',
                    name: resident.FullName,
                    gender: resident.Gender === 'PUTRI'
                        ? 'PEREMPUAN'
                        : 'LAKI-LAKI',
                    whatsapp: resident.WhatsApp,
                    room_no: resident.RoomNo ?? '',
                    branch_code: resident.BranchId
                        ? branchCodeById.get(resident.BranchId) ?? ''
                        : '',
                    start_date: toDateOnly(resident.StartDate),
                    period_months: Number(resident.Period),
                    period_unit: toRentPeriodUnit(resident.PeriodUnit),
                    pin: '',
                    checkout_date: resident.CheckOutDate
                        ? toDateOnly(resident.CheckOutDate)
                        : null,
                }),
            )

            setBranches(mappedBranches)
            setRooms(mappedRooms)
            setResidents(mappedResidents)
        } catch (error) {
            setLoadError(
                error instanceof Error
                    ? error.message
                    : 'Gagal mengambil data penghuni dari server.',
            )
            throw error
        } finally {
            setIsLoadingData(false)
        }
    }

    useEffect(() => {
        void loadMasterData().catch((error) => {
            console.error('[RESIDENTS API]', error)
        })
    }, [])

    useEffect(() => {
        const handleBranchChange = (event: Event) => {
            const customEvent = event as CustomEvent<{ branchCode: string }>
            setActiveBranchCode(customEvent.detail.branchCode)
        }

        const handleStorageChange = () => {
            setActiveBranchCode(
                localStorage.getItem(ACTIVE_BRANCH_KEY) || ALL_BRANCHES
            )
        }

        window.addEventListener('aprilia-kost-branch-change', handleBranchChange)
        window.addEventListener('storage', handleStorageChange)

        return () => {
            window.removeEventListener('aprilia-kost-branch-change', handleBranchChange)
            window.removeEventListener('storage', handleStorageChange)
        }
    }, [])

    const visibleBranches = useMemo(() => {
        if (activeBranchCode === ALL_BRANCHES) return branches

        return branches.filter(
            (branch) => branch.branch_code === activeBranchCode
        )
    }, [branches, activeBranchCode])

    const selectedBranch = branches.find(
        (branch) => branch.branch_code === form.branch_code
    )

    // Kamar yang masih memiliki penghuni aktif (belum check-out) dianggap terisi
    // walaupun status kamar di data belum sinkron.
    const occupiedRoomIds = useMemo(() => {
        return new Set(
            residents
                .filter((resident) => resident.checkout_date === null && resident.room_id)
                .map((resident) => resident.room_id),
        )
    }, [residents])

    const availableRooms = useMemo(() => {
        return rooms.filter((room) => {
            if (room.occupancy_status !== 'KOSONG') return false
            if (room.room_id && occupiedRoomIds.has(room.room_id)) return false
            if (room.branch_code !== form.branch_code) return false

            if (selectedBranch?.boarding_type === 'PUTRA') {
                return form.gender === 'LAKI-LAKI'
            }

            if (selectedBranch?.boarding_type === 'PUTRI') {
                return form.gender === 'PEREMPUAN'
            }

            return true
        })
    }, [rooms, form.branch_code, form.gender, selectedBranch, occupiedRoomIds])

    const filteredResidents = residents.filter((resident) => {
        const matchesBranch =
            activeBranchCode === ALL_BRANCHES ||
            resident.branch_code === activeBranchCode

        const matchesSearch =
            resident.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
            resident.room_no.toLowerCase().includes(searchTerm.toLowerCase()) ||
            resident.whatsapp.includes(searchTerm)

        const matchesTab =
            activeTab === 'active'
                ? resident.checkout_date === null
                : resident.checkout_date !== null

        return matchesBranch && matchesSearch && matchesTab
    })

    const resetForm = () => {
        setForm({
            name: '',
            gender: 'LAKI-LAKI',
            whatsapp: '',
            branch_code: '',
            room_no: '',
            start_date: '',
            period_months: 3,
            period_unit: 'BULAN',
        })
        setShowCheckinForm(false)
    }

    // Selalu ambil data kamar terbaru saat form check-in dibuka agar daftar
    // kamar kosong sesuai kondisi database saat ini.
    const openCheckinForm = () => {
        setShowCheckinForm(true)
        void loadMasterData().catch((error) => {
            console.error('[RESIDENTS API]', error)
        })
    }

    // Check-in penghuni melalui backend.
    const handleCheckin = async () => {
        if (isSubmittingCheckin) return

        if (
            !form.name.trim() ||
            !form.whatsapp.trim() ||
            !form.branch_code ||
            !form.room_no ||
            !form.start_date
        ) {
            alert('Lengkapi seluruh data check-in terlebih dahulu.')
            return
        }

        if (
            activeBranchCode !== ALL_BRANCHES &&
            form.branch_code !== activeBranchCode
        ) {
            alert('Cabang check-in tidak sesuai dengan Cabang Aktif.')
            return
        }

        // Tahun tanggal check-in wajib sama dengan tahun berjalan.
        const checkinYear = new Date().getFullYear()
        if (Number(form.start_date.slice(0, 4)) !== checkinYear) {
            alert(`Tahun tanggal check-in harus ${checkinYear}.`)
            return
        }

        const whatsapp = form.whatsapp.trim()

        if (!/^\d+$/.test(whatsapp) || !/^(62|0)\d{8,13}$/.test(whatsapp)) {
            alert('Nomor WhatsApp harus berupa angka, diawali 62 atau 0, dan berisi 9–15 digit.')
            return
        }

        const room = rooms.find(
            (item) =>
                item.room_no === form.room_no &&
                item.branch_code === form.branch_code,
        )

        if (
            !room ||
            room.occupancy_status !== 'KOSONG' ||
            (room.room_id && occupiedRoomIds.has(room.room_id))
        ) {
            alert('Kamar sudah tidak tersedia. Silakan pilih kamar lain.')
            return
        }

        if (!room.room_id) {
            alert('ID kamar tidak ditemukan. Muat ulang halaman terlebih dahulu.')
            return
        }

        const normalizedWhatsApp = whatsapp.startsWith('0')
            ? `62${whatsapp.slice(1)}`
            : whatsapp

        setIsSubmittingCheckin(true)
        try {
            const result = await checkinResidentApi({
                fullName: form.name.trim(),
                gender: form.gender === 'PEREMPUAN' ? 'PUTRI' : 'PUTRA',
                whatsapp: normalizedWhatsApp,
                roomId: room.room_id,
                startDate: form.start_date,
                period: form.period_months,
                periodUnit: form.period_unit,
            })

            // PIN berasal dari backend dan ditampilkan kepada pemilik.
            const newResident: Resident = {
                id: `${result.residentId}-${result.checkinId}`,
                resident_id: result.residentId,
                room_id: room.room_id,
                name: form.name.trim(),
                gender: form.gender,
                whatsapp: normalizedWhatsApp,
                room_no: room.room_no,
                branch_code: room.branch_code,
                start_date: form.start_date,
                period_months: form.period_months,
                period_unit: form.period_unit,
                pin: result.pin,
                checkout_date: null,
            }

            setSelectedPin(newResident)
            setShowPin(true)
            resetForm()

            // Perbarui daftar dari database setelah check-in berhasil.
            try {
                await loadMasterData()
            } catch (refreshError) {
                console.error(
                    'Check-in berhasil, tetapi daftar gagal diperbarui:',
                    refreshError,
                )
            }
        } catch (error) {
            alert(
                error instanceof Error
                    ? error.message
                    : 'Gagal melakukan check-in penghuni.',
            )
            // Muat ulang agar kamar yang ternyata sudah terisi hilang dari daftar.
            void loadMasterData().catch((refreshError) => {
                console.error('[RESIDENTS API]', refreshError)
            })
        } finally {
            setIsSubmittingCheckin(false)
        }
    }

    // Membuka PIN dari backend.
    const handleViewPin = async (resident: Resident) => {
        if (!window.confirm(`Tampilkan PIN milik ${resident.name}?`)) {
            return
        }

        if (!resident.resident_id) {
            alert('ID penghuni tidak ditemukan.')
            return
        }

        try {
            const result = await revealResidentPinApi(resident.resident_id)

            setSelectedPin({
                ...resident,
                pin: result.pin,
            })

            setShowPin(true)
        } catch (error) {
            const message = error instanceof Error
                ? error.message
                : 'Gagal mengambil PIN penghuni.'

            if (
                resident.resident_id &&
                /ERR-PIN-01|PIN penghuni perlu dipulihkan/i.test(message)
            ) {
                setPinRecoveryRequired(current => {
                    const next = new Set(current)
                    next.add(resident.resident_id!)
                    return next
                })
            }

            alert(message)
        }
    }

    // Memulihkan PIN penghuni yang gagal didekripsi.
    const handleRecoverPin = async (resident: Resident) => {
        if (!resident.resident_id) {
            alert('ID penghuni tidak ditemukan.')
            return
        }

        if (!window.confirm(
            `Pulihkan PIN untuk ${resident.name}? PIN lama akan diganti dengan PIN baru. Status check-in, kamar, dan pembayaran tidak diubah.`,
        )) {
            return
        }

        try {
            setRecoveringResidentId(resident.resident_id)

            // Backend membuat PIN baru secara otomatis.
            const result = await updateResidentPinApi(resident.resident_id)

            setPinRecoveryRequired(current => {
                const next = new Set(current)
                next.delete(resident.resident_id!)
                return next
            })

            setSelectedPin({
                ...resident,
                pin: result.pin,
            })

            setPinWasRecovered(true)
            setShowPin(true)
        } catch (error) {
            alert(
                error instanceof Error
                    ? error.message
                    : 'Gagal memulihkan PIN penghuni.',
            )
        } finally {
            setRecoveringResidentId(null)
        }
    }

    // Check-out penghuni melalui backend.
    const handleCheckout = async () => {
        if (!checkoutResident || !checkoutDate) {
            alert('Tanggal check-out wajib diisi.')
            return
        }

        if (checkoutDate < checkoutResident.start_date) {
            alert('Tanggal check-out tidak boleh sebelum tanggal mulai sewa.')
            return
        }

        if (!checkoutResident.resident_id) {
            alert('ID penghuni tidak ditemukan.')
            return
        }

        if (!window.confirm(
            `Yakin melakukan check-out untuk ${checkoutResident.name}? Kamar akan langsung dikosongkan.`,
        )) {
            return
        }

        try {
            await checkoutResidentApi(
                checkoutResident.resident_id,
                checkoutDate,
            )

            setCheckoutResident(null)
            setCheckoutDate('')

            // Ambil ulang status penghuni dan kamar dari database.
            try {
                await loadMasterData()
                alert('Check-out berhasil. Kamar sekarang berstatus kosong.')
            } catch (refreshError) {
                console.error(
                    'Check-out berhasil, tetapi daftar gagal diperbarui:',
                    refreshError,
                )

                alert(
                    'Check-out berhasil, tetapi data tampilan belum diperbarui. Silakan muat ulang halaman.',
                )
            }
        } catch (error) {
            alert(
                error instanceof Error
                    ? error.message
                    : 'Gagal melakukan check-out.',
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
            <div className="residents-page">
                <PageBreadcrumb items={['Operasional', 'Data Penghuni']} />

                <div className="residents-page-header">
                    <div>
                        <h1>Data Penghuni</h1>
                        <p>Kelola data penghuni, check-in, dan check-out kost.</p>
                    </div>

                    <button
                        className="residents-primary-button"
                        onClick={openCheckinForm}
                    >
                        + Check-in Penghuni
                    </button>
                </div>

                {isLoadingData && (
                    <p role="status">
                        Memuat data penghuni dari server...
                    </p>
                )}

                {loadError && (
                    <div role="alert">
                        <p>Gagal memuat data penghuni: {loadError}</p>
                        <button
                            type="button"
                            onClick={() => {
                                void loadMasterData().catch((error) => {
                                    console.error('[RESIDENTS API]', error)
                                })
                            }}
                        >
                            Coba Lagi
                        </button>
                    </div>
                )}

                <div className="residents-tabs">
                    <button
                        className={activeTab === 'active' ? 'active' : ''}
                        onClick={() => setActiveTab('active')}
                    >
                        Penghuni Aktif
                    </button>
                    <button
                        className={activeTab === 'history' ? 'active' : ''}
                        onClick={() => setActiveTab('history')}
                    >
                        Riwayat Penghuni
                    </button>
                </div>

                <div className="residents-search">
                    <input
                        type="text"
                        placeholder="Cari nama, nomor kamar, atau WhatsApp..."
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                    />
                </div>

                <div className="residents-table-wrapper">
                    <table className="residents-table">
                        <thead>
                            <tr>
                                <th>No.</th>
                                <th>Nama Penghuni</th>
                                <th>Jenis Kelamin</th>
                                <th>WhatsApp</th>
                                <th>Cabang</th>
                                <th>Kamar</th>
                                <th>Tanggal Mulai</th>
                                <th>Periode</th>
                                <th>Aksi</th>
                            </tr>
                        </thead>
                        <tbody>
                            {filteredResidents.length === 0 ? (
                                <tr>
                                    <td colSpan={9} className="residents-empty">
                                        {searchTerm
                                            ? 'Data penghuni tidak ditemukan.'
                                            : activeTab === 'active'
                                                ? 'Belum ada penghuni aktif.'
                                                : 'Belum ada riwayat penghuni.'}
                                    </td>
                                </tr>
                            ) : (
                                filteredResidents.map((resident, index) => (
                                    <tr key={resident.id}>
                                        <td>{index + 1}</td>
                                        <td>{resident.name}</td>
                                        <td>{resident.gender}</td>
                                        <td>{resident.whatsapp}</td>
                                        <td>
                                            {branches.find(
                                                (branch) => branch.branch_code === resident.branch_code
                                            )?.name ?? resident.branch_code}
                                        </td>
                                        <td>{resident.room_no}</td>
                                        <td>{resident.start_date}</td>
                                        <td>{formatRentPeriod(resident.period_months, resident.period_unit).toLowerCase()}</td>
                                        <td>
                                            <div className="residents-actions">
                                                {resident.checkout_date === null && (
                                                    <>
                                                        <button
                                                            className="residents-secondary-button"
                                                            onClick={() => handleViewPin(resident)}
                                                        >
                                                            Lihat PIN
                                                        </button>
                                                        {resident.resident_id &&
                                                            pinRecoveryRequired.has(resident.resident_id) && (
                                                                <button
                                                                    className="residents-primary-button"
                                                                    disabled={recoveringResidentId === resident.resident_id}
                                                                    onClick={() => handleRecoverPin(resident)}
                                                                >
                                                                    {recoveringResidentId === resident.resident_id
                                                                        ? 'Memulihkan...'
                                                                        : 'Pulihkan PIN'}
                                                                </button>
                                                            )}
                                                        <button
                                                            className="residents-danger-button"
                                                            onClick={() => {
                                                                setCheckoutResident(resident)
                                                                setCheckoutDate(getJakartaToday())
                                                            }}
                                                        >
                                                            Check-out
                                                        </button>
                                                    </>
                                                )}
                                            </div>

                                            {resident.checkout_date && (
                                                <small>
                                                    Keluar: {resident.checkout_date}
                                                </small>
                                            )}
                                        </td>
                                    </tr>
                                ))
                            )}
                        </tbody>
                    </table>
                </div>

                {showCheckinForm && (
                    <div className="residents-modal-overlay">
                        <div className="residents-modal">
                            <h2>Check-in Penghuni</h2>
                            <p>Masukkan informasi penghuni baru.</p>

                            <label>Nama Lengkap</label>
                            <input
                                value={form.name}
                                onChange={(e) => setForm({
                                    ...form,
                                    name: e.target.value,
                                })}
                                placeholder="Masukkan nama penghuni"
                            />

                            <label>Jenis Kelamin</label>
                            <select
                                value={form.gender}
                                onChange={(e) => setForm({
                                    ...form,
                                    gender: e.target.value as 'LAKI-LAKI' | 'PEREMPUAN',
                                    room_no: '',
                                })}
                            >
                                <option value="LAKI-LAKI">Laki-laki</option>
                                <option value="PEREMPUAN">Perempuan</option>
                            </select>

                            <label>Nomor WhatsApp</label>
                            <input
                                value={form.whatsapp}
                                onChange={(e) => setForm({
                                    ...form,
                                    whatsapp: e.target.value,
                                })}
                                placeholder="Contoh: 081234567890"
                            />

                            <label>Cabang</label>
                            <select
                                value={form.branch_code}
                                onChange={(e) => setForm({
                                    ...form,
                                    branch_code: e.target.value,
                                    room_no: '',
                                })}
                            >
                                <option value="">Pilih cabang</option>
                                {visibleBranches.map((branch) => (
                                    <option
                                        key={branch.branch_code}
                                        value={branch.branch_code}
                                    >
                                        {branch.name} ({branch.boarding_type})
                                    </option>
                                ))}
                            </select>

                            <label>Kamar Kosong</label>
                            <select
                                value={form.room_no}
                                onChange={(e) => setForm({
                                    ...form,
                                    room_no: e.target.value,
                                })}
                            >
                                <option value="">Pilih kamar</option>
                                {availableRooms.map((room) => (
                                    <option key={`${room.branch_code}-${room.room_no}`} value={room.room_no}>
                                        {room.room_no} - {room.room_type}
                                    </option>
                                ))}
                            </select>

                            {form.branch_code && !isLoadingData && availableRooms.length === 0 && (
                                <small className="residents-warning">
                                    Tidak ada kamar kosong yang sesuai dengan pilihan.
                                </small>
                            )}

                            <label>Tanggal Mulai Sewa</label>
                            <input
                                type="date"
                                min={`${new Date().getFullYear()}-01-01`}
                                max={`${new Date().getFullYear()}-12-31`}
                                value={form.start_date}
                                onChange={(e) => setForm({
                                    ...form,
                                    start_date: e.target.value,
                                })}
                            />

                            <label>Periode Sewa</label>
                            <select
                                value={encodeRentPeriod(form.period_months, form.period_unit)}
                                onChange={(e) => {
                                    const { period, unit } = decodeRentPeriod(e.target.value)
                                    setForm({ ...form, period_months: period, period_unit: unit })
                                }}
                            >
                                <RentPeriodOptions />
                            </select>

                            <div className="residents-modal-actions">
                                <button
                                    className="residents-secondary-button"
                                    onClick={resetForm}
                                >
                                    Batal
                                </button>
                                <button
                                    className="residents-primary-button"
                                    onClick={handleCheckin}
                                    disabled={isSubmittingCheckin}
                                >
                                    {isSubmittingCheckin ? 'Menyimpan...' : 'Simpan Check-in'}
                                </button>
                            </div>
                        </div>
                    </div>
                )}

                {showPin && selectedPin && (
                    <div className="residents-modal-overlay">
                        <div className="residents-modal residents-pin-modal">
                            <h2>{pinWasRecovered ? 'PIN Baru Penghuni' : 'PIN Penghuni'}</h2>                            <p>PIN untuk {selectedPin.name}</p>
                            <div className="residents-pin-value">
                                {selectedPin.pin}
                            </div>
                            <p>Simpan PIN ini untuk akses penghuni.</p>
                            <div className="residents-modal-actions">
                                <button
                                    className="residents-secondary-button"
                                    onClick={() => {
                                        setShowPin(false)
                                        setSelectedPin(null)
                                        setPinWasRecovered(false)
                                    }}
                                >
                                    Tutup
                                </button>                                <button
                                    className="residents-primary-button"
                                    onClick={copyPin}
                                >
                                    Salin PIN
                                </button>
                            </div>
                        </div>
                    </div>
                )}

                {checkoutResident && (
                    <div className="residents-modal-overlay">
                        <div className="residents-modal">
                            <h2>Check-out Penghuni</h2>
                            <p>
                                Check-out untuk <b>{checkoutResident.name}</b>.
                                Kamar akan langsung tersedia kembali.
                            </p>

                            <label>Tanggal Check-out</label>
                            <input
                                type="date"
                                value={checkoutDate}
                                min={checkoutResident.start_date}
                                onChange={(e) => setCheckoutDate(e.target.value)}
                            />

                            <div className="residents-modal-actions">
                                <button
                                    className="residents-secondary-button"
                                    onClick={() => {
                                        setCheckoutResident(null)
                                        setCheckoutDate('')
                                    }}
                                >
                                    Batal
                                </button>
                                <button
                                    className="residents-danger-button"
                                    onClick={handleCheckout}
                                >
                                    Konfirmasi Check-out
                                </button>
                            </div>
                        </div>
                    </div>
                )}
            </div>
        </OwnerLayout>
    )
}

export default ResidentsPage
