
import { useEffect, useState } from 'react'
import { NavLink, useLocation, useNavigate } from 'react-router-dom'
import { LogOut } from 'lucide-react'

import logo from '../assets/aprilia-kost-logo.png'

import {
    getCurrentResident,
    getResidentAuthSession,
    getBranches,
    clearResidentSession,
    clearResidentAuthSession,
} from '../utils/kost-storage'
import { logoutUser } from '../services/auth'
import {
    getResidentContactInfoApi,
    toWhatsAppLink,
} from '../services/resident-portal'
import { clearAccessToken, getAccessToken } from '../services/api'

function ResidentLayout({ children }: { children: React.ReactNode }) {
    const resident = getCurrentResident()
    const authResident = getResidentAuthSession()
    const branches = getBranches()
    const location = useLocation()
    const navigate = useNavigate()
    const isAuthenticated = Boolean(authResident && getAccessToken())

    useEffect(() => {
        if (!isAuthenticated) {
            navigate('/login', { replace: true })
        }
    }, [isAuthenticated, navigate])

    const residentName = authResident?.fullName || resident?.name || 'Penghuni'
    const roomNumber = authResident?.roomNo || resident?.room_no || '-'

    const branchName =
        authResident?.branchName ||
        branches.find(
            (branch) =>
                branch.branch_code === resident?.branch_code,
        )?.name || resident?.branch_code || '-'

    // Kontak pengelola dari Pengaturan Sistem cabang penghuni (data terbaru tiap halaman dibuka).
    const [ownerWhatsApp, setOwnerWhatsApp] = useState<string | null>(null)

    useEffect(() => {
        if (!isAuthenticated) return
        let active = true

        getResidentContactInfoApi()
            .then((data) => {
                if (active) setOwnerWhatsApp(data.ownerWhatsApp)
            })
            .catch((error) => {
                console.error('Gagal memuat kontak pengelola:', error)
            })

        return () => {
            active = false
        }
    }, [isAuthenticated])

    const contactLink = toWhatsAppLink(
        ownerWhatsApp,
        `Halo Admin Aprilia Kost, saya ${residentName} (kamar ${roomNumber}) membutuhkan bantuan.`,
    )

    const initials = residentName
        .split(' ')
        .filter(Boolean)
        .slice(0, 2)
        .map((word) => word[0].toUpperCase())
        .join('')

    const isPaymentPage =
        location.pathname === '/resident/payment' ||
        location.pathname === '/resident/payment/proof'

    const isBillingPage =
        location.pathname === '/resident/portal'

    const isFacilityPage =
        location.pathname === '/resident/room-info' ||
        location.pathname === '/resident/facilities' ||
        location.pathname === '/resident/complaints'

    const isRulesPage =
        location.pathname === '/resident/regulations'

    const handleLogout = async () => {
        try {
            await logoutUser()
        } catch (error) {
            console.error('Logout penghuni di server gagal:', error)
        } finally {
            clearAccessToken()
            clearResidentAuthSession()
            clearResidentSession()
            navigate('/login', { replace: true })
        }
    }

    if (!isAuthenticated) {
        return null
    }

    return (
        <div className="resident-layout">
            <header className="resident-header">
                <div className="resident-header-brand">
                    <img
                        src={logo}
                        alt="Aprilia Kost"
                        className="resident-logo"
                    />

                    <span className="resident-brand-title">
                        Portal Penghuni
                    </span>
                </div>

                <nav className="resident-navigation">
                    <NavLink
                        to="/resident/payment"
                        className={() =>
                            `resident-nav-link ${isPaymentPage
                                ? 'active'
                                : ''
                            }`
                        }
                    >
                        Pembayaran Sewa
                    </NavLink>

                    <NavLink
                        to="/resident/portal"
                        end
                        className={() =>
                            `resident-nav-link ${isBillingPage
                                ? 'active'
                                : ''
                            }`
                        }
                    >
                        Tagihan Saya
                    </NavLink>

                    <NavLink
                        to="/resident/room-info"
                        className={() =>
                            `resident-nav-link ${isFacilityPage ? 'active' : ''
                            }`
                        }
                    >
                        Fasilitas & Servis
                    </NavLink>

                    <NavLink
                        to="/resident/regulations"
                        className={() =>
                            `resident-nav-link ${isRulesPage ? 'active' : ''
                            }`
                        }
                    >
                        Peraturan & Pelanggaran
                    </NavLink>
                </nav>

                <div className="resident-header-profile">
                    <div className="resident-profile-info">
                        <span className="resident-profile-name">
                            {residentName}
                        </span>

                        <span className="resident-profile-room">
                            Kamar {roomNumber} • Cabang {branchName}
                        </span>
                    </div>

                    <div className="resident-avatar">
                        {initials || 'P'}
                    </div>

                    <button
                        type="button"
                        className="resident-header-logout"
                        onClick={handleLogout}
                        title="Keluar"
                        aria-label="Keluar dari portal penghuni"
                    >
                        <LogOut size={17} />
                    </button>
                </div>
            </header>

            <main className="resident-main">
                {children}
            </main>

            <footer className="resident-footer">
                <div className="resident-footer-brand">
                    <img src={logo} alt="Aprilia Kost" />
                    <strong>
                        Aprilia Kost {branchName}
                    </strong>
                </div>

                <span className="resident-footer-copyright">
                    © {new Date().getFullYear()}. Seluruh hak cipta dilindungi.
                </span>

                <div className="resident-footer-links">
                    {contactLink ? (
                        <a href={contactLink} target="_blank" rel="noopener noreferrer">Kontak Pengelola</a>
                    ) : (
                        <span title="Nomor WhatsApp pengelola belum diatur">Kontak Pengelola</span>
                    )}
                    <span>•</span>
                    <NavLink to="/resident/regulations">Tata Tertib Kost</NavLink>
                    <span>•</span>
                    {contactLink ? (
                        <a href={contactLink} target="_blank" rel="noopener noreferrer">Pusat Bantuan</a>
                    ) : (
                        <span title="Nomor WhatsApp pengelola belum diatur">Pusat Bantuan</span>
                    )}
                </div>
            </footer>
        </div>
    )
}

export default ResidentLayout
