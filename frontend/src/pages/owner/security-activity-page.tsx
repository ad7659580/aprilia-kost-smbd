import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import {
    Activity,
    AlertTriangle,
    ChevronLeft,
    ChevronRight,
    ClipboardList,
    FilterX,
    RefreshCw,
    Search,
    ShieldCheck,
    Smartphone,
    X,
} from 'lucide-react'

import OwnerLayout from '../../layouts/owner-layout'
import { ApiError, clearAccessToken } from '../../services/api'
import { ROLE_LABEL, getRoleLabel } from '../../constants/roles'
import {
    getAuditLogsApi,
    type AuditActorType,
    type AuditLogApi,
    type AuditLogFilters,
    type AuditLogPageApi,
} from '../../services/audit-logs'
import {
    getAuthSessionsApi,
    revokeAuthSessionApi,
    type AuthSessionActorType,
    type AuthSessionApi,
    type AuthSessionFilters,
    type AuthSessionPageApi,
    type AuthSessionStatus,
} from '../../services/auth-sessions'
import { getOwnerSession } from '../../utils/kost-storage'

import './security-activity-page.css'

const PAGE_SIZE = 25

type TabKey = 'audit' | 'sessions'
type AuditDraft = {
    dateFrom: string
    dateTo: string
    actorType: '' | AuditActorType
    actorId: string
    eventType: string
    resourceType: string
    result: string
}
type SessionDraft = {
    dateFrom: string
    dateTo: string
    actorType: '' | AuthSessionActorType
    actorId: string
    status: '' | AuthSessionStatus
}

type Paginated<T> = {
    items: T[]
    page: number
    pageSize: number
    totalCount: number
    totalPages: number
}

const EMPTY_PAGE: Paginated<never> = {
    items: [],
    page: 1,
    pageSize: PAGE_SIZE,
    totalCount: 0,
    totalPages: 0,
}

const EMPTY_AUDIT_DRAFT: AuditDraft = {
    dateFrom: '',
    dateTo: '',
    actorType: '',
    actorId: '',
    eventType: '',
    resourceType: '',
    result: '',
}

const EMPTY_SESSION_DRAFT: SessionDraft = {
    dateFrom: '',
    dateTo: '',
    actorType: '',
    actorId: '',
    status: '',
}

const actorLabel = (value: string) => getRoleLabel(value)

const sessionStatusLabel = (value: AuthSessionStatus) => {
    switch (value) {
        case 'ACTIVE': return 'Aktif'
        case 'REVOKED': return 'Dicabut'
        case 'EXPIRED': return 'Kedaluwarsa'
        case 'IDLE_TIMEOUT': return 'Tidak aktif >30 menit'
        default: return value
    }
}

const resultClass = (value: string) => {
    const normalized = value.toUpperCase()
    if (normalized === 'SUCCESS' || normalized === 'SUCCEEDED') return 'is-success'
    if (normalized === 'FAILED' || normalized === 'FAILURE' || normalized === 'ERROR') return 'is-danger'
    return 'is-neutral'
}

const sessionClass = (value: AuthSessionStatus) => {
    switch (value) {
        case 'ACTIVE': return 'is-success'
        case 'REVOKED': return 'is-danger'
        case 'EXPIRED': return 'is-muted'
        case 'IDLE_TIMEOUT': return 'is-warning'
        default: return 'is-neutral'
    }
}

const formatDateTime = (value: string | null | undefined) => {
    if (!value) return '-'
    const date = new Date(value)
    if (Number.isNaN(date.getTime())) return '-'
    return `${date.toLocaleDateString('id-ID', {
        timeZone: 'Asia/Jakarta',
        day: '2-digit',
        month: 'short',
        year: 'numeric',
    })} ${date.toLocaleTimeString('id-ID', {
        timeZone: 'Asia/Jakarta',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
    })} WIB`
}

