
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { LogIn } from 'lucide-react'

import logo from '../assets/aprilia-kost-logo.png'

function PublicLayout({ children }: { children: ReactNode }) {
    return (
        <div className="public-layout">
            <header className="public-header">
                <Link
                    to="/kamar"
                    className="public-header-brand"
                    aria-label="Aprilia Kost"
                >
                    <img
                        src={logo}
                        alt="Aprilia Kost"
                    />
                </Link>

                <div className="public-header-title">
                    Katalog Kamar
                </div>

                <Link
                    to="/login"
                    className="public-login-btn"
                >
                    <LogIn size={15} />
                    Masuk
                </Link>
            </header>

            <main className="public-main">
                {children}
            </main>

            <footer className="public-footer">
                <div className="public-footer-left">
                    <img
                        src={logo}
                        alt="Aprilia Kost"
                    />

                    <span className="public-footer-divider" />

                    <span>
                        © {new Date().getFullYear()} Aprilia Kost Living.
                        Seluruh hak cipta dilindungi.
                    </span>
                </div>

                <nav className="public-footer-links">
                    <Link to="/kamar#tentang-kami">
                        Tentang Kami
                    </Link>

                    <Link to="/kamar#kontak-pengelola">
                        Kontak Pengelola
                    </Link>

                    <Link to="/kamar#tata-tertib">
                        Tata Tertib Kost
                    </Link>
                </nav>
            </footer>
        </div>
    )
}

export default PublicLayout
