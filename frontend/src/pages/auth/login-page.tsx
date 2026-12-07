
import { useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import AuthLayout from '../../layouts/auth-layout'
import { loginSuperAdmin, loginOwner, loginResident } from '../../services/auth'
import { saveAccessToken } from '../../services/api'
import { ROLE_LABEL } from '../../constants/roles'
import logo from '../../assets/aprilia-kost-logo.png'
import {
    clearOwnerSession,
    clearResidentAuthSession,
    clearResidentSession,
    saveOwnerSession,
    saveResidentAuthSession,
} from '../../utils/kost-storage'

type LoginRole = 'super_admin' | 'owner' | 'resident'

function EyeIcon({ visible }: { visible: boolean }) {
    return (
        <svg
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
        >
            {visible ? (
                <>
                    <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7Z" />
                    <circle cx="12" cy="12" r="3" />
                </>
            ) : (
                <>
                    <path d="m3 3 18 18" />
                    <path d="M10.6 5.1A10.8 10.8 0 0 1 12 5c6.4 0 10 7 10 7a16 16 0 0 1-3 3.8" />
                    <path d="M6.2 6.2C3.5 8 2 12 2 12s3.6 7 10 7c1.2 0 2.3-.3 3.3-.7" />
                </>
            )}
        </svg>
    )
}

function LoginPage() {
    const navigate = useNavigate()

    const [role, setRole] = useState<LoginRole>('resident')

    const [showPassword, setShowPassword] = useState(false)
    const [showPin, setShowPin] = useState(false)

    const [username, setUsername] = useState('')
    const [password, setPassword] = useState('')

    const [roomNumber, setRoomNumber] = useState('')
    const [pin, setPin] = useState('')

    const [rememberSession, setRememberSession] = useState(false)
    const [message, setMessage] = useState('')
    const [isSubmitting, setIsSubmitting] = useState(false)
    // Penjaga sinkron agar double klik tidak mengirim dua request login.
    const submittingRef = useRef(false)

    function handleRoleChange(selectedRole: LoginRole) {
        setRole(selectedRole)
        setMessage('')
    }

    async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
        event.preventDefault()
        if (submittingRef.current) return
        submittingRef.current = true
        setIsSubmitting(true)
        try {
            await submitLogin()
        } finally {
            submittingRef.current = false
            setIsSubmitting(false)
        }
    }

    async function submitLogin() {
        setMessage('')

        if (role === 'super_admin') {
            try {
                const result = await loginSuperAdmin(
                    username.trim(),
                    password,
                )

                saveAccessToken(result.token, false)
                clearResidentAuthSession()
                clearResidentSession()

                saveOwnerSession(
                    result.user.username,
                    false,
                    'super_admin',
                )

                navigate('/owner/dashboard', { replace: true })
            } catch (error) {
                setMessage(
                    error instanceof Error
                        ? error.message
                        : 'Login super admin gagal. Silakan coba lagi.'
                )
            }

            return
        }

        if (role === 'owner') {
            try {
                const result = await loginOwner(
                    username.trim(),
                    password,
                )

                saveAccessToken(result.token, false)
                clearResidentAuthSession()
                clearResidentSession()

                saveOwnerSession(
                    result.user.username,
                    false,
                    'owner',
                )

                navigate('/owner/dashboard', { replace: true })
            } catch (error) {
                setMessage(
                    error instanceof Error
                        ? error.message
                        : 'Login pemilik gagal. Silakan coba lagi.'
                )
            }

            return
        }
        try {
            const result = await loginResident(roomNumber.trim(), pin)

            clearOwnerSession()
            clearResidentSession()
            saveAccessToken(result.token, rememberSession)
            saveResidentAuthSession(result.user, rememberSession)

            navigate('/resident/payment', { replace: true })
        } catch (error) {
            setMessage(
                error instanceof Error
                    ? error.message
                    : 'Login penghuni gagal. Silakan coba lagi.'
           )
        }
    }

    function handleForgotPin() {
        setMessage(
            'Untuk bantuan PIN, silakan hubungi admin kost.'
        )
    }

    return (
        <AuthLayout>
            <section className="login-page">
                <div className="login-container">

                    {/* PANEL KIRI */}
                    <aside className="login-welcome">
                        <div className="welcome-content">
                            <p>
                                <img
                                    src={logo}
                                    alt="Logo Aprilia Kost"
                                    className="welcome-logo"
                                />
                            </p>

                            <span className="welcome-label">
                                WELCOME TO
                            </span>

                            <h1>Aprilia Kost</h1>

                            <p>
                                Hunian nyaman untuk tempat beristirahat
                                dan memulai hari dengan lebih baik.
                            </p>
                        </div>

                        <p className="welcome-footer">
                            Your Comfort, Our Priority
                        </p>
                    </aside>

                    {/* PANEL KANAN */}
                    <div className="login-form-section">
                        <div className="login-form-wrapper">

                            <div className="login-heading">
                                <h2>Masuk ke Akun</h2>
                                <p>
                                    Silakan masuk untuk melanjutkan
                                    ke portal Aprilia Kost.
                                </p>
                            </div>

                            {/* PILIHAN ROLE */}
                            <div className="login-role-selector">
                                <button
                                    type="button"
                                    className={
                                        role === 'super_admin'
                                            ? 'role-option active'
                                            : 'role-option'
                                    }
                                    onClick={() => handleRoleChange('super_admin')}
                                >
                                    {ROLE_LABEL.super_admin}
                                </button>

                                <button
                                    type="button"
                                    className={
                                        role === 'owner'
                                            ? 'role-option active'
                                            : 'role-option'
                                    }
                                    onClick={() => handleRoleChange('owner')}
                                >
                                    {ROLE_LABEL.owner}
                                </button>

                                <button
                                    type="button"
                                    className={
                                        role === 'resident'
                                            ? 'role-option active'
                                            : 'role-option'
                                    }
                                    onClick={() => handleRoleChange('resident')}
                                >
                                    {ROLE_LABEL.resident}
                                </button>
                            </div>

                            <form
                                onSubmit={handleSubmit}
                                className="login-form"
                            >
                                {(role === 'super_admin' || role === 'owner') ? (
                                    <>
                                        <div className="form-group">
                                            <label htmlFor="username">
                                                Username
                                            </label>

                                            <input
                                                id="username"
                                                type="text"
                                                placeholder="Masukkan username"
                                                value={username}
                                                onChange={(event) =>
                                                    setUsername(event.target.value)
                                                }
                                                autoComplete="username"
                                                required
                                            />
                                        </div>

                                        <div className="form-group">
                                            <div className="login-label-row">
                                                <label htmlFor="password">
                                                    Password
                                                </label>
                                            </div>

                                            <div className="password-input-wrapper">
                                                <input
                                                    id="password"
                                                    type={
                                                        showPassword
                                                            ? 'text'
                                                            : 'password'
                                                    }
                                                    placeholder="Masukkan password"
                                                    value={password}
                                                    onChange={(event) =>
                                                        setPassword(event.target.value)
                                                    }
                                                    autoComplete="current-password"
                                                    required
                                                />

                                                <button
                                                    type="button"
                                                    className="password-toggle"
                                                    onClick={() =>
                                                        setShowPassword(!showPassword)
                                                    }
                                                    aria-label={
                                                        showPassword
                                                            ? 'Sembunyikan password'
                                                            : 'Tampilkan password'
                                                    }
                                                >
                                                    <EyeIcon visible={showPassword} />
                                                </button>
                                            </div>
                                        </div>
                                    </>
                                ) : (
                                    <>
                                        <div className="form-group">
                                            <label htmlFor="roomNumber">
                                                Nomor Kamar
                                            </label>

                                            <input
                                                id="roomNumber"
                                                type="text"
                                                placeholder="Masukkan nomor kamar"
                                                value={roomNumber}
                                                onChange={(event) =>
                                                    setRoomNumber(event.target.value)
                                                }
                                                autoComplete="off"
                                                required
                                            />

                                            <small>
                                                Masukkan nomor kamar sesuai
                                                yang terdaftar pada kartu sewa.
                                            </small>
                                        </div>

                                        <div className="form-group">
                                            <div className="login-label-row">
                                                <label htmlFor="pin">
                                                    PIN Penghuni
                                                </label>

                                                <button
                                                    type="button"
                                                    className="forgot-pin"
                                                    onClick={handleForgotPin}
                                                >
                                                    Lupa PIN?
                                                </button>
                                            </div>

                                            <div className="password-input-wrapper">
                                                <input
                                                    id="pin"
                                                    type={
                                                        showPin
                                                            ? 'text'
                                                            : 'password'
                                                    }
                                                    placeholder="Masukkan 6 digit PIN"
                                                    value={pin}
                                                    onChange={(event) =>
                                                        setPin(
                                                            event.target.value
                                                                .replace(/\D/g, '')
                                                                .slice(0, 6)
                                                        )
                                                    }
                                                    inputMode="numeric"
                                                    pattern="[0-9]{6}"
                                                    maxLength={6}
                                                    autoComplete="off"
                                                    required
                                                />

                                                <button
                                                    type="button"
                                                    className="password-toggle"
                                                    onClick={() =>
                                                        setShowPin(!showPin)
                                                    }
                                                    aria-label={
                                                        showPin
                                                            ? 'Sembunyikan PIN'
                                                            : 'Tampilkan PIN'
                                                    }
                                                >
                                                    <EyeIcon visible={showPin} />
                                                </button>
                                            </div>

                                            <small>
                                                Harus berupa 6 digit angka rahasia Anda.
                                            </small>
                                        </div>

                                        <label className="remember-session">
                                            <input
                                                type="checkbox"
                                                checked={rememberSession}
                                                onChange={(event) =>
                                                    setRememberSession(
                                                        event.target.checked
                                                    )
                                                }
                                            />

                                            <span>
                                                Ingat sesi kamar saya di perangkat ini
                                            </span>
                                        </label>
                                    </>
                                )}

                                {message && (
                                    <p
                                        className="login-message"
                                        role="status"
                                    >
                                        {message}
                                    </p>
                                )}

                                <button
                                    type="submit"
                                    className="login-submit"
                                    disabled={isSubmitting}
                                    aria-busy={isSubmitting}
                                >
                                    <span>{isSubmitting ? 'Memproses...' : 'Masuk'}</span>

                                    <svg
                                        width="19"
                                        height="19"
                                        viewBox="0 0 24 24"
                                        fill="none"
                                        stroke="currentColor"
                                        strokeWidth="2"
                                        strokeLinecap="round"
                                        strokeLinejoin="round"
                                        aria-hidden="true"
                                    >
                                        <path d="M5 12h14" />
                                        <path d="m12 5 7 7-7 7" />
                                    </svg>
                                </button>
                            </form>

                            <p className="login-bottom-text">
                                © 2025 Aprilia Kost. All rights reserved.
                            </p>
                        </div>
                    </div>
                </div>
            </section>
        </AuthLayout>
    )
}

export default LoginPage