const getErrorMessage = (error: unknown, fallback: string) => {
    if (error instanceof ApiError && error.message) return error.message
    if (error instanceof Error && error.message) return error.message
    return fallback
}

const safeDateRange = (from: string, to: string) =>
    !from || !to || from <= to

function SecurityActivityPage() {
    const navigate = useNavigate()
    const ownerSession = getOwnerSession()
    const isSuperAdmin = ownerSession?.role === 'super_admin'

    // Guard: hanya super admin yang boleh akses halaman ini
    useEffect(() => {
        if (ownerSession && !isSuperAdmin) {
            navigate('/owner/dashboard', { replace: true })
        }
    }, [ownerSession, isSuperAdmin, navigate])

    const [activeTab, setActiveTab] = useState<TabKey>('audit')

    const [auditDraft, setAuditDraft] = useState<AuditDraft>(EMPTY_AUDIT_DRAFT)
    const [auditFilters, setAuditFilters] = useState<AuditLogFilters>({})
    const [auditData, setAuditData] = useState<AuditLogPageApi>(EMPTY_PAGE)
    const [auditPage, setAuditPage] = useState(1)
    const [auditLoading, setAuditLoading] = useState(false)
    const [auditError, setAuditError] = useState('')
    const [auditReload, setAuditReload] = useState(0)

    const [sessionDraft, setSessionDraft] = useState<SessionDraft>(EMPTY_SESSION_DRAFT)
    const [sessionFilters, setSessionFilters] = useState<AuthSessionFilters>({})
    const [sessionData, setSessionData] = useState<AuthSessionPageApi>(EMPTY_PAGE)
    const [sessionPage, setSessionPage] = useState(1)
    const [sessionLoading, setSessionLoading] = useState(false)
    const [sessionError, setSessionError] = useState('')
    const [sessionReload, setSessionReload] = useState(0)
    const [revokingId, setRevokingId] = useState<string | null>(null)
    const [feedback, setFeedback] = useState('')

    useEffect(() => {
        if (activeTab !== 'audit') return
        let cancelled = false

        const loadAuditLogs = async () => {
            setAuditLoading(true)
            setAuditError('')
            try {
                const result = await getAuditLogsApi({
                    ...auditFilters,
                    page: auditPage,
                    pageSize: PAGE_SIZE,
                })
                if (!cancelled) setAuditData(result)
            } catch (error) {
                if (!cancelled) {
                    setAuditData(EMPTY_PAGE)
                    setAuditError(getErrorMessage(error, 'Audit Logs gagal dimuat dari server.'))
                }
            } finally {
                if (!cancelled) setAuditLoading(false)
            }
        }

        void loadAuditLogs()
        return () => { cancelled = true }
    }, [activeTab, auditFilters, auditPage, auditReload])

    useEffect(() => {
        if (activeTab !== 'sessions') return
        let cancelled = false

        const loadSessions = async () => {
            setSessionLoading(true)
            setSessionError('')
            try {
                const result = await getAuthSessionsApi({
                    ...sessionFilters,
                    page: sessionPage,
                    pageSize: PAGE_SIZE,
                })
                if (!cancelled) setSessionData(result)
            } catch (error) {
                if (!cancelled) {
                    setSessionData(EMPTY_PAGE)
                    setSessionError(getErrorMessage(error, 'Daftar sesi login gagal dimuat dari server.'))
                }
            } finally {
                if (!cancelled) setSessionLoading(false)
            }
        }

        void loadSessions()
        return () => { cancelled = true }
    }, [activeTab, sessionFilters, sessionPage, sessionReload])

    const auditRows = useMemo(() => auditData.items ?? [], [auditData.items])
    const sessionRows = useMemo(() => sessionData.items ?? [], [sessionData.items])

    const applyAuditFilters = (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault()
        if (!safeDateRange(auditDraft.dateFrom, auditDraft.dateTo)) {
            setAuditError('Tanggal awal tidak boleh melewati tanggal akhir.')
            return
        }

        const next: AuditLogFilters = {
            dateFrom: auditDraft.dateFrom || undefined,
            dateTo: auditDraft.dateTo || undefined,
            actorType: auditDraft.actorType || undefined,
            actorId: auditDraft.actorId.trim() || undefined,
            eventType: auditDraft.eventType.trim() || undefined,
            resourceType: auditDraft.resourceType.trim() || undefined,
            result: auditDraft.result.trim() || undefined,
        }
        setAuditError('')
        setAuditFilters(next)
        setAuditPage(1)
    }

    const resetAuditFilters = () => {
        setAuditDraft(EMPTY_AUDIT_DRAFT)
        setAuditFilters({})
        setAuditPage(1)
        setAuditError('')
    }

    const applySessionFilters = (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault()
        if (!safeDateRange(sessionDraft.dateFrom, sessionDraft.dateTo)) {
            setSessionError('Tanggal awal tidak boleh melewati tanggal akhir.')
            return
        }

        const next: AuthSessionFilters = {
            dateFrom: sessionDraft.dateFrom || undefined,
            dateTo: sessionDraft.dateTo || undefined,
            actorType: sessionDraft.actorType || undefined,
            actorId: sessionDraft.actorId.trim() || undefined,
            status: sessionDraft.status || undefined,
        }
        setSessionError('')
        setSessionFilters(next)
        setSessionPage(1)
    }

    const resetSessionFilters = () => {
        setSessionDraft(EMPTY_SESSION_DRAFT)
        setSessionFilters({})
        setSessionPage(1)
        setSessionError('')
    }

    const handleRevoke = async (session: AuthSessionApi) => {
        if (session.SessionStatus === 'REVOKED' || revokingId) return
        const isCurrentSession = Boolean(session.IsCurrentSession)
        const prompt = isCurrentSession
            ? 'PERINGATAN: Ini adalah sesi login yang sedang Anda gunakan. Jika dicabut, token Anda akan tidak berlaku dan Anda harus login kembali. Lanjutkan mencabut sesi ini?'
            : `Cabut sesi login milik ${session.ActorName} (${actorLabel(session.ActorType)})? Riwayat sesi tetap disimpan.`

        if (!window.confirm(prompt)) return

        setRevokingId(session.SessionId)
        setSessionError('')
        setFeedback('')
        try {
            const result = await revokeAuthSessionApi(session.SessionId)
            if (isCurrentSession) {
                clearAccessToken()
                window.alert(result.message || 'Sesi saat ini berhasil dicabut. Silakan login kembali.')
                navigate('/login', { replace: true })
                return
            }

            setFeedback(result.alreadyRevoked
                ? 'Sesi tersebut sudah dicabut sebelumnya.'
                : 'Sesi login berhasil dicabut.')
            setSessionReload(value => value + 1)
        } catch (error) {
            setSessionError(getErrorMessage(error, 'Sesi login gagal dicabut.'))
        } finally {
            setRevokingId(null)
        }
    }

    const renderPagination = (
        page: number,
        totalPages: number,
        totalCount: number,
        loading: boolean,
        onPageChange: (page: number) => void,
    ) => {
        const lastPage = Math.max(totalPages, 1)
        return (
            <div className="security-pagination">
                <span>{totalCount.toLocaleString('id-ID')} data · Halaman {page} dari {lastPage}</span>
                <div className="security-pagination-actions">
                    <button type="button" onClick={() => onPageChange(Math.max(1, page - 1))} disabled={loading || page <= 1} aria-label="Halaman sebelumnya">
                        <ChevronLeft size={17} />
                    </button>
                    <button type="button" onClick={() => onPageChange(Math.min(lastPage, page + 1))} disabled={loading || page >= lastPage} aria-label="Halaman berikutnya">
                        <ChevronRight size={17} />
                    </button>
                </div>
            </div>
        )
    }

    return (
        <OwnerLayout>
            <div className="security-activity-page">
                <div className="dashboard-breadcrumb">
                    Beranda <span>›</span> <strong>Keamanan &amp; Aktivitas</strong>
                </div>

                <header className="security-page-heading">
                    <div>
                        <span className="security-eyebrow"><ShieldCheck size={15} /> KEAMANAN &amp; KONTROL</span>
                        <h1>Keamanan &amp; Aktivitas</h1>
                        <p>Pantau riwayat aktivitas dan sesi login pada seluruh akun Aprilia Kost.</p>
                    </div>
                    <div className="security-heading-icon"><Activity size={25} /></div>
                </header>

                {feedback && (
                    <div className="security-feedback" role="status">
                        <span>{feedback}</span>
                        <button type="button" aria-label="Tutup pesan" onClick={() => setFeedback('')}><X size={15} /></button>
                    </div>
                )}

                <div className="security-tabs" role="tablist" aria-label="Modul keamanan dan aktivitas">
                    <button type="button" role="tab" aria-selected={activeTab === 'audit'} className={activeTab === 'audit' ? 'active' : ''} onClick={() => setActiveTab('audit')}>
                        <ClipboardList size={17} /> Audit Logs
                    </button>
                    <button type="button" role="tab" aria-selected={activeTab === 'sessions'} className={activeTab === 'sessions' ? 'active' : ''} onClick={() => setActiveTab('sessions')}>
                        <Smartphone size={17} /> Auth Sessions
                    </button>
                </div>

                {activeTab === 'audit' ? (
                    <section className="security-panel" role="tabpanel">
                        <div className="security-panel-heading">
                            <div>
                                <h2>Riwayat Aktivitas</h2>
                                <p>Catatan aktivitas sistem bersifat read-only dan tidak dapat diubah atau dihapus.</p>
                            </div>
                            <button type="button" className="security-button secondary" onClick={() => setAuditReload(value => value + 1)} disabled={auditLoading}>
                                <RefreshCw size={15} className={auditLoading ? 'security-spin' : ''} /> Muat Ulang
                            </button>
                        </div>

                        <form className="security-filter-grid audit-filter-grid" onSubmit={applyAuditFilters}>
                            <label>Tanggal awal<input type="date" value={auditDraft.dateFrom} onChange={event => setAuditDraft(value => ({ ...value, dateFrom: event.target.value }))} /></label>
                            <label>Tanggal akhir<input type="date" value={auditDraft.dateTo} onChange={event => setAuditDraft(value => ({ ...value, dateTo: event.target.value }))} /></label>
                            <label>Jenis pelaku<select value={auditDraft.actorType} onChange={event => setAuditDraft(value => ({ ...value, actorType: event.target.value as AuditDraft['actorType'] }))}>
                                <option value="">Semua pelaku</option><option value="SUPER_ADMIN">{ROLE_LABEL.SUPER_ADMIN}</option><option value="OWNER">{ROLE_LABEL.OWNER}</option><option value="RESIDENT">{ROLE_LABEL.RESIDENT}</option><option value="SYSTEM">Sistem</option><option value="ANONYMOUS">Anonim</option>
                            </select></label>
                            <label>Actor ID (UUID)<input value={auditDraft.actorId} onChange={event => setAuditDraft(value => ({ ...value, actorId: event.target.value }))} maxLength={36} placeholder="UUID pelaku" /></label>
                            <label>Event Type<input value={auditDraft.eventType} onChange={event => setAuditDraft(value => ({ ...value, eventType: event.target.value }))} maxLength={50} placeholder="Contoh: UPDATE_SETTINGS" /></label>
                            <label>Resource Type<input value={auditDraft.resourceType} onChange={event => setAuditDraft(value => ({ ...value, resourceType: event.target.value }))} maxLength={50} placeholder="Contoh: settings" /></label>
                            <label>Hasil<input value={auditDraft.result} onChange={event => setAuditDraft(value => ({ ...value, result: event.target.value }))} maxLength={30} placeholder="Contoh: SUCCESS" /></label>
                            <div className="security-filter-actions">
                                <button type="submit" className="security-button primary"><Search size={15} /> Terapkan Filter</button>
                                <button type="button" className="security-button secondary" onClick={resetAuditFilters}><FilterX size={15} /> Reset</button>
                            </div>
                        </form>

                        {auditError && <div className="security-error" role="alert"><AlertTriangle size={16} /> {auditError}</div>}

                        <div className="security-table-meta"><span>{auditData.totalCount.toLocaleString('id-ID')} aktivitas ditemukan</span><span>Terbaru ditampilkan lebih dahulu</span></div>
                        {auditLoading ? (
                            <div className="security-empty"><RefreshCw size={24} className="security-spin" /><strong>Memuat Audit Logs...</strong></div>
                        ) : auditRows.length === 0 ? (
                            <div className="security-empty"><ClipboardList size={35} /><strong>Belum Ada Aktivitas</strong><span>Tidak ada catatan yang cocok dengan filter saat ini.</span></div>
                        ) : (
                            <div className="security-table-wrap">
                                <table className="security-table audit-table">
                                    <thead><tr><th>WAKTU</th><th>PELAKU</th><th>AKTIVITAS</th><th>RESOURCE</th><th>HASIL</th><th>DETAILS</th></tr></thead>
                                    <tbody>
                                        {auditRows.map((item: AuditLogApi) => (
                                            <tr key={item.AuditId}>
                                                <td className="security-date-cell">{formatDateTime(item.OccurredAt)}</td>
                                                <td><strong>{item.ActorName || '-'}</strong><small>{actorLabel(item.ActorType)}</small></td>
                                                <td><strong>{item.EventType || '-'}</strong><small>{item.ActorId || '-'}</small></td>
                                                <td><strong>{item.ResourceType || '-'}</strong><small>{item.ResourceId || '-'}</small></td>
                                                <td><span className={`security-status ${resultClass(item.Result)}`}>{item.Result || '-'}</span></td>
                                                <td className="security-details-cell">{item.Details || '-'}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                        {renderPagination(auditData.page || auditPage, auditData.totalPages, auditData.totalCount, auditLoading, setAuditPage)}
                    </section>
                ) : (
                    <section className="security-panel" role="tabpanel">
                        <div className="security-panel-heading">
                            <div>
                                <h2>Sesi Login</h2>
                                <p>Cabut sesi yang tidak dikenali atau tidak lagi diperlukan. Riwayat sesi tetap tersimpan.</p>
                            </div>
                            <button type="button" className="security-button secondary" onClick={() => setSessionReload(value => value + 1)} disabled={sessionLoading || Boolean(revokingId)}>
                                <RefreshCw size={15} className={sessionLoading ? 'security-spin' : ''} /> Muat Ulang
                            </button>
                        </div>

                        <form className="security-filter-grid session-filter-grid" onSubmit={applySessionFilters}>
                            <label>Tanggal login dari<input type="date" value={sessionDraft.dateFrom} onChange={event => setSessionDraft(value => ({ ...value, dateFrom: event.target.value }))} /></label>
                            <label>Tanggal login sampai<input type="date" value={sessionDraft.dateTo} onChange={event => setSessionDraft(value => ({ ...value, dateTo: event.target.value }))} /></label>
                            <label>Jenis akun<select value={sessionDraft.actorType} onChange={event => setSessionDraft(value => ({ ...value, actorType: event.target.value as SessionDraft['actorType'] }))}>
                                <option value="">Semua akun</option><option value="SUPER_ADMIN">{ROLE_LABEL.SUPER_ADMIN}</option><option value="OWNER">{ROLE_LABEL.OWNER}</option><option value="RESIDENT">{ROLE_LABEL.RESIDENT}</option>
                            </select></label>
                            <label>Actor ID (UUID)<input value={sessionDraft.actorId} onChange={event => setSessionDraft(value => ({ ...value, actorId: event.target.value }))} maxLength={36} placeholder="UUID akun" /></label>
                            <label>Status sesi<select value={sessionDraft.status} onChange={event => setSessionDraft(value => ({ ...value, status: event.target.value as SessionDraft['status'] }))}>
                                <option value="">Semua status</option><option value="ACTIVE">Aktif</option><option value="REVOKED">Dicabut</option><option value="EXPIRED">Kedaluwarsa</option><option value="IDLE_TIMEOUT">Tidak aktif &gt;30 menit</option>
                            </select></label>
                            <div className="security-filter-actions">
                                <button type="submit" className="security-button primary"><Search size={15} /> Terapkan Filter</button>
                                <button type="button" className="security-button secondary" onClick={resetSessionFilters}><FilterX size={15} /> Reset</button>
                            </div>
                        </form>

                        {sessionError && <div className="security-error" role="alert"><AlertTriangle size={16} /> {sessionError}</div>}

                        <div className="security-table-meta"><span>{sessionData.totalCount.toLocaleString('id-ID')} sesi ditemukan</span><span>Waktu ditampilkan dalam WIB</span></div>
                        {sessionLoading ? (
                            <div className="security-empty"><RefreshCw size={24} className="security-spin" /><strong>Memuat sesi login...</strong></div>
                        ) : sessionRows.length === 0 ? (
                            <div className="security-empty"><Smartphone size={35} /><strong>Belum Ada Sesi Login</strong><span>Tidak ada sesi yang cocok dengan filter saat ini.</span></div>
                        ) : (
                            <div className="security-table-wrap">
                                <table className="security-table sessions-table">
                                    <thead><tr><th>PENGGUNA</th><th>LOGIN</th><th>AKTIVITAS TERAKHIR</th><th>KEDALUWARSA</th><th>DICABUT</th><th>STATUS</th><th>TINDAKAN</th></tr></thead>
                                    <tbody>
                                        {sessionRows.map((item: AuthSessionApi) => {
                                            const current = Boolean(item.IsCurrentSession)
                                            return (
                                                <tr key={item.SessionId}>
                                                    <td><strong>{item.ActorName || '-'}</strong><small>{actorLabel(item.ActorType)}{current ? ' · Sesi ini' : ''}</small></td>
                                                    <td className="security-date-cell">{formatDateTime(item.IssuedAt)}</td>
                                                    <td className="security-date-cell">{formatDateTime(item.LastActivityAt)}</td>
                                                    <td className="security-date-cell">{formatDateTime(item.ExpiresAt)}</td>
                                                    <td className="security-date-cell">{formatDateTime(item.RevokedAt)}</td>
                                                    <td><span className={`security-status ${sessionClass(item.SessionStatus)}`}>{sessionStatusLabel(item.SessionStatus)}</span></td>
                                                    <td>
                                                        {item.SessionStatus === 'REVOKED' ? (
                                                            <span className="security-no-action">Sudah dicabut</span>
                                                        ) : (
                                                            <button type="button" className="security-revoke-button" onClick={() => void handleRevoke(item)} disabled={Boolean(revokingId)}>
                                                                {revokingId === item.SessionId ? 'Memproses...' : 'Cabut sesi'}
                                                            </button>
                                                        )}
                                                    </td>
                                                </tr>
                                            )
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        )}
                        {renderPagination(sessionData.page || sessionPage, sessionData.totalPages, sessionData.totalCount, sessionLoading || Boolean(revokingId), setSessionPage)}
                        <div className="security-session-note"><AlertTriangle size={15} /><span>Mencabut sesi aktif yang sedang Anda gunakan akan mengakhiri akses akun ini dan mengharuskan Anda login kembali.</span></div>
                    </section>
                )}
            </div>
        </OwnerLayout>
    )
}

export default SecurityActivityPage
