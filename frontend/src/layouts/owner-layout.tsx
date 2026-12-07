import { useEffect, useState, type ReactNode } from 'react'
import { NavLink, useNavigate } from 'react-router-dom'
import {
    LayoutDashboard,
    Building2,
    Users,
    CalendarDays,
    Wrench,
    MessageSquare,
    BadgeCheck,
    Receipt,
    ClipboardList,
    RefreshCw,
    Wallet,
    ChartNoAxesCombined,
    Settings,
    ShieldCheck,
    Scale,
    AlertTriangle,
    UserCog,
    UserRound,
    LogOut,
    ChevronDown,
    Check,
    Menu,
    X,
} from 'lucide-react'
import logo from '../assets/aprilia-kost-logo.png'

import {
    clearOwnerSession,
    getOwnerSession,
    isOwnerLoggedOut,
} from '../utils/kost-storage'

import {
    getBranchesApi,
    type BranchApi,
} from '../services/branches'

import { logoutUser } from '../services/auth'
import { UNAUTHORIZED_EVENT, clearAccessToken, getAccessToken } from '../services/api'
import { ROLE_LABEL } from '../constants/roles'

interface OwnerLayoutProps {
    children: ReactNode
}

type BranchSelectorPlacement = 'sidebar' | 'topbar'

const ACTIVE_BRANCH_KEY = 'aprilia_kost_active_branch'
const ALL_BRANCHES = 'ALL'

const ownerMenus = [
    {
        title: 'OPERASIONAL',
        items: [
            { label: 'Dashboard', path: '/owner/dashboard', icon: LayoutDashboard },
            { label: 'Cabang & Kamar', path: '/owner/branches', icon: Building2 },
            { label: 'Data Penghuni', path: '/owner/residents', icon: Users },
            { label: 'Booking & DP', path: '/owner/bookings', icon: CalendarDays },
            { label: 'Fasilitas & Servis', path: '/owner/facilities', icon: Wrench },
            { label: 'Keluhan Penghuni', path: '/owner/complaints', icon: MessageSquare },
        ],
    },
    {
        title: 'FINANSIAL & KONTROL',
        items: [
            { label: 'Verifikasi Pembayaran', path: '/owner/payments/verification', icon: BadgeCheck },
            { label: 'Kuitansi', path: '/owner/receipts', icon: Receipt },
            { label: 'Daftar Tunggakan', path: '/owner/arrears', icon: ClipboardList },
            { label: 'Kelanjutan Sewa', path: '/owner/continuations', icon: RefreshCw },
            { label: 'Pengeluaran', path: '/owner/expenses', icon: Wallet },
            { label: 'Laporan Keuangan', path: '/owner/reports/finance', icon: ChartNoAxesCombined },
        ],
    },

    {
        title: 'PREFERENSI',
        items: [
            { label: 'Peraturan Kost', path: '/owner/regulations', icon: Scale },
            { label: 'Pelanggaran & Denda', path: '/owner/violations', icon: AlertTriangle },
            { label: 'Pengaturan Sistem', path: '/owner/settings', icon: Settings },
            { label: `Manajemen ${ROLE_LABEL.owner}`, path: '/owner/owners', icon: UserCog, superAdminOnly: true },
            { label: 'Keamanan & Aktivitas', path: '/owner/security-activity', icon: ShieldCheck, superAdminOnly: true },
        ],
    },

]

// Membersihkan seluruh data autentikasi Super Admin / Admin di browser.
function clearOwnerAuth() {
    clearAccessToken()
    clearOwnerSession()
}

function isOwnerAuthenticated(): boolean {
    return (
        getOwnerSession() !== null &&
        !isOwnerLoggedOut() &&
        getAccessToken() !== null
    )
}

