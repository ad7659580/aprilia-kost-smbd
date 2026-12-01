import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { UserCog, KeyRound } from 'lucide-react'
import OwnerLayout from '../../layouts/owner-layout'
import { getOwnerSession } from '../../utils/kost-storage'
import { ROLE_LABEL } from '../../constants/roles'
import {
    getOwnersApi,
    updateOwnerApi,
    resetOwnerPasswordApi,
    type OwnerAccountApi,
} from '../../services/owners'

export default function OwnersPage() {
    const navigate = useNavigate()
    const isSuperAdmin = getOwnerSession()?.role === 'super_admin'

    const [owners, setOwners] = useState<OwnerAccountApi[]>([])
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState('')
    const [feedback, setFeedback] = useState('')
    const [resetPasswords, setResetPasswords] = useState<Record<string, string>>({})

    useEffect(() => {
        if (!isSuperAdmin) {
            navigate('/owner/dashboard', { replace: true })
        }
    }, [isSuperAdmin, navigate])

    const loadOwners = async () => {
        setLoading(true)
        setError('')
        try {
            const data = await getOwnersApi()
            setOwners(data)
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Gagal memuat akun owner.')
        } finally {
            setLoading(false)
        }
    }

    useEffect(() => {
        if (isSuperAdmin) {
            void loadOwners()
        }
    }, [isSuperAdmin])

    if (!isSuperAdmin) {
        return null
    }

    const handleToggleActive = async (owner: OwnerAccountApi) => {
        setError('')
        setFeedback('')
        try {
            await updateOwnerApi(owner.OwnerId, { active: !owner.Active })
            setFeedback(`Status akun ${owner.Username} berhasil diubah.`)
            await loadOwners()
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Gagal mengubah status akun.')
        }
    }

    const handleResetPassword = async (ownerId: string) => {
        const newPassword = resetPasswords[ownerId] || ''
        if (newPassword.length < 8) {
            setError('Password baru minimal 8 karakter.')
            return
        }
        setError('')
        setFeedback('')
        try {
            const res = await resetOwnerPasswordApi(ownerId, newPassword)
            setResetPasswords((prev) => ({ ...prev, [ownerId]: '' }))
            setFeedback(`Password direset. ${res.revokedSessions} sesi lama telah dicabut.`)
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Gagal mereset password.')
        }
    }

    return (
        <OwnerLayout>
            <div style={{ padding: '24px', maxWidth: '1000px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '16px' }}>
                    <UserCog size={24} />
                    <div>
                        <h1 style={{ margin: 0, fontSize: '22px' }}>Manajemen Akun {ROLE_LABEL.OWNER}</h1>
                        <p style={{ margin: 0, color: '#64748b', fontSize: '14px' }}>
                            Khusus {ROLE_LABEL.SUPER_ADMIN}: kelola status aktif dan reset password akun {ROLE_LABEL.OWNER} (mencabut seluruh sesi aktif).
                        </p>
                    </div>
                </div>

                {error && (
                    <div style={{ padding: '12px', marginBottom: '12px', background: '#fef2f2', color: '#991b1b', borderRadius: '8px' }}>
                        {error}
                    </div>
                )}
                {feedback && (
                    <div style={{ padding: '12px', marginBottom: '12px', background: '#f0fdf4', color: '#166534', borderRadius: '8px' }}>
                        {feedback}
                    </div>
                )}

                <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: '10px', overflow: 'hidden' }}>
                    {loading ? (
                        <p style={{ padding: '16px' }}>Memuat akun owner...</p>
                    ) : owners.length === 0 ? (
                        <p style={{ padding: '16px', color: '#64748b' }}>Belum ada akun owner.</p>
                    ) : (
                        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                            <thead>
                                <tr style={{ background: '#f8fafc', textAlign: 'left', borderBottom: '1px solid #e2e8f0' }}>
                                    <th style={{ padding: '12px' }}>Username</th>
                                    <th style={{ padding: '12px' }}>Nama Lengkap</th>
                                    <th style={{ padding: '12px' }}>Status</th>
                                    <th style={{ padding: '12px' }}>Reset Password</th>
                                    <th style={{ padding: '12px' }}>Aksi</th>
                                </tr>
                            </thead>
                            <tbody>
                                {owners.map((owner) => (
                                    <tr key={owner.OwnerId} style={{ borderBottom: '1px solid #f1f5f9' }}>
                                        <td style={{ padding: '12px', fontWeight: 600 }}>{owner.Username}</td>
                                        <td style={{ padding: '12px' }}>{owner.FullName}</td>
                                        <td style={{ padding: '12px' }}>
                                            {owner.Active ? 'Aktif' : 'Nonaktif'}
                                        </td>
                                        <td style={{ padding: '12px', display: 'flex', gap: '6px' }}>
                                            <input
                                                type="password"
                                                placeholder="Password baru (min 8)"
                                                value={resetPasswords[owner.OwnerId] || ''}
                                                onChange={(e) =>
                                                    setResetPasswords((prev) => ({
                                                        ...prev,
                                                        [owner.OwnerId]: e.target.value,
                                                    }))
                                                }
                                                style={{ padding: '6px', borderRadius: '4px', border: '1px solid #cbd5e1' }}
                                            />
                                            <button type="button" onClick={() => void handleResetPassword(owner.OwnerId)}>
                                                <KeyRound size={14} /> Reset
                                            </button>
                                        </td>
                                        <td style={{ padding: '12px' }}>
                                            <button type="button" onClick={() => void handleToggleActive(owner)}>
                                                {owner.Active ? 'Nonaktifkan' : 'Aktifkan'}
                                            </button>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    )}
                </div>
            </div>
        </OwnerLayout>
    )
}
