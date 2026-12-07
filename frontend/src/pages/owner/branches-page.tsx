
import PageBreadcrumb from '../../components/common/page-breadcrumb'
import { useEffect, useMemo, useState } from 'react'
import { Building2, BedDouble } from 'lucide-react'
import { Link } from 'react-router-dom'
import OwnerLayout from '../../layouts/owner-layout'
import { getOwnerSession } from '../../utils/kost-storage'
import {
    createBranchApi,
    deleteBranchApi,
    getBranchesApi,
    getBranchByIdApi,
    updateBranchApi,
} from '../../services/branches'

import {
    createRoomApi,
    deleteRoomApi,
    getRoomPriceHistoryApi,
    getRoomsApi,
    getRoomByIdApi,
    updateRoomApi,
} from '../../services/rooms'

type Branch = {
    branch_id?: string
    branch_code: string
    name: string
    address: string
    boarding_type: 'PUTRA' | 'PUTRI' | 'CAMPUR'
    total_rooms?: number
}

type Room = {
    room_id?: string
    branch_id?: string
    room_no: string
    room_type: string
    area: number
    rent_price: number
    occupancy_status: 'KOSONG' | 'TERISI' | 'PERAWATAN'
    has_open_service: boolean
    branch_code: string
}

type PriceHistory = {
    price_history_id: string
    room_no: string
    branch_code: string
    old_price: number
    new_price: number
    changed_at: string
}

const ACTIVE_BRANCH_KEY = 'aprilia_kost_active_branch'
const ALL_BRANCHES = 'ALL'

// Form edit ditampilkan sebagai modal agar user tidak perlu scroll ke atas.
// Saat menambah data, form tetap tampil inline seperti sebelumnya.
function EditModalShell({
    active,
    title,
    onClose,
    children,
}: {
    active: boolean
    title: string
    onClose: () => void
    children: React.ReactNode
}) {
    useEffect(() => {
        if (!active) return
        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') onClose()
        }
        window.addEventListener('keydown', handleKeyDown)
        return () => window.removeEventListener('keydown', handleKeyDown)
    }, [active, onClose])

    if (!active) return <>{children}</>

    return (
        <div className="crud-modal-backdrop" onClick={onClose}>
            <div
                className="branch-edit-modal"
                role="dialog"
                aria-modal="true"
                aria-label={title}
                onClick={(event) => event.stopPropagation()}
            >
                {children}
            </div>
        </div>
    )
}

