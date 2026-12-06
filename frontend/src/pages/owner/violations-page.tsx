import { useEffect, useState } from 'react'
import { AlertTriangle, Plus } from 'lucide-react'
import OwnerLayout from '../../layouts/owner-layout'
import { getOwnerSession } from '../../utils/kost-storage'
import { getBranchesApi, type BranchApi } from '../../services/branches'
import { getResidentsApi, type ResidentApi } from '../../services/residents'
import {
    getViolationTypesApi,
    createViolationTypeApi,
    updateViolationTypeApi,
    getResidentViolationsApi,
    recordResidentViolationApi,
    updateViolationStatusApi,
    type ViolationTypeApi,
    type ResidentViolationApi,
} from '../../services/violations'

export default function ViolationsPage() {
    const isSuperAdmin = getOwnerSession()?.role === 'super_admin'
    const [activeTab, setActiveTab] = useState<'records' | 'types'>('records')

    const [types, setTypes] = useState<ViolationTypeApi[]>([])
    const [violations, setViolations] = useState<ResidentViolationApi[]>([])
    const [branches, setBranches] = useState<BranchApi[]>([])
    const [residents, setResidents] = useState<ResidentApi[]>([])
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState('')
    const [feedback, setFeedback] = useState('')

    // Form jenis pelanggaran (SUPER_ADMIN)
    const [typeName, setTypeName] = useState('')
    const [typeDesc, setTypeDesc] = useState('')
    const [typeFine, setTypeFine] = useState('50000')

    // Form catat pelanggaran penghuni (OWNER & SUPER_ADMIN)
    const [selectedResidentId, setSelectedResidentId] = useState('')
    const [selectedBranchId, setSelectedBranchId] = useState('')
    const [selectedTypeId, setSelectedTypeId] = useState('')
    const [notes, setNotes] = useState('')

    const loadAll = async () => {
        setLoading(true)
        setError('')
        try {
            const [t, v, b, r] = await Promise.all([
                getViolationTypesApi(),
                getResidentViolationsApi(),
                getBranchesApi(),
                getResidentsApi({ active: true }),
            ])
            setTypes(t)
            setViolations(v)
            setBranches(b)
            setResidents(r)
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Gagal memuat data pelanggaran.')
        } finally {
            setLoading(false)
        }
    }

    useEffect(() => {
        void loadAll()
    }, [])

    const handleCreateType = async (e: React.FormEvent) => {
        e.preventDefault()
        setError('')
        setFeedback('')
        const fineAmount = Number(typeFine)
        if (!Number.isInteger(fineAmount) || fineAmount <= 0) {
            setError('Nominal denda harus lebih dari Rp0.')
            return
        }
        try {
            await createViolationTypeApi({
                name: typeName,
                description: typeDesc || null,
                fineAmount,
                isActive: true,
            })
            setTypeName('')
            setTypeDesc('')
            setTypeFine('50000')
            setFeedback('Jenis pelanggaran global berhasil ditambahkan.')
            await loadAll()
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Gagal menambahkan jenis pelanggaran.')
        }
    }

    const handleToggleType = async (t: ViolationTypeApi) => {
        setError('')
        setFeedback('')
        try {
            await updateViolationTypeApi(t.ViolationTypeId, { isActive: !t.IsActive })
            setFeedback(`Jenis pelanggaran ${t.Name} ${t.IsActive ? 'dinonaktifkan' : 'diaktifkan'}.`)
            await loadAll()
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Gagal mengubah status jenis pelanggaran.')
        }
    }

    const handleRecordViolation = async (e: React.FormEvent) => {
        e.preventDefault()
        setError('')
        setFeedback('')
        try {
            await recordResidentViolationApi({
                residentId: selectedResidentId,
                branchId: selectedBranchId,
                violationTypeId: selectedTypeId,
                notes: notes || null,
            })
            setNotes('')
            setFeedback('Pelanggaran penghuni berhasil dicatat.')
            await loadAll()
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Gagal mencatat pelanggaran penghuni.')
        }
    }

    const handleStatusChange = async (id: string, status: 'DIBAYAR' | 'DIBATALKAN') => {
        setError('')
        setFeedback('')
        try {
            await updateViolationStatusApi(id, { status })
            setFeedback(`Status pelanggaran diubah menjadi ${status}.`)
            await loadAll()
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Gagal memperbarui status pelanggaran.')
        }
    }

    return (
        <OwnerLayout>
            <div style={{ padding: '24px', maxWidth: '1150px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '16px' }}>
                    <AlertTriangle size={24} />
                    <div>
                        <h1 style={{ margin: 0, fontSize: '22px' }}>Pelanggaran & Denda</h1>
                        <p style={{ margin: 0, color: '#64748b', fontSize: '14px' }}>
                            {isSuperAdmin
                                ? 'Kelola jenis pelanggaran global, nominal denda, dan catat pelanggaran penghuni.'
                                : 'Catat pelanggaran penghuni dan lihat jenis pelanggaran global yang berlaku.'}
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

                <div style={{ display: 'flex', gap: '8px', marginBottom: '16px' }}>
                    <button
                        type="button"
                        onClick={() => setActiveTab('records')}
                        style={{
                            padding: '8px 14px',
                            borderRadius: '6px',
                            border: '1px solid #cbd5e1',
                            background: activeTab === 'records' ? '#0f172a' : '#fff',
                            color: activeTab === 'records' ? '#fff' : '#0f172a',
                            cursor: 'pointer',
                        }}
                    >
                        Riwayat Pelanggaran Penghuni
                    </button>
                    <button
                        type="button"
                        onClick={() => setActiveTab('types')}
                        style={{
                            padding: '8px 14px',
                            borderRadius: '6px',
                            border: '1px solid #cbd5e1',
                            background: activeTab === 'types' ? '#0f172a' : '#fff',
                            color: activeTab === 'types' ? '#fff' : '#0f172a',
                            cursor: 'pointer',
                        }}
                    >
                        Jenis Pelanggaran & Denda Global
                    </button>
                </div>

                {loading ? (
                    <p>Memuat data...</p>
                ) : activeTab === 'records' ? (
                    <div style={{ display: 'grid', gap: '16px' }}>
                        <form
                            onSubmit={handleRecordViolation}
                            style={{
                                background: '#fff',
                                border: '1px solid #e2e8f0',
                                borderRadius: '10px',
                                padding: '16px',
                                display: 'grid',
                                gap: '10px',
                            }}
                        >
                            <strong style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                <Plus size={16} /> Catat Pelanggaran Penghuni
                            </strong>
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '10px' }}>
                                <select
                                    value={selectedResidentId}
                                    onChange={(e) => {
                                        const rId = e.target.value
                                        setSelectedResidentId(rId)
                                        const found = residents.find((r) => r.ResidentId === rId)
                                        if (found?.BranchId) setSelectedBranchId(found.BranchId)
                                    }}
                                    required
                                    style={{ padding: '8px', borderRadius: '6px', border: '1px solid #cbd5e1' }}
                                >
                                    <option value="">-- Pilih Penghuni --</option>
                                    {residents.map((r) => (
                                        <option key={r.ResidentId} value={r.ResidentId}>
                                            {r.FullName} ({r.RoomNo || '-'})
                                        </option>
                                    ))}
                                </select>

                                <select
                                    value={selectedBranchId}
                                    onChange={(e) => setSelectedBranchId(e.target.value)}
                                    required
                                    style={{ padding: '8px', borderRadius: '6px', border: '1px solid #cbd5e1' }}
                                >
                                    <option value="">-- Pilih Cabang --</option>
                                    {branches.map((b) => (
                                        <option key={b.BranchId} value={b.BranchId}>
                                            {b.Name}
                                        </option>
                                    ))}
                                </select>

                                <select
                                    value={selectedTypeId}
                                    onChange={(e) => setSelectedTypeId(e.target.value)}
                                    required
                                    style={{ padding: '8px', borderRadius: '6px', border: '1px solid #cbd5e1' }}
                                >
                                    <option value="">-- Pilih Jenis Pelanggaran --</option>
                                    {types
                                        .filter((t) => t.IsActive)
                                        .map((t) => (
                                            <option key={t.ViolationTypeId} value={t.ViolationTypeId}>
                                                {t.Name} (Rp {Number(t.FineAmount).toLocaleString('id-ID')})
                                            </option>
                                        ))}
                                </select>
                            </div>
                            <input
                                type="text"
                                placeholder="Catatan pelanggaran (opsional)"
                                value={notes}
                                onChange={(e) => setNotes(e.target.value)}
                                style={{ padding: '8px', borderRadius: '6px', border: '1px solid #cbd5e1' }}
                            />
                            <div>
                                <button
                                    type="submit"
                                    style={{
                                        padding: '8px 16px',
                                        background: '#0f172a',
                                        color: '#fff',
                                        border: 'none',
                                        borderRadius: '6px',
                                        cursor: 'pointer',
                                    }}
                                >
                                    Catat Pelanggaran
                                </button>
                            </div>
                        </form>

                        <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: '10px', overflow: 'hidden' }}>
                            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                                <thead>
                                    <tr style={{ background: '#f8fafc', textAlign: 'left', borderBottom: '1px solid #e2e8f0' }}>
                                        <th style={{ padding: '12px' }}>Penghuni</th>
                                        <th style={{ padding: '12px' }}>Cabang</th>
                                        <th style={{ padding: '12px' }}>Pelanggaran</th>
                                        <th style={{ padding: '12px' }}>Denda</th>
                                        <th style={{ padding: '12px' }}>Status</th>
                                        <th style={{ padding: '12px' }}>Aksi</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {violations.map((v) => (
                                        <tr key={v.ViolationId} style={{ borderBottom: '1px solid #f1f5f9' }}>
                                            <td style={{ padding: '12px', fontWeight: 600 }}>{v.ResidentName}</td>
                                            <td style={{ padding: '12px' }}>{v.BranchName}</td>
                                            <td style={{ padding: '12px' }}>{v.ViolationTypeName}</td>
                                            <td style={{ padding: '12px' }}>Rp {Number(v.FineAmount).toLocaleString('id-ID')}</td>
                                            <td style={{ padding: '12px' }}>{v.Status}</td>
                                            <td style={{ padding: '12px', display: 'flex', gap: '6px' }}>
                                                {v.Status === 'DICATAT' && (
                                                    <>
                                                        <button type="button" onClick={() => void handleStatusChange(v.ViolationId, 'DIBAYAR')}>
                                                            Tandai Dibayar
                                                        </button>
                                                        <button type="button" onClick={() => void handleStatusChange(v.ViolationId, 'DIBATALKAN')}>
                                                            Batalkan
                                                        </button>
                                                    </>
                                                )}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </div>
                ) : (
                    <div style={{ display: 'grid', gap: '16px' }}>
                        {isSuperAdmin && (
                            <form
                                onSubmit={handleCreateType}
                                style={{
                                    background: '#fff',
                                    border: '1px solid #e2e8f0',
                                    borderRadius: '10px',
                                    padding: '16px',
                                    display: 'grid',
                                    gap: '10px',
                                }}
                            >
                                <strong>Tambah Jenis Pelanggaran & Denda Global (Super Admin)</strong>
                                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '10px' }}>
                                    <input
                                        type="text"
                                        placeholder="Nama pelanggaran"
                                        value={typeName}
                                        onChange={(e) => setTypeName(e.target.value)}
                                        required
                                        style={{ padding: '8px', borderRadius: '6px', border: '1px solid #cbd5e1' }}
                                    />
                                    <input
                                        type="number"
                                        min={1}
                                        placeholder="Nominal denda (Rp)"
                                        value={typeFine}
                                        onChange={(e) => setTypeFine(e.target.value)}
                                        required
                                        style={{ padding: '8px', borderRadius: '6px', border: '1px solid #cbd5e1' }}
                                    />
                                    <input
                                        type="text"
                                        placeholder="Deskripsi (opsional)"
                                        value={typeDesc}
                                        onChange={(e) => setTypeDesc(e.target.value)}
                                        style={{ padding: '8px', borderRadius: '6px', border: '1px solid #cbd5e1' }}
                                    />
                                </div>
                                <div>
                                    <button
                                        type="submit"
                                        style={{
                                            padding: '8px 16px',
                                            background: '#0f172a',
                                            color: '#fff',
                                            border: 'none',
                                            borderRadius: '6px',
                                            cursor: 'pointer',
                                        }}
                                    >
                                        Simpan Jenis Pelanggaran
                                    </button>
                                </div>
                            </form>
                        )}

                        <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: '10px', overflow: 'hidden' }}>
                            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                                <thead>
                                    <tr style={{ background: '#f8fafc', textAlign: 'left', borderBottom: '1px solid #e2e8f0' }}>
                                        <th style={{ padding: '12px' }}>Nama</th>
                                        <th style={{ padding: '12px' }}>Deskripsi</th>
                                        <th style={{ padding: '12px' }}>Nominal Denda</th>
                                        <th style={{ padding: '12px' }}>Status</th>
                                        {isSuperAdmin && <th style={{ padding: '12px' }}>Aksi</th>}
                                    </tr>
                                </thead>
                                <tbody>
                                    {types.map((t) => (
                                        <tr key={t.ViolationTypeId} style={{ borderBottom: '1px solid #f1f5f9' }}>
                                            <td style={{ padding: '12px', fontWeight: 600 }}>{t.Name}</td>
                                            <td style={{ padding: '12px' }}>{t.Description || '-'}</td>
                                            <td style={{ padding: '12px' }}>Rp {Number(t.FineAmount).toLocaleString('id-ID')}</td>
                                            <td style={{ padding: '12px' }}>{t.IsActive ? 'Aktif' : 'Nonaktif'}</td>
                                            {isSuperAdmin && (
                                                <td style={{ padding: '12px' }}>
                                                    <button type="button" onClick={() => void handleToggleType(t)}>
                                                        {t.IsActive ? 'Nonaktifkan' : 'Aktifkan'}
                                                    </button>
                                                </td>
                                            )}
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </div>
                )}
            </div>
        </OwnerLayout>
    )
}