function OwnerLayout({ children }: OwnerLayoutProps) {
    const navigate = useNavigate()
    const ownerSession = getOwnerSession()
    const isAuthenticated = isOwnerAuthenticated()
    const isSuperAdmin = ownerSession?.role === 'super_admin'
    const roleLabel = isSuperAdmin ? ROLE_LABEL.super_admin : ROLE_LABEL.owner
    const [branches, setBranches] = useState<BranchApi[]>([])
    const [loggingOut, setLoggingOut] = useState(false)
    const [mobileNavOpen, setMobileNavOpen] = useState(false)


    const [activeBranch, setActiveBranch] = useState(() => {
        return localStorage.getItem(ACTIVE_BRANCH_KEY) || ALL_BRANCHES
    })

    const [branchDropdownOpen, setBranchDropdownOpen] =
        useState<BranchSelectorPlacement | null>(null)

    useEffect(() => {
        if (!isAuthenticated) {
            navigate('/login', { replace: true })
        }
    }, [isAuthenticated, navigate])

    // Halaman yang dipulihkan dari cache Back/Forward browser setelah logout
    // tidak boleh tetap tampil: periksa ulang sesi dan arahkan ke login.
    useEffect(() => {
        const handlePageShow = () => {
            if (!isOwnerAuthenticated()) {
                window.location.replace('/login')
            }
        }

        window.addEventListener('pageshow', handlePageShow)
        window.addEventListener('popstate', handlePageShow)

        return () => {
            window.removeEventListener('pageshow', handlePageShow)
            window.removeEventListener('popstate', handlePageShow)
        }
    }, [])

    // Token ditolak server (dicabut/kedaluwarsa): akhiri sesi lokal dan ke login.
    useEffect(() => {
        const handleUnauthorized = () => {
            clearOwnerAuth()
            navigate('/login', { replace: true })
        }

        window.addEventListener(UNAUTHORIZED_EVENT, handleUnauthorized)

        return () => {
            window.removeEventListener(UNAUTHORIZED_EVENT, handleUnauthorized)
        }
    }, [navigate])

    // Tutup menu mobile dengan tombol Escape.
    useEffect(() => {
        if (!mobileNavOpen) return

        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                setMobileNavOpen(false)
            }
        }

        window.addEventListener('keydown', handleKeyDown)

        return () => {
            window.removeEventListener('keydown', handleKeyDown)
        }
    }, [mobileNavOpen])

    useEffect(() => {
        if (!isAuthenticated) return

        let cancelled = false

        getBranchesApi()
            .then((data) => {
                if (!cancelled) {
                    setBranches(data)

                    // Kembalikan ke "Semua Cabang" bila cabang tersimpan sudah tidak ada.
                    const storedBranch =
                        localStorage.getItem(ACTIVE_BRANCH_KEY) || ALL_BRANCHES
                    if (
                        storedBranch !== ALL_BRANCHES &&
                        !data.some((branch) => branch.BranchCode === storedBranch)
                    ) {
                        setActiveBranch(ALL_BRANCHES)
                        localStorage.setItem(ACTIVE_BRANCH_KEY, ALL_BRANCHES)
                    }
                }
            })
            .catch((error) => {
                console.error('Gagal memuat daftar cabang:', error)
            })

        return () => {
            cancelled = true
        }
    }, [isAuthenticated])

    const selectedBranch = branches.find(
        (branch) => branch.BranchCode === activeBranch,
    )

    const selectBranch = (branchCode: string) => {
        setActiveBranch(branchCode)
        localStorage.setItem(ACTIVE_BRANCH_KEY, branchCode)
        setBranchDropdownOpen(null)

        window.dispatchEvent(
            new CustomEvent('aprilia-kost-branch-change', {
                detail: { branchCode },
            }),
        )
    }

    const toggleBranchDropdown = (placement: BranchSelectorPlacement) => {
        setBranchDropdownOpen((previous) =>
            previous === placement ? null : placement,
        )
    }

    const handleLogout = () => {
        if (loggingOut) return
        setLoggingOut(true)

        // Simpan token untuk mencabut sesi di server, lalu bersihkan sesi lokal
        // lebih dulu supaya logout tetap berhasil walau server lambat/gagal.
        const token = getAccessToken()
        clearOwnerAuth()
        setMobileNavOpen(false)

        if (token) {
            logoutUser(token).catch((error) => {
                console.error('Logout di server gagal:', error)
            })
        }

        navigate('/login', { replace: true })
    }

    const renderBranchSelector = (placement: BranchSelectorPlacement) => {
        const isOpen = branchDropdownOpen === placement

        return (
            <div style={{ position: 'relative' }}>
                <button
                    type="button"
                    className="branch-selector"
                    onClick={() => toggleBranchDropdown(placement)}
                    aria-expanded={isOpen}
                    aria-haspopup="listbox"
                >
                    <span>
                        {selectedBranch?.Name || 'Semua Cabang'}
                    </span>

                    <ChevronDown
                        size={16}
                        style={{
                            transform: isOpen
                                ? 'rotate(180deg)'
                                : 'rotate(0deg)',
                            transition: 'transform 0.2s ease',
                        }}
                    />
                </button>

                {isOpen && (
                    <>
                        <div
                            onClick={() => setBranchDropdownOpen(null)}
                            style={{
                                position: 'fixed',
                                inset: 0,
                                zIndex: 99,
                            }}
                        />

                        <div
                            role="listbox"
                            aria-label="Pilih cabang"
                            style={{
                                position: 'absolute',
                                top: 'calc(100% + 8px)',
                                left: 0,
                                right: 0,
                                zIndex: 100,
                                background: '#FFFFFF',
                                border: '1px solid #E8D9E8',
                                borderRadius: '10px',
                                padding: '6px',
                                boxShadow: '0 8px 24px rgba(80, 45, 80, 0.12)',
                                maxHeight: '240px',
                                overflowY: 'auto',
                            }}
                        >
                            <button
                                type="button"
                                role="option"
                                aria-selected={activeBranch === ALL_BRANCHES}
                                onClick={() => selectBranch(ALL_BRANCHES)}
                                style={{
                                    width: '100%',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'space-between',
                                    padding: '10px',
                                    border: 'none',
                                    borderRadius: '7px',
                                    background: activeBranch === ALL_BRANCHES
                                        ? '#F3EAF3'
                                        : 'transparent',
                                    color: '#8A5F8A',
                                    fontSize: '13px',
                                    fontWeight: activeBranch === ALL_BRANCHES
                                        ? 600
                                        : 400,
                                    cursor: 'pointer',
                                    textAlign: 'left',
                                }}
                            >
                                Semua Cabang
                                {activeBranch === ALL_BRANCHES && (
                                    <Check size={16} />
                                )}
                            </button>

                            {branches.map((branch) => {
                                const isSelected =
                                    activeBranch === branch.BranchCode

                                return (
                                    <button
                                        key={branch.BranchCode}
                                        type="button"
                                        role="option"
                                        aria-selected={isSelected}
                                        onClick={() =>
                                            selectBranch(branch.BranchCode)
                                        }
                                        style={{
                                            width: '100%',
                                            display: 'flex',
                                            alignItems: 'center',
                                            justifyContent: 'space-between',
                                            padding: '10px',
                                            border: 'none',
                                            borderRadius: '7px',
                                            background: isSelected
                                                ? '#F3EAF3'
                                                : 'transparent',
                                            color: '#8A5F8A',
                                            fontSize: '13px',
                                            fontWeight: isSelected ? 600 : 400,
                                            cursor: 'pointer',
                                            textAlign: 'left',
                                        }}
                                    >
                                        <span>{branch.Name}</span>
                                        {isSelected && <Check size={16} />}
                                    </button>
                                )
                            })}

                            {branches.length === 0 && (
                                <p
                                    style={{
                                        padding: '10px',
                                        margin: 0,
                                        color: '#999',
                                        fontSize: '12px',
                                        textAlign: 'center',
                                    }}
                                >
                                    Belum ada cabang
                                </p>
                            )}
                        </div>
                    </>
                )}
            </div>
        )
    }

    if (!isAuthenticated) {
        return null
    }
    return (
        <div className={mobileNavOpen ? 'owner-layout mobile-nav-open' : 'owner-layout'}>
            {mobileNavOpen && (
                <div
                    className="owner-mobile-backdrop"
                    onClick={() => setMobileNavOpen(false)}
                    aria-hidden="true"
                />
            )}

            <aside className="owner-sidebar" id="owner-sidebar-navigation">
                <div className="owner-sidebar-logo">
                    <img src={logo} alt="Aprilia Kost" />

                    <button
                        type="button"
                        className="owner-mobile-close"
                        onClick={() => setMobileNavOpen(false)}
                        aria-label="Tutup menu navigasi"
                    >
                        <X size={20} />
                    </button>
                </div>

                <div className="owner-branch">
                    <label>Cabang Aktif</label>

                    {renderBranchSelector('sidebar')}
                </div>

                <nav className="owner-navigation">
                    {ownerMenus.map((group) => (
                        <div className="owner-menu-group" key={group.title}>
                            <p className="owner-menu-title">{group.title}</p>

                            {group.items.filter(item =>
                                !('superAdminOnly' in item && item.superAdminOnly && !isSuperAdmin)
                            ).map((item) => {
                                const Icon = item.icon

                                return (
                                    <NavLink
                                        key={item.path}
                                        to={item.path}
                                        onClick={() => setMobileNavOpen(false)}
                                        className={({ isActive }) =>
                                            isActive
                                                ? 'owner-menu-item active'
                                                : 'owner-menu-item'
                                        }
                                    >
                                        <Icon size={18} />
                                        <span>{item.label}</span>
                                    </NavLink>
                                )
                            })}
                        </div>
                    ))}
                </nav>

                <div className="owner-sidebar-profile">
                    <div className="owner-avatar">
                        <UserRound size={19} />
                    </div>

                    <div className="owner-profile-info">
                        <strong>{ownerSession?.username ?? '-'}</strong>
                        <span>{roleLabel}</span>
                    </div>

                    <button
                        type="button"
                        className="owner-logout"
                        onClick={handleLogout}
                        disabled={loggingOut}
                        title="Keluar"
                        aria-label="Keluar"
                    >
                        <LogOut size={19} />
                    </button>
                </div>
            </aside>

            <div className="owner-main">
                <header className="owner-topbar">
                    <div className="owner-topbar-row">
                        <div className="owner-topbar-left">
                            <button
                                type="button"
                                className="owner-hamburger"
                                onClick={() => setMobileNavOpen((previous) => !previous)}
                                aria-label={mobileNavOpen ? 'Tutup menu navigasi' : 'Buka menu navigasi'}
                                aria-expanded={mobileNavOpen}
                                aria-controls="owner-sidebar-navigation"
                            >
                                {mobileNavOpen ? <X size={22} /> : <Menu size={22} />}
                            </button>

                            <img
                                src={logo}
                                alt="Aprilia Kost"
                                className="owner-topbar-logo"
                            />
                        </div>

                        <div className="owner-topbar-right">
                            <div className="owner-topbar-profile">
                                <span className="owner-role-badge">{roleLabel}</span>

                                <div className="owner-avatar">
                                    <UserRound size={19} />
                                </div>

                                <div className="owner-topbar-name">
                                    <strong>Hi, {ownerSession?.username ?? '-'}</strong>
                                </div>

                                <button
                                    type="button"
                                    className="owner-topbar-logout"
                                    onClick={handleLogout}
                                    disabled={loggingOut}
                                    title="Keluar"
                                    aria-label="Keluar"
                                >
                                    <LogOut size={18} />
                                </button>
                            </div>
                        </div>
                    </div>

                    <div className="owner-topbar-branch">
                        <label>Cabang Aktif</label>
                        {renderBranchSelector('topbar')}
                    </div>
                </header>

                <main className="owner-content">
                    {children}
                </main>
            </div>
        </div>
    )
}

export default OwnerLayout