function BranchesPage() {
    // Hanya Super Admin (label OWNER) yang boleh menghapus data.
    const isSuperAdmin = getOwnerSession()?.role === 'super_admin'
    const [activeTab, setActiveTab] = useState<'branches' | 'rooms'>('branches')

    const [branches, setBranches] = useState<Branch[]>([])
    const [rooms, setRooms] = useState<Room[]>([])

    // Filter status kamar.
    const [roomNoSearch, setRoomNoSearch] = useState('')
    const [roomTypeFilter, setRoomTypeFilter] = useState('ALL')
    const [isSavingForm, setIsSavingForm] = useState(false)
    const [roomStatusFilter, setRoomStatusFilter] = useState<
        'ALL' | Room['occupancy_status']
    >('ALL')

    // Detail cabang dan kamar.
    const [detailType, setDetailType] = useState<'branch' | 'room' | null>(null)

    const [branchDetail, setBranchDetail] = useState<
        Awaited<ReturnType<typeof getBranchByIdApi>> | null
    >(null)

    const [roomDetail, setRoomDetail] = useState<
        Awaited<ReturnType<typeof getRoomByIdApi>> | null
    >(null)

    const [isLoadingDetail, setIsLoadingDetail] = useState(false)
    const [detailError, setDetailError] = useState<string | null>(null)

    const [isLoadingData, setIsLoadingData] = useState(true)
    const [loadError, setLoadError] = useState<string | null>(null)

    const [activeBranchCode, setActiveBranchCode] = useState(
        () => localStorage.getItem(ACTIVE_BRANCH_KEY) || ALL_BRANCHES
    )

    const [showBranchForm, setShowBranchForm] = useState(false)

    const [branchForm, setBranchForm] = useState({
        branch_code: '',
        name: '',
        address: '',
        boarding_type: '',
    })

    const [editingBranchCode, setEditingBranchCode] = useState<string | null>(null)

    const [priceHistory, setPriceHistory] = useState<PriceHistory[]>([])
    const [isLoadingPriceHistory, setIsLoadingPriceHistory] = useState(false)
    const [priceHistoryError, setPriceHistoryError] = useState<string | null>(null)

    const [selectedHistoryRoom, setSelectedHistoryRoom] = useState<{
        room_no: string
        branch_code: string
    } | null>(null)

    const [editingRoom, setEditingRoom] = useState<{
        room_no: string
        branch_code: string
    } | null>(null)

    const [showRoomForm, setShowRoomForm] = useState(false)

    const [roomForm, setRoomForm] = useState({
        room_no: '',
        room_type: '',
        area: '',
        rent_price: '',
        occupancy_status: 'KOSONG',
        branch_code: '',
    })

    // Mengikuti perubahan Cabang Aktif dari sidebar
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

    // Menyimpan data asli, bukan data hasil filter

    // Mengambil data cabang dan kamar langsung dari backend.
    useEffect(() => {
        let cancelled = false

        const loadMasterData = async () => {
            setIsLoadingData(true)
            setLoadError(null)

            try {
                const [branchData, roomData] = await Promise.all([
                    getBranchesApi(),
                    getRoomsApi(),
                ])

                if (cancelled) return

                // Petakan respons backend ke struktur frontend.
                const mappedBranches: Branch[] = branchData.map((branch) => ({
                    branch_id: branch.BranchId,
                    branch_code: branch.BranchCode,
                    name: branch.Name,
                    address: branch.Address,
                    boarding_type: branch.BoardingType,
                    total_rooms: Number(branch.TotalRooms),
                }))

                // Hubungkan BranchId dari kamar ke kode cabang.
                const branchCodeById = new Map(
                    mappedBranches.map((branch) => [
                        branch.branch_id,
                        branch.branch_code,
                    ])
                )

                const mappedRooms: Room[] = roomData.map((room) => ({
                    room_id: room.RoomId,
                    branch_id: room.BranchId,
                    room_no: room.RoomNo,
                    room_type: room.RoomType,
                    area: Number(room.Area),
                    rent_price: Number(room.RentPrice),
                    occupancy_status: room.OccupancyStatus,
                    has_open_service: Boolean(room.HasOpenService),
                    branch_code:
                        branchCodeById.get(room.BranchId) ?? '',
                }))

                setBranches(mappedBranches)
                setRooms(mappedRooms)

                console.log('[MASTER DATA] Cabang:', mappedBranches.length)
                console.log('[MASTER DATA] Kamar:', mappedRooms.length)
            } catch (error) {
                console.error('[MASTER DATA] Gagal mengambil data:', error)

                if (!cancelled) {
                    setLoadError(
                        error instanceof Error
                            ? error.message
                            : 'Gagal mengambil data dari server.'
                    )
                }
            } finally {
                if (!cancelled) {
                    setIsLoadingData(false)
                }
            }
        }

        void loadMasterData()

        return () => {
            cancelled = true
        }
    }, [])

    // Mengambil riwayat perubahan harga dari backend.
    useEffect(() => {
        if (!selectedHistoryRoom) {
            setPriceHistory([])
            setPriceHistoryError(null)
            setIsLoadingPriceHistory(false)
            return
        }

        const selectedRoom = rooms.find(
            (room) =>
                room.room_no === selectedHistoryRoom.room_no &&
                room.branch_code === selectedHistoryRoom.branch_code,
        )

        if (!selectedRoom?.room_id) {
            setPriceHistory([])
            setPriceHistoryError('ID kamar tidak ditemukan.')
            setIsLoadingPriceHistory(false)
            return
        }

        let cancelled = false

        const loadPriceHistory = async () => {
            setIsLoadingPriceHistory(true)
            setPriceHistoryError(null)

            try {
                const result = await getRoomPriceHistoryApi(
                    selectedRoom.room_id!,
                )

                if (cancelled) return

                const mappedHistory: PriceHistory[] = result.map((history) => ({
                    price_history_id: history.PriceHistoryId,
                    room_no: selectedRoom.room_no,
                    branch_code: selectedRoom.branch_code,
                    old_price: Number(history.OldPrice),
                    new_price: Number(history.NewPrice),
                    changed_at: history.EffectiveAt,
                }))

                setPriceHistory(mappedHistory)
            } catch (error) {
                if (cancelled) return

                setPriceHistory([])

                setPriceHistoryError(
                    error instanceof Error
                        ? error.message
                        : 'Gagal mengambil riwayat perubahan harga.',
                )
            } finally {
                if (!cancelled) {
                    setIsLoadingPriceHistory(false)
                }
            }
        }

        void loadPriceHistory()

        return () => {
            cancelled = true
        }
    }, [selectedHistoryRoom, rooms])

    // Otomatis menuju panel riwayat harga setelah tombol diklik.
    useEffect(() => {
        if (!selectedHistoryRoom) return

        const historyPanel = document.getElementById(
            'room-price-history-panel',
        )

        historyPanel?.scrollIntoView({
            behavior: 'smooth',
            block: 'start',
        })
    }, [selectedHistoryRoom])

    // Filter cabang berdasarkan pilihan sidebar
    const filteredBranches = useMemo(() => {
        if (activeBranchCode === ALL_BRANCHES) return branches

        return branches.filter(
            (branch) => branch.branch_code === activeBranchCode
        )
    }, [branches, activeBranchCode])

    // Filter kamar berdasarkan pilihan sidebar
    const filteredRooms = useMemo(() => {
        return rooms.filter((room) => {
            const matchBranch =
                activeBranchCode === ALL_BRANCHES ||
                room.branch_code === activeBranchCode

            const matchStatus =
                roomStatusFilter === 'ALL' ||
                room.occupancy_status === roomStatusFilter ||
                // Kamar berpenghuni dengan servis DALAM_PERBAIKAN tetap TERISI,
                // tetapi tetap ditampilkan saat memfilter Perawatan.
                (roomStatusFilter === 'PERAWATAN' && room.has_open_service)

            const keyword = roomNoSearch.trim().toLowerCase()
            const matchRoomNo =
                !keyword || room.room_no.toLowerCase().includes(keyword)

            const matchType =
                roomTypeFilter === 'ALL' || room.room_type === roomTypeFilter

            return matchBranch && matchStatus && matchRoomNo && matchType
        })
    }, [rooms, activeBranchCode, roomStatusFilter, roomNoSearch, roomTypeFilter])

    // Daftar tipe kamar diambil dari data kamar aktual (API).
    const roomTypeOptions = useMemo(() => {
        return Array.from(
            new Set(
                rooms
                    .map((room) => room.room_type?.trim())
                    .filter((type): type is string => Boolean(type)),
            ),
        ).sort((a, b) => a.localeCompare(b, 'id'))
    }, [rooms])

    const hasRoomSearchFilter =
        roomNoSearch.trim() !== '' || roomTypeFilter !== 'ALL' || roomStatusFilter !== 'ALL'

    // Menandai proses simpan agar tombol Simpan menampilkan loading.
    const withSaving =
        (handler: (e: React.FormEvent<HTMLFormElement>) => Promise<void>) =>
        async (e: React.FormEvent<HTMLFormElement>) => {
            if (isSavingForm) {
                e.preventDefault()
                return
            }
            setIsSavingForm(true)
            try {
                await handler(e)
            } finally {
                setIsSavingForm(false)
            }
        }

    async function handleViewBranchDetail(branch: Branch) {
        if (!branch.branch_id) {
            setDetailError('ID cabang tidak ditemukan.')
            setDetailType('branch')
            return
        }

        setDetailType('branch')
        setBranchDetail(null)
        setRoomDetail(null)
        setDetailError(null)
        setIsLoadingDetail(true)

        try {
            const result = await getBranchByIdApi(branch.branch_id)
            setBranchDetail(result)
        } catch (err) {
            setDetailError(
                err instanceof Error ? err.message : 'Gagal mengambil detail cabang.',
            )
        } finally {
            setIsLoadingDetail(false)
        }
    }

    async function handleViewRoomDetail(room: Room) {
        if (!room.room_id) {
            setDetailError('ID kamar tidak ditemukan.')
            setDetailType('room')
            return
        }

        setDetailType('room')
        setRoomDetail(null)
        setBranchDetail(null)
        setDetailError(null)
        setIsLoadingDetail(true)

        try {
            const result = await getRoomByIdApi(room.room_id)
            setRoomDetail(result)
        } catch (err) {
            setDetailError(
                err instanceof Error ? err.message : 'Gagal mengambil detail kamar.',
            )
        } finally {
            setIsLoadingDetail(false)
        }
    }

    function closeDetail() {
        setDetailType(null)
        setBranchDetail(null)
        setRoomDetail(null)
        setDetailError(null)
    }

    const handleSubmitBranch = async (e: React.FormEvent<HTMLFormElement>) => {
        e.preventDefault()

        if (
            !branchForm.name.trim() ||
            !branchForm.branch_code.trim() ||
            !branchForm.address.trim() ||
            !branchForm.boarding_type
        ) {
            alert('Semua field wajib diisi.')
            return
        }

        const normalizedBranchCode = branchForm.branch_code.trim().toUpperCase()

        if (!/^[A-Z0-9]+$/.test(normalizedBranchCode)) {
            alert('Kode cabang hanya boleh berisi huruf dan angka.')
            return
        }

        const isDuplicate = branches.some(
            (branch) =>
                branch.branch_code === normalizedBranchCode &&
                branch.branch_code !== editingBranchCode
        )

        if (isDuplicate) {
            alert('Kode cabang sudah digunakan. Gunakan kode lain.')
            return
        }

        const payload = {
            branchCode: normalizedBranchCode,
            name: branchForm.name.trim(),
            address: branchForm.address.trim(),
            boardingType: branchForm.boarding_type as Branch['boarding_type'],
        }

        try {
            if (editingBranchCode) {
                const currentBranch = branches.find(
                    (branch) => branch.branch_code === editingBranchCode
                )
                if (!currentBranch?.branch_id) {
                    throw new Error('ID cabang tidak ditemukan. Muat ulang halaman terlebih dahulu.')
                }

                const updated = await updateBranchApi(currentBranch.branch_id, payload)
                const updatedBranch: Branch = {
                    branch_id: updated.BranchId,
                    branch_code: updated.BranchCode,
                    name: updated.Name,
                    address: updated.Address,
                    boarding_type: updated.BoardingType,
                    total_rooms: currentBranch.total_rooms ?? 0,
                }

                setBranches((prev) => prev.map((branch) =>
                    branch.branch_code === editingBranchCode ? updatedBranch : branch
                ))

                if (activeBranchCode === editingBranchCode && normalizedBranchCode !== editingBranchCode) {
                    localStorage.setItem(ACTIVE_BRANCH_KEY, normalizedBranchCode)
                    setActiveBranchCode(normalizedBranchCode)
                    window.dispatchEvent(new CustomEvent('aprilia-kost-branch-change', {
                        detail: { branchCode: normalizedBranchCode },
                    }))
                }
            } else {
                const created = await createBranchApi(payload)
                const newBranch: Branch = {
                    branch_id: created.BranchId,
                    branch_code: created.BranchCode,
                    name: created.Name,
                    address: created.Address,
                    boarding_type: created.BoardingType,
                    total_rooms: 0,
                }
                setBranches((prev) => [...prev, newBranch])
            }

            setBranchForm({ branch_code: '', name: '', address: '', boarding_type: '' })
            setEditingBranchCode(null)
            setShowBranchForm(false)
        } catch (error) {
            alert(error instanceof Error ? error.message : 'Gagal menyimpan data cabang.')
        }
    }

    const handleDeleteBranch = async (branchCode: string) => {
        const target = branches.find((branch) => branch.branch_code === branchCode)
        if (!target?.branch_id) {
            alert('ID cabang tidak ditemukan. Muat ulang halaman terlebih dahulu.')
            return
        }

        const confirmed = window.confirm(
            `Hapus cabang ${target.name} (${target.branch_code})? Cabang yang masih memiliki kamar atau riwayat transaksi tidak dapat dihapus.`,
        )
        if (!confirmed) return

        try {
            await deleteBranchApi(target.branch_id)
            setBranches((previous) => previous.filter((branch) => branch.branch_id !== target.branch_id))
            if (activeBranchCode === target.branch_code) {
                localStorage.setItem(ACTIVE_BRANCH_KEY, ALL_BRANCHES)
                setActiveBranchCode(ALL_BRANCHES)
                window.dispatchEvent(new CustomEvent('aprilia-kost-branch-change', {
                    detail: { branchCode: ALL_BRANCHES },
                }))
            }
            alert('Cabang berhasil dihapus.')
        } catch (error) {
            alert(error instanceof Error ? error.message : 'Gagal menghapus cabang.')
        }
    }

    const handleEditBranch = (branchCode: string) => {
        const selectedBranch = branches.find(
            (branch) => branch.branch_code === branchCode
        )

        if (!selectedBranch) return

        setBranchForm({
            ...selectedBranch,
        })

        setEditingBranchCode(branchCode)
        setShowBranchForm(true)
    }

    const handleCancelBranchForm = () => {
        setBranchForm({
            branch_code: '',
            name: '',
            address: '',
            boarding_type: '',
        })

        setEditingBranchCode(null)
        setShowBranchForm(false)
    }

    const handleCancelRoomForm = () => {
        setRoomForm({
            room_no: '',
            room_type: '',
            area: '',
            rent_price: '',
            occupancy_status: 'KOSONG',
            branch_code: '',
        })

        setEditingRoom(null)
        setShowRoomForm(false)
    }

    const handleAddRoom = () => {
        setRoomForm({
            room_no: '',
            room_type: '',
            area: '',
            rent_price: '',
            occupancy_status: 'KOSONG',
            branch_code:
                activeBranchCode !== ALL_BRANCHES
                    ? activeBranchCode
                    : '',
        })

        setShowRoomForm(true)
    }

    const handleEditRoom = (room: Room) => {
        setRoomForm({
            room_no: room.room_no,
            room_type: room.room_type,
            area: String(room.area),
            rent_price: String(room.rent_price),
            occupancy_status: room.occupancy_status,
            branch_code: room.branch_code,
        })

        setEditingRoom({
            room_no: room.room_no,
            branch_code: room.branch_code,
        })

        setShowRoomForm(true)
    }

    const handleRoomInputChange = (
        e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>
    ) => {
        const { name, value } = e.target

        setRoomForm((prev) => ({
            ...prev,
            [name]: value,
        }))
    }

    const handleSubmitRoom = async (e: React.FormEvent<HTMLFormElement>) => {
        e.preventDefault()

        if (
            !roomForm.room_no.trim() ||
            !roomForm.room_type.trim() ||
            !roomForm.area ||
            !roomForm.rent_price ||
            !roomForm.branch_code
        ) {
            alert('Semua field wajib diisi.')
            return
        }

        if (activeBranchCode !== ALL_BRANCHES && roomForm.branch_code !== activeBranchCode) {
            alert('Cabang kamar harus sesuai dengan Cabang Aktif.')
            return
        }

        const selectedBranch = branches.find((branch) => branch.branch_code === roomForm.branch_code)
        if (!selectedBranch?.branch_id) {
            alert('ID cabang tidak ditemukan. Muat ulang halaman terlebih dahulu.')
            return
        }

        // Luas kamar menerima desimal dengan koma atau titik (mis. 12,5 / 12.5);
        // kolom kamar.Area bertipe DECIMAL(8,2): maksimal 2 angka desimal.
        const areaText = String(roomForm.area).trim().replace(',', '.')
        if (!/^\d{1,6}(\.\d{1,2})?$/.test(areaText)) {
            alert('Luas kamar harus berupa angka dengan maksimal 2 angka desimal, misalnya 12,5 atau 12.5.')
            return
        }
        const area = Number(areaText)
        const rentPrice = Number(roomForm.rent_price)
        if (!Number.isFinite(area) || area <= 0) {
            alert('Luas kamar harus lebih dari 0.')
            return
        }
        if (!Number.isFinite(rentPrice) || rentPrice <= 0) {
            alert('Harga sewa harus lebih dari 0.')
            return
        }

        const isDuplicate = rooms.some((room) =>
            room.room_no.toLowerCase() === roomForm.room_no.trim().toLowerCase() &&
            room.branch_code === roomForm.branch_code &&
            (!editingRoom || room.room_no !== editingRoom.room_no || room.branch_code !== editingRoom.branch_code)
        )
        if (isDuplicate) {
            alert('Nomor kamar sudah digunakan di cabang ini.')
            return
        }

        const currentRoom = editingRoom
            ? rooms.find((room) => room.room_no === editingRoom.room_no && room.branch_code === editingRoom.branch_code)
            : undefined

        if (currentRoom?.occupancy_status === 'TERISI' && roomForm.occupancy_status === 'PERAWATAN') {
            alert('Kamar yang sedang terisi tidak dapat diubah menjadi status Perawatan.')
            return
        }

        if (currentRoom && currentRoom.rent_price !== rentPrice) {
            const confirmed = window.confirm(
                `Harga sewa berubah dari Rp${currentRoom.rent_price.toLocaleString('id-ID')} menjadi Rp${rentPrice.toLocaleString('id-ID')}. Simpan perubahan?`
            )
            if (!confirmed) return
        }

        const payload = {
            roomNo: roomForm.room_no.trim(),
            roomType: roomForm.room_type.trim(),
            area,
            rentPrice,
            occupancyStatus: roomForm.occupancy_status as Room['occupancy_status'],
        }

        try {
            let savedRoom
            if (editingRoom) {
                if (!currentRoom?.room_id) {
                    throw new Error('ID kamar tidak ditemukan. Muat ulang halaman terlebih dahulu.')
                }
                savedRoom = await updateRoomApi(currentRoom.room_id, payload)
            } else {
                savedRoom = await createRoomApi({ branchId: selectedBranch.branch_id, ...payload })
            }

            const mappedRoom: Room = {
                room_id: savedRoom.RoomId,
                branch_id: savedRoom.BranchId || selectedBranch.branch_id,
                room_no: savedRoom.RoomNo,
                room_type: savedRoom.RoomType,
                area: Number(savedRoom.Area),
                rent_price: Number(savedRoom.RentPrice),
                occupancy_status: savedRoom.OccupancyStatus,
                has_open_service:
                    rooms.find((room) => room.room_id === savedRoom.RoomId)?.has_open_service ?? false,
                branch_code: selectedBranch.branch_code,
            }

            if (editingRoom) {
                setRooms((prev) => prev.map((room) =>
                    room.room_id === mappedRoom.room_id ? mappedRoom : room
                ))
            } else {
                setRooms((prev) => [...prev, mappedRoom])
                setBranches((prev) => prev.map((branch) =>
                    branch.branch_code === selectedBranch.branch_code
                        ? { ...branch, total_rooms: (branch.total_rooms ?? 0) + 1 }
                        : branch
                ))
            }

            handleCancelRoomForm()
        } catch (error) {
            alert(error instanceof Error ? error.message : 'Gagal menyimpan data kamar.')
        }
    }

    const handleDeleteRoom = async (roomNo: string, branchCode: string) => {
        const target = rooms.find(
            (room) => room.room_no === roomNo && room.branch_code === branchCode,
        )
        if (!target?.room_id) {
            alert('ID kamar tidak ditemukan. Muat ulang halaman terlebih dahulu.')
            return
        }

        const confirmed = window.confirm(
            `Hapus kamar ${roomNo} (${branchCode})? Kamar yang sudah memiliki booking, check-in, keluhan, servis, atau riwayat harga tidak dapat dihapus.`,
        )
        if (!confirmed) return

        try {
            await deleteRoomApi(target.room_id)
            setRooms((previous) => previous.filter((room) => room.room_id !== target.room_id))
            setBranches((previous) => previous.map((branch) =>
                branch.branch_code === branchCode
                    ? { ...branch, total_rooms: Math.max(0, Number(branch.total_rooms ?? 1) - 1) }
                    : branch,
            ))
            alert('Kamar berhasil dihapus.')
        } catch (error) {
            alert(error instanceof Error ? error.message : 'Gagal menghapus kamar.')
        }
    }

    const visibleRoomBranches = useMemo(() => {
        if (activeBranchCode === ALL_BRANCHES) return branches

        return branches.filter(
            (branch) => branch.branch_code === activeBranchCode
        )
    }, [branches, activeBranchCode])

    return (
        <OwnerLayout>
            <div className="branches-page">
                <PageBreadcrumb items={['Operasional', 'Cabang & Kamar']} />

                <div className="dashboard-heading">
                    <div>
                        <h1>Cabang &amp; Kamar</h1>
                        <p>Kelola informasi cabang dan kamar kost Anda.</p>
                    </div>
                </div>

                {isLoadingData && (
                    <p role="status">
                        Memuat data cabang dan kamar...
                    </p>
                )}

                {loadError && (
                    <p role="alert" style={{ color: 'red' }}>
                        Gagal memuat data: {loadError}
                    </p>
                )}

                <div className="branch-tabs">
                    <button
                        className={activeTab === 'branches' ? 'active' : ''}
                        onClick={() => setActiveTab('branches')}
                    >
                        <Building2 size={20} />
                        Data Cabang
                    </button>

                    <button
                        className={activeTab === 'rooms' ? 'active' : ''}
                        onClick={() => setActiveTab('rooms')}
                    >
                        <BedDouble size={20} />
                        Data Kamar
                    </button>
                </div>

                <div className="branch-content">
                    {activeTab === 'branches' ? (
                        <div className="branch-section">
                            {showBranchForm && (
                                <EditModalShell
                                    active={Boolean(editingBranchCode)}
                                    title="Edit Data Cabang"
                                    onClose={handleCancelBranchForm}
                                >
                                <form
                                    className="branch-form-wrapper"
                                    onSubmit={withSaving(handleSubmitBranch)}
                                >
                                    <div className="branch-form-heading">
                                        <h3>
                                            {editingBranchCode
                                                ? 'Edit Data Cabang'
                                                : 'Tambah Cabang Baru'}
                                        </h3>

                                        <button
                                            type="button"
                                            onClick={handleCancelBranchForm}
                                        >
                                            ✕
                                        </button>
                                    </div>

                                    <div className="branch-form-grid">
                                        <div className="branch-form-field">
                                            <label>Nama Cabang</label>
                                            <input
                                                type="text"
                                                placeholder="Masukkan nama cabang"
                                                value={branchForm.name}
                                                onChange={(e) =>
                                                    setBranchForm({
                                                        ...branchForm,
                                                        name: e.target.value,
                                                    })
                                                }
                                            />
                                        </div>

                                        <div className="branch-form-field">
                                            <label>Kode Cabang</label>
                                            <input
                                                type="text"
                                                placeholder="Contoh: APK001"
                                                value={branchForm.branch_code}
                                                onChange={(e) =>
                                                    setBranchForm({
                                                        ...branchForm,
                                                        branch_code: e.target.value.toUpperCase(),
                                                    })
                                                }
                                            />
                                        </div>

                                        <div className="branch-form-field full-width">
                                            <label>Alamat Cabang</label>
                                            <textarea
                                                placeholder="Masukkan alamat lengkap cabang"
                                                rows={3}
                                                value={branchForm.address}
                                                onChange={(e) =>
                                                    setBranchForm({
                                                        ...branchForm,
                                                        address: e.target.value,
                                                    })
                                                }
                                            />
                                        </div>

                                        <div className="branch-form-field full-width">
                                            <label>Jenis Kost</label>
                                            <select
                                                value={branchForm.boarding_type}
                                                onChange={(e) =>
                                                    setBranchForm({
                                                        ...branchForm,
                                                        boarding_type: e.target.value,
                                                    })
                                                }
                                            >
                                                <option value="" disabled>
                                                    Pilih jenis kost
                                                </option>
                                                <option value="PUTRA">Putra</option>
                                                <option value="PUTRI">Putri</option>
                                                <option value="CAMPUR">Campur</option>
                                            </select>
                                        </div>
                                    </div>

                                    <div className="branch-form-actions">
                                        <button
                                            type="button"
                                            className="branch-cancel-button"
                                            onClick={handleCancelBranchForm}
                                        >
                                            Batal
                                        </button>

                                        <button
                                            type="submit"
                                            className="branch-save-button"
                                            disabled={isSavingForm}
                                        >
                                            {isSavingForm
                                                ? 'Menyimpan...'
                                                : editingBranchCode
                                                ? 'Simpan Perubahan'
                                                : 'Simpan Cabang'}
                                        </button>
                                    </div>
                                </form>
                                </EditModalShell>
                            )}

                            <div className="branch-section-heading">
                                <div>
                                    <h2>Daftar Cabang</h2>
                                    <p>
                                        {activeBranchCode === ALL_BRANCHES
                                            ? 'Kelola informasi seluruh cabang Aprilia Kost.'
                                            : 'Menampilkan cabang yang sedang aktif.'}
                                    </p>
                                </div>

                                <button
                                    className="branch-add-button"
                                    onClick={() => setShowBranchForm(true)}
                                >
                                    + Tambah Cabang
                                </button>
                            </div>

                            <div className="branch-table-wrapper">
                                <table className="branch-table">
                                    <thead>
                                        <tr>
                                            <th>No.</th>
                                            <th>Nama Cabang</th>
                                            <th>Kode Cabang</th>
                                            <th>Alamat</th>
                                            <th>Jenis Kost</th>
                                            <th>Aksi</th>
                                        </tr>
                                    </thead>

                                    <tbody>
                                        {filteredBranches.length === 0 ? (
                                            <tr>
                                                <td colSpan={6} className="branch-empty">
                                                    Belum ada data cabang.
                                                </td>
                                            </tr>
                                        ) : (
                                            filteredBranches.map((branch, index) => (
                                                <tr key={branch.branch_code}>
                                                    <td>{index + 1}</td>
                                                    <td>{branch.name}</td>
                                                    <td>{branch.branch_code}</td>
                                                    <td>{branch.address}</td>
                                                    <td>{branch.boarding_type}</td>
                                                    <td>
                                                        <div className="branch-action-buttons">
                                                            <button
                                                                type="button"
                                                                className="branch-edit-button"
                                                                onClick={() => void handleViewBranchDetail(branch)}
                                                            >
                                                                Detail
                                                            </button>
                                                            <button
                                                                type="button"
                                                                className="branch-edit-button"
                                                                onClick={() =>
                                                                    handleEditBranch(branch.branch_code)
                                                                }
                                                            >
                                                                Edit
                                                            </button>

                                                            {isSuperAdmin && (
                                                            <button
                                                                    type="button"
                                                                    className="branch-delete-button"
                                                                    onClick={() =>
                                                                        handleDeleteBranch(branch.branch_code)
                                                                    }
                                                                >
                                                                    Hapus
                                                                </button>
                                                            )}
                                                        </div>
                                                    </td>
                                                </tr>
                                            ))
                                        )}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    ) : (
                        <div>
                            <div className="branch-section-heading">
                                <div>
                                    <h2>Daftar Kamar</h2>
                                    <p>
                                        {activeBranchCode === ALL_BRANCHES
                                            ? 'Informasi kamar dari seluruh cabang.'
                                            : `Informasi kamar cabang ${filteredBranches[0]?.name ?? activeBranchCode}.`}
                                    </p>
                                </div>

                                <div
                                    style={{
                                        display: 'flex',
                                        alignItems: 'center',
                                        gap: '10px',
                                        flexWrap: 'wrap',
                                    }}
                                >
                                    <input
                                        type="search"
                                        aria-label="Cari nomor kamar"
                                        placeholder="Cari nomor kamar"
                                        value={roomNoSearch}
                                        onChange={(event) => setRoomNoSearch(event.target.value)}
                                        style={{
                                            padding: '10px',
                                            border: '1px solid #d1d5db',
                                            borderRadius: '8px',
                                            background: 'white',
                                            minWidth: '160px',
                                        }}
                                    />

                                    <select
                                        aria-label="Filter tipe kamar"
                                        value={roomTypeFilter}
                                        onChange={(event) => setRoomTypeFilter(event.target.value)}
                                        style={{
                                            padding: '10px',
                                            border: '1px solid #d1d5db',
                                            borderRadius: '8px',
                                            background: 'white',
                                        }}
                                    >
                                        <option value="ALL">Semua Tipe</option>
                                        {roomTypeOptions.map((type) => (
                                            <option key={type} value={type}>{type}</option>
                                        ))}
                                    </select>

                                    <label
                                        htmlFor="room-status-filter"
                                        style={{ fontWeight: 600 }}
                                    >
                                        Filter Status:
                                    </label>

                                    <select
                                        id="room-status-filter"
                                        value={roomStatusFilter}
                                        onChange={(event) =>
                                            setRoomStatusFilter(
                                                event.target.value as 'ALL' | Room['occupancy_status'],
                                            )
                                        }
                                        style={{
                                            padding: '10px',
                                            border: '1px solid #d1d5db',
                                            borderRadius: '8px',
                                            background: 'white',
                                        }}
                                    >
                                        <option value="ALL">Semua Status</option>
                                        <option value="KOSONG">Kosong</option>
                                        <option value="TERISI">Terisi</option>
                                        <option value="PERAWATAN">Perawatan</option>
                                    </select>
                                </div>

                                <button
                                    type="button"
                                    className="branch-add-button"
                                    onClick={handleAddRoom}
                                >
                                    + Tambah Kamar
                                </button>
                            </div>

                            {showRoomForm && (
                                <EditModalShell
                                    active={Boolean(editingRoom)}
                                    title="Edit Data Kamar"
                                    onClose={handleCancelRoomForm}
                                >
                                <form
                                    className="branch-form-wrapper"
                                    onSubmit={withSaving(handleSubmitRoom)}
                                >
                                    <div className="branch-form-heading">
                                        <h3>
                                            {editingRoom
                                                ? 'Edit Data Kamar'
                                                : 'Tambah Data Kamar'}
                                        </h3>

                                        <button
                                            type="button"
                                            onClick={handleCancelRoomForm}
                                        >
                                            ✕
                                        </button>
                                    </div>

                                    <div className="branch-form-grid">
                                        <div className="branch-form-field">
                                            <label>Cabang</label>
                                            <select
                                                name="branch_code"
                                                value={roomForm.branch_code}
                                                onChange={handleRoomInputChange}
                                            >
                                                <option value="">Pilih Cabang</option>

                                                {visibleRoomBranches.map((branch) => (
                                                    <option
                                                        key={branch.branch_code}
                                                        value={branch.branch_code}
                                                    >
                                                        {branch.name}
                                                    </option>
                                                ))}
                                            </select>
                                        </div>

                                        <div className="branch-form-field">
                                            <label>Nomor Kamar</label>
                                            <input
                                                type="text"
                                                name="room_no"
                                                value={roomForm.room_no}
                                                onChange={handleRoomInputChange}
                                                placeholder="Contoh: A01"
                                            />
                                        </div>

                                        <div className="branch-form-field">
                                            <label>Tipe Kamar</label>
                                            <input
                                                type="text"
                                                name="room_type"
                                                value={roomForm.room_type}
                                                onChange={handleRoomInputChange}
                                                placeholder="Masukkan tipe kamar"
                                            />
                                        </div>

                                        <div className="branch-form-field">
                                            <label>Luas Kamar (m²)</label>
                                            <input
                                                type="text"
                                                name="area"
                                                inputMode="decimal"
                                                value={roomForm.area}
                                                onChange={handleRoomInputChange}
                                                placeholder="Contoh: 12,5"
                                            />
                                        </div>

                                        <div className="branch-form-field">
                                            <label>Harga Sewa (Rp)</label>
                                            <input
                                                type="number"
                                                name="rent_price"
                                                min="1"
                                                value={roomForm.rent_price}
                                                onChange={handleRoomInputChange}
                                                placeholder="Contoh: 750000"
                                            />
                                        </div>

                                        <div className="branch-form-field">
                                            <label>Status Hunian</label>
                                            <select
                                                name="occupancy_status"
                                                value={roomForm.occupancy_status}
                                                onChange={handleRoomInputChange}
                                            >
                                                <option value="KOSONG">Kosong</option>
                                                <option value="TERISI">Terisi</option>
                                                <option value="PERAWATAN">Perawatan</option>
                                            </select>
                                        </div>
                                    </div>

                                    <div className="branch-form-actions">
                                        <button
                                            type="button"
                                            className="branch-cancel-button"
                                            onClick={handleCancelRoomForm}
                                        >
                                            Batal
                                        </button>

                                        <button
                                            type="submit"
                                            className="branch-save-button"
                                            disabled={isSavingForm}
                                        >
                                            {isSavingForm ? 'Menyimpan...' : editingRoom ? 'Simpan Perubahan' : 'Simpan Kamar'}
                                        </button>
                                    </div>
                                </form>
                                </EditModalShell>
                            )}

                            <div className="branch-table-wrapper">
                                <table className="branch-table">
                                    <thead>
                                        <tr>
                                            <th>No.</th>
                                            <th>Cabang</th>
                                            <th>Nomor Kamar</th>
                                            <th>Tipe Kamar</th>
                                            <th>Luas (m²)</th>
                                            <th>Harga Sewa</th>
                                            <th>Status</th>
                                            <th>Aksi</th>
                                        </tr>
                                    </thead>

                                    <tbody>
                                        {filteredRooms.length === 0 ? (
                                            <tr>
                                                <td colSpan={8} className="branch-empty">
                                                    {hasRoomSearchFilter && rooms.length > 0
                                                        ? 'Tidak ada kamar yang cocok dengan pencarian/filter.'
                                                        : 'Belum ada data kamar untuk cabang ini.'}
                                                </td>
                                            </tr>
                                        ) : (
                                            filteredRooms.map((room, index) => (
                                                <tr key={`${room.branch_code}-${room.room_no}`}>
                                                    <td>{index + 1}</td>

                                                    <td>
                                                        {branches.find(
                                                            (branch) =>
                                                                branch.branch_code === room.branch_code
                                                        )?.name ?? room.branch_code}
                                                    </td>

                                                    <td>{room.room_no}</td>
                                                    <td>{room.room_type}</td>
                                                    <td>{room.area} m²</td>

                                                    <td>
                                                        Rp {room.rent_price.toLocaleString('id-ID')}
                                                    </td>

                                                    <td>
                                                        {room.occupancy_status}
                                                        {room.has_open_service && room.occupancy_status !== 'PERAWATAN' && (
                                                            <small style={{ display: 'block', color: '#b45309' }}>
                                                                Dalam perbaikan
                                                            </small>
                                                        )}
                                                    </td>

                                                    <td>
                                                        <div className="branch-action-buttons">
                                                            <button
                                                                type="button"
                                                                className="branch-edit-button"
                                                                onClick={() => void handleViewRoomDetail(room)}
                                                            >
                                                                Detail
                                                            </button>

                                                            <Link
                                                                to={`/owner/rooms/${encodeURIComponent(room.room_no)}/photos?branch=${encodeURIComponent(room.branch_code)}`}
                                                                className="branch-edit-button"
                                                                style={{
                                                                    textDecoration: 'none',
                                                                    display: 'inline-flex',
                                                                    alignItems: 'center',
                                                                }}
                                                            >
                                                                Kelola Foto
                                                            </Link>

                                                            <button
                                                                type="button"
                                                                className="branch-edit-button"
                                                                onClick={() =>
                                                                    setSelectedHistoryRoom({
                                                                        room_no: room.room_no,
                                                                        branch_code: room.branch_code,
                                                                    })
                                                                }                                                            >
                                                                Riwayat Harga
                                                            </button>

                                                            <button
                                                                type="button"
                                                                className="branch-edit-button"
                                                                onClick={() => handleEditRoom(room)}
                                                            >
                                                                Edit
                                                            </button>

                                                            {isSuperAdmin && (
                                                            <button
                                                                    type="button"
                                                                    className="branch-delete-button"
                                                                    onClick={() =>
                                                                        handleDeleteRoom(
                                                                            room.room_no,
                                                                            room.branch_code
                                                                        )
                                                                    }
                                                                >
                                                                    Hapus
                                                                </button>
                                                            )}
                                                        </div>
                                                    </td>
                                                </tr>
                                            ))
                                        )}
                                    </tbody>
                                </table>
                            </div>

                            {selectedHistoryRoom && (
                                <div
                                    id="room-price-history-panel"
                                    className="branch-history-wrapper"
                                >                                    <div className="branch-form-heading">
                                        <h3>Riwayat Perubahan Harga</h3>
                                        <p>
                                            Kamar {selectedHistoryRoom.room_no} — {
                                                branches.find(
                                                    (branch) =>
                                                        branch.branch_code === selectedHistoryRoom.branch_code
                                                )?.name
                                            }
                                        </p>
                                    </div>

                                    <div className="branch-table-wrapper">
                                        <table className="branch-table">
                                            <thead>
                                                <tr>
                                                    <th>No.</th>
                                                    <th>Harga Lama</th>
                                                    <th>Harga Baru</th>
                                                    <th>Waktu Perubahan</th>
                                                </tr>
                                            </thead>

                                            <tbody>
                                                {isLoadingPriceHistory ? (
                                                    <tr>
                                                        <td colSpan={4} className="branch-empty">
                                                            Memuat riwayat perubahan harga...
                                                        </td>
                                                    </tr>
                                                ) : priceHistoryError ? (
                                                    <tr>
                                                        <td colSpan={4} className="branch-empty">
                                                            Gagal memuat riwayat: {priceHistoryError}
                                                        </td>
                                                    </tr>
                                                ) : priceHistory.filter(
                                                    (history) =>
                                                        history.room_no === selectedHistoryRoom.room_no &&
                                                        history.branch_code === selectedHistoryRoom.branch_code
                                                ).length === 0 ? (
                                                    <tr>
                                                        <td colSpan={4} className="branch-empty">
                                                            Belum ada riwayat perubahan harga.
                                                        </td>
                                                    </tr>
                                                ) : (
                                                    priceHistory
                                                        .filter(
                                                            (history) =>
                                                                history.room_no === selectedHistoryRoom.room_no &&
                                                                history.branch_code === selectedHistoryRoom.branch_code
                                                        )
                                                        .map((history) => (
                                                            <tr key={history.price_history_id}>
                                                                <td>
                                                                    {priceHistory.indexOf(history) + 1}
                                                                </td>
                                                                <td>
                                                                    Rp {history.old_price.toLocaleString('id-ID')}
                                                                </td>
                                                                <td>
                                                                    Rp {history.new_price.toLocaleString('id-ID')}
                                                                </td>
                                                                <td>
                                                                    {new Date(history.changed_at).toLocaleString('id-ID')}
                                                                </td>
                                                            </tr>
                                                        ))
                                                )}
                                            </tbody>
                                        </table>
                                    </div>

                                    <div className="branch-form-actions">
                                        <button
                                            type="button"
                                            className="branch-cancel-button"
                                            onClick={() => setSelectedHistoryRoom(null)}
                                        >
                                            Tutup
                                        </button>
                                    </div>
                                </div>
                            )}
                        </div>
                    )}
                </div>
            </div>

            {detailType && (
                <div
                    onClick={closeDetail}
                    style={{
                        position: 'fixed',
                        inset: 0,
                        zIndex: 9999,
                        background: 'rgba(0,0,0,0.45)',
                        display: 'flex',
                        justifyContent: 'center',
                        alignItems: 'center',
                        padding: '20px',
                    }}
                >
                    <div
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="master-detail-title"
                        onClick={(event) => event.stopPropagation()}
                        style={{
                            background: '#fff',
                            color: '#1f2937',
                            borderRadius: '14px',
                            padding: '24px',
                            width: '100%',
                            maxWidth: '520px',
                            maxHeight: '85vh',
                            overflowY: 'auto',
                        }}
                    >
                        <div className="branch-form-heading">
                            <h3 id="master-detail-title">
                                {detailType === 'branch'
                                    ? 'Detail Cabang'
                                    : 'Detail Kamar'}
                            </h3>

                        </div>

                        {isLoadingDetail ? (
                            <p>Memuat detail...</p>
                        ) : detailError ? (
                            <p role="alert" style={{ color: '#dc2626' }}>
                                {detailError}
                            </p>
                        ) : detailType === 'branch' && branchDetail ? (
                            <div className="branch-form-grid">
                                <div>
                                    <strong>Kode Cabang</strong>
                                    <p>{branchDetail.BranchCode}</p>
                                </div>
                                <div>
                                    <strong>Nama Cabang</strong>
                                    <p>{branchDetail.Name}</p>
                                </div>
                                <div>
                                    <strong>Alamat</strong>
                                    <p>{branchDetail.Address}</p>
                                </div>
                                <div>
                                    <strong>Jenis Kost</strong>
                                    <p>{branchDetail.BoardingType}</p>
                                </div>
                                <div>
                                    <strong>Branch ID</strong>
                                    <p>{branchDetail.BranchId}</p>
                                </div>
                            </div>
                        ) : detailType === 'room' && roomDetail ? (
                            <div className="branch-form-grid">
                                <div>
                                    <strong>Nomor Kamar</strong>
                                    <p>{roomDetail.RoomNo}</p>
                                </div>
                                <div>
                                    <strong>Cabang</strong>
                                    <p>{roomDetail.BranchName}</p>
                                </div>
                                <div>
                                    <strong>Jenis Kost</strong>
                                    <p>{roomDetail.BoardingType}</p>
                                </div>
                                <div>
                                    <strong>Tipe Kamar</strong>
                                    <p>{roomDetail.RoomType}</p>
                                </div>
                                <div>
                                    <strong>Luas Kamar</strong>
                                    <p>{roomDetail.Area} m²</p>
                                </div>
                                <div>
                                    <strong>Harga Sewa</strong>
                                    <p>
                                        Rp {Number(roomDetail.RentPrice).toLocaleString('id-ID')}
                                    </p>
                                </div>
                                <div>
                                    <strong>Status Hunian</strong>
                                    <p>{roomDetail.OccupancyStatus}</p>
                                </div>
                                <div>
                                    <strong>Room ID</strong>
                                    <p>{roomDetail.RoomId}</p>
                                </div>
                            </div>
                        ) : (
                            <p>Data detail tidak tersedia.</p>
                        )}

                        <div className="branch-form-actions">
                            <button
                                type="button"
                                className="branch-cancel-button"
                                onClick={closeDetail}
                            >
                                Tutup
                            </button>
                        </div>
                    </div>
                </div>
            )}

        </OwnerLayout >
    )
}

export default BranchesPage
