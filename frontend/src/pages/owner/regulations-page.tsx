import { useEffect, useState } from 'react'
import { Scale, Plus, CheckCircle2, XCircle, Pencil } from 'lucide-react'
import OwnerLayout from '../../layouts/owner-layout'
import { getOwnerSession } from '../../utils/kost-storage'
import {
    getRegulationsApi,
    createRegulationApi,
    updateRegulationApi,
    type RegulationApi,
} from '../../services/regulations'


const REGULATION_KEY_PATTERN = /^[A-Z0-9]+(_[A-Z0-9]+)*$/

export default function RegulationsPage() {
    const isSuperAdmin = getOwnerSession()?.role === 'super_admin'
    const [items, setItems] = useState<RegulationApi[]>([])
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState('')
    const [feedback, setFeedback] = useState('')

    const [regulationKey, setRegulationKey] = useState('')
    const [regulationValue, setRegulationValue] = useState('')
    const [description, setDescription] = useState('')

    const [editingId, setEditingId] = useState<string | null>(null)
    const [editValue, setEditValue] = useState('')
    const [editDesc, setEditDesc] = useState('')

    const loadData = async () => {
        setLoading(true)
        setError('')
        try {
            const data = await getRegulationsApi()
            setItems(data)
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Gagal memuat peraturan kost.')
        } finally {
            setLoading(false)
        }
    }

    useEffect(() => {
        void loadData()
    }, [])

    const handleCreate = async (e: React.FormEvent) => {
        e.preventDefault()
        setError('')
        setFeedback('')
        const trimmedKey = regulationKey.trim()
        if (!REGULATION_KEY_PATTERN.test(trimmedKey)) {
            setError('Kunci peraturan wajib huruf kapital dan dipisahkan underscore (_), contoh: JAM_MALAM.')
            return
        }
        try {
            await createRegulationApi({
                regulationKey: trimmedKey,
                regulationValue,
                description: description || null,
                isActive: true,
            })
            setRegulationKey('')
            setRegulationValue('')
            setDescription('')
            setFeedback('Peraturan global berhasil ditambahkan.')
            await loadData()
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Gagal menambahkan peraturan.')
        }
    }

    const handleToggleActive = async (item: RegulationApi) => {
        setError('')
        setFeedback('')
        try {
            await updateRegulationApi(item.RegulationId, { isActive: !item.IsActive })
            setFeedback(`Peraturan ${item.RegulationKey} ${item.IsActive ? 'dinonaktifkan' : 'diaktifkan'}.`)
            await loadData()
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Gagal mengubah status peraturan.')
        }
    }

    const handleSaveEdit = async (id: string) => {
        setError('')
        setFeedback('')
        try {
            await updateRegulationApi(id, {
                regulationValue: editValue,
                description: editDesc || null,
            })
            setEditingId(null)
            setFeedback('Peraturan global berhasil diperbarui.')
            await loadData()
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Gagal memperbarui peraturan.')
        }
    }

    return (
        <OwnerLayout>
            <div style={{ padding: '24px', maxWidth: '1100px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '16px' }}>
                    <Scale size={24} />
                    <div>
                        <h1 style={{ margin: 0, fontSize: '22px' }}>Peraturan Kost Global</h1>
                        <p style={{ margin: 0, color: '#64748b', fontSize: '14px' }}>
                            {isSuperAdmin
                                ? 'Kelola peraturan kost yang berlaku untuk seluruh cabang.'
                                : 'Daftar peraturan kost global yang berlaku (mode baca untuk Pemilik Kost).'}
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

                {isSuperAdmin && (
                    <form
                        onSubmit={handleCreate}
                        style={{
                            background: '#fff',
                            border: '1px solid #e2e8f0',
                            borderRadius: '10px',
                            padding: '16px',
                            marginBottom: '20px',
                            display: 'grid',
                            gap: '12px',
                        }}
                    >
                        <strong style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <Plus size={16} /> Tambah Peraturan Global
                        </strong>
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                            <input
                                type="text"
                                placeholder="Kunci (contoh: JAM_MALAM)"
                                value={regulationKey}
                                onChange={(e) => setRegulationKey(e.target.value)}
                                required
                                pattern="[A-Z0-9]+(_[A-Z0-9]+)*"
                                title="Gunakan huruf kapital dan underscore (_), contoh: JAM_MALAM"
                                style={{ padding: '8px 10px', borderRadius: '6px', border: '1px solid #cbd5e1' }}
                            />
                            <input
                                type="text"
                                placeholder="Isi / Nilai Peraturan"
                                value={regulationValue}
                                onChange={(e) => setRegulationValue(e.target.value)}
                                required
                                style={{ padding: '8px 10px', borderRadius: '6px', border: '1px solid #cbd5e1' }}
                            />
                        </div>
                        <input
                            type="text"
                            placeholder="Deskripsi tambahan (opsional)"
                            value={description}
                            onChange={(e) => setDescription(e.target.value)}
                            style={{ padding: '8px 10px', borderRadius: '6px', border: '1px solid #cbd5e1' }}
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
                                Simpan Peraturan
                            </button>
                        </div>
                    </form>
                )}

                <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: '10px', overflow: 'hidden' }}>
                    {loading ? (
                        <p style={{ padding: '16px' }}>Memuat peraturan...</p>
                    ) : items.length === 0 ? (
                        <p style={{ padding: '16px', color: '#64748b' }}>Belum ada peraturan global.</p>
                    ) : (
                        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                            <thead>
                                <tr style={{ background: '#f8fafc', textAlign: 'left', borderBottom: '1px solid #e2e8f0' }}>
                                    <th style={{ padding: '12px' }}>Kunci</th>
                                    <th style={{ padding: '12px' }}>Ketentuan</th>
                                    <th style={{ padding: '12px' }}>Deskripsi</th>
                                    <th style={{ padding: '12px' }}>Status</th>
                                    {isSuperAdmin && <th style={{ padding: '12px' }}>Aksi</th>}
                                </tr>
                            </thead>
                            <tbody>
                                {items.map((item) => (
                                    <tr key={item.RegulationId} style={{ borderBottom: '1px solid #f1f5f9' }}>
                                        <td style={{ padding: '12px', fontWeight: 600 }}>{item.RegulationKey}</td>
                                        <td style={{ padding: '12px' }}>
                                            {editingId === item.RegulationId ? (
                                                <input
                                                    type="text"
                                                    value={editValue}
                                                    onChange={(e) => setEditValue(e.target.value)}
                                                    style={{ width: '100%', padding: '6px', borderRadius: '4px', border: '1px solid #cbd5e1' }}
                                                />
                                            ) : (
                                                item.RegulationValue
                                            )}
                                        </td>
                                        <td style={{ padding: '12px', color: '#475569' }}>
                                            {editingId === item.RegulationId ? (
                                                <input
                                                    type="text"
                                                    value={editDesc}
                                                    onChange={(e) => setEditDesc(e.target.value)}
                                                    style={{ width: '100%', padding: '6px', borderRadius: '4px', border: '1px solid #cbd5e1' }}
                                                />
                                            ) : (
                                                item.Description || '-'
                                            )}
                                        </td>
                                        <td style={{ padding: '12px' }}>
                                            {item.IsActive ? (
                                                <span style={{ color: '#166534', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                                                    <CheckCircle2 size={15} /> Aktif
                                                </span>
                                            ) : (
                                                <span style={{ color: '#991b1b', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                                                    <XCircle size={15} /> Nonaktif
                                                </span>
                                            )}
                                        </td>
                                        {isSuperAdmin && (
                                            <td style={{ padding: '12px', display: 'flex', gap: '8px' }}>
                                                {editingId === item.RegulationId ? (
                                                    <>
                                                        <button type="button" onClick={() => void handleSaveEdit(item.RegulationId)}>
                                                            Simpan
                                                        </button>
                                                        <button type="button" onClick={() => setEditingId(null)}>
                                                            Batal
                                                        </button>
                                                    </>
                                                ) : (
                                                    <>
                                                        <button
                                                            type="button"
                                                            onClick={() => {
                                                                setEditingId(item.RegulationId)
                                                                setEditValue(item.RegulationValue)
                                                                setEditDesc(item.Description || '')
                                                            }}
                                                        >
                                                            <Pencil size={14} /> Ubah
                                                        </button>
                                                        <button type="button" onClick={() => void handleToggleActive(item)}>
                                                            {item.IsActive ? 'Nonaktifkan' : 'Aktifkan'}
                                                        </button>
                                                    </>
                                                )}
                                            </td>
                                        )}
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
