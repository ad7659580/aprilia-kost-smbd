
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
    Search,
    UserRound,
    LogOut,
    ChevronDown,
    Check,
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
import { clearAccessToken, getAccessToken } from '../services/api'
import { ROLE_LABEL } from '../constants/roles'

interface OwnerLayoutProps {
    children: ReactNode
}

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

function OwnerLayout({ children }: OwnerLayoutProps) {
    const navigate = useNavigate()
    const ownerSession = getOwnerSession()
    const loggedOut = isOwnerLoggedOut()
    const accessToken = getAccessToken()
    const isAuthenticated = ownerSession !== null && !loggedOut && accessToken !== null
    const isSuperAdmin = ownerSession?.role === 'super_admin'
    const [branches, setBranches] = useState<BranchApi[]>([])
    const [branchesLoaded, setBranchesLoaded] = useState(false)


    const [activeBranch, setActiveBranch] = useState(() => {
        return localStorage.getItem(ACTIVE_BRANCH_KEY) || ALL_BRANCHES
    })

    const [branchDropdownOpen, setBranchDropdownOpen] = useState(false)

    useEffect(() => {
        if (!isAuthenticated) {
            navigate('/login', { replace: true })
        }
    }, [isAuthenticated, navigate])
    useEffect(() => {
        const validBranch = branches.some(
            (branch) => branch.BranchCode === activeBranch,
        )

        if (activeBranch !== ALL_BRANCHES && !validBranch) {
            setActiveBranch(ALL_BRANCHES)
            localStorage.setItem(ACTIVE_BRANCH_KEY, ALL_BRANCHES)
        }

        if (
            branchesLoaded &&
            activeBranch !== ALL_BRANCHES &&
            !validBranch
        ) {
            setActiveBranch(ALL_BRANCHES)
            localStorage.setItem(ACTIVE_BRANCH_KEY, ALL_BRANCHES)
        }
    }, [branches, activeBranch])
    useEffect(() => {
        if (!isAuthenticated) return

        let cancelled = false

        getBranchesApi()
            .then((data) => {
                if (!cancelled) {
                    setBranches(data)
                    setBranchesLoaded(true)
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
        setBranchDropdownOpen(false)

        window.dispatchEvent(
            new CustomEvent('aprilia-kost-branch-change', {
                detail: { branchCode },
            }),
        )
    }

    const toggleBranchDropdown = () => {
        setBranchDropdownOpen((previous) => !previous)
    }

    const handleLogout = async () => {
        try {
            await logoutUser()
        } catch (error) {
            console.error('Logout pemilik di server gagal:', error)
        } finally {
            clearAccessToken()
            clearOwnerSession()
            navigate('/login', { replace: true })
        }
    }

    if (!isAuthenticated) {
        return null
    }
    return (
        <div className="owner-layout">
            <aside className="owner-sidebar">
                <div className="owner-sidebar-logo">
                    <img src={logo} alt="Aprilia Kost" />
                </div>

                <div className="owner-branch">
                    <label>Cabang Aktif</label>

                    <div style={{ position: 'relative' }}>
                        <button
                            type="button"
                            className="branch-selector"
                            onClick={toggleBranchDropdown}
                            aria-expanded={branchDropdownOpen}
                            aria-haspopup="listbox"
                        >
                            <span>
                                {selectedBranch?.Name || 'Semua Cabang'}
                            </span>

                            <ChevronDown
                                size={16}
                                style={{
                                    transform: branchDropdownOpen
                                        ? 'rotate(180deg)'
                                        : 'rotate(0deg)',
                                    transition: 'transform 0.2s ease',
                                }}
                            />
                        </button>

                        {branchDropdownOpen && (
                            <>
                                <div
                                    onClick={() => setBranchDropdownOpen(false)}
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
                        <span>{isSuperAdmin ? ROLE_LABEL.super_admin : ROLE_LABEL.owner}</span>
                    </div>

                    <button
                        type="button"
                        className="owner-logout"
                        onClick={handleLogout}
                        title="Keluar"
                        aria-label="Keluar"
                    >
                        <LogOut size={19} />
                    </button>
                </div>
            </aside>

            <div className="owner-main">
                <header className="owner-topbar">
                    <div className="owner-search">
                        <Search size={19} />
                        <input
                            type="text"
                            placeholder="Cari penghuni, nomor kamar, tagihan..."
                        />
                    </div>

                    <div className="owner-topbar-right">
                        <div className="owner-topbar-profile">
                            <div>
                                <strong>Hi, {ownerSession?.username ?? '-'}</strong>
                                <span>{isSuperAdmin ? ROLE_LABEL.super_admin : ROLE_LABEL.owner}</span>
                            </div>

                            <div className="owner-avatar">
                                <UserRound size={19} />
                            </div>
                        </div>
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
