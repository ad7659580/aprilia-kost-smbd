import PageBreadcrumb from '../../components/common/page-breadcrumb'
import { useEffect, useState } from 'react'
import { BookOpenCheck, AlertTriangle } from 'lucide-react'
import ResidentLayout from '../../layouts/resident-layout'
import { getRegulationsApi, type RegulationApi } from '../../services/regulations'
import {
    getViolationTypesApi,
    getMyViolationsApi,
    type ViolationTypeApi,
    type ResidentViolationApi,
} from '../../services/violations'

export default function ResidentRegulationsViolationsPage() {
    const [regulations, setRegulations] = useState<RegulationApi[]>([])
    const [types, setTypes] = useState<ViolationTypeApi[]>([])
    const [myViolations, setMyViolations] = useState<ResidentViolationApi[]>([])
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState('')

    useEffect(() => {
        const load = async () => {
            setLoading(true)
            setError('')
            try {
                const [regs, vTypes, mine] = await Promise.all([
                    getRegulationsApi(),
                    getViolationTypesApi(),
                    getMyViolationsApi(),
                ])
                setRegulations(regs)
                setTypes(vTypes)
                setMyViolations(mine)
            } catch (err) {
                setError(err instanceof Error ? err.message : 'Gagal memuat peraturan dan pelanggaran.')
            } finally {
                setLoading(false)
            }
        }
        void load()
    }, [])

    return (
        <ResidentLayout>
            <div style={{ width: '100%', maxWidth: '1000px', margin: '0 auto', display: 'grid', gap: '20px' }}>
                <div>
                    <PageBreadcrumb items={['Portal Penghuni', 'Peraturan & Pelanggaran']} />
                    <h1 className="page-title-standard">Peraturan Kost & Catatan Pelanggaran</h1>
                    <p style={{ margin: '4px 0 0', color: '#716374', fontSize: '16px', lineHeight: 1.6 }}>
                        Informasi tata tertib global yang berlaku, daftar denda, serta riwayat pelanggaran Anda.
                    </p>
                </div>

                {error && (
                    <div style={{ padding: '12px', background: '#fef2f2', color: '#991b1b', borderRadius: '8px' }}>
                        {error}
                    </div>
                )}

                {loading ? (
                    <p>Memuat data...</p>
                ) : (
                    <>
                        <section style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '16px' }}>
                            <h2 style={{ margin: '0 0 12px', fontSize: '17px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                                <BookOpenCheck size={18} /> Peraturan Kost yang Berlaku
                            </h2>
                            {regulations.length === 0 ? (
                                <p style={{ color: '#64748b' }}>Belum ada peraturan kost.</p>
                            ) : (
                                <ul style={{ margin: 0, paddingLeft: '20px', display: 'grid', gap: '8px' }}>
                                    {regulations.map((reg) => (
                                        <li key={reg.RegulationId}>
                                            <strong>{reg.RegulationKey}:</strong> {reg.RegulationValue}
                                            {reg.Description ? ` — ${reg.Description}` : ''}
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </section>

                        <section style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '16px' }}>
                            <h2 style={{ margin: '0 0 12px', fontSize: '17px' }}>Daftar Jenis Pelanggaran & Denda</h2>
                            {types.length === 0 ? (
                                <p style={{ color: '#64748b' }}>Belum ada daftar jenis pelanggaran.</p>
                            ) : (
                                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                                    <thead>
                                        <tr style={{ background: '#f8fafc', textAlign: 'left', borderBottom: '1px solid #e2e8f0' }}>
                                            <th style={{ padding: '10px' }}>Pelanggaran</th>
                                            <th style={{ padding: '10px' }}>Keterangan</th>
                                            <th style={{ padding: '10px' }}>Denda</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {types.map((t) => (
                                            <tr key={t.ViolationTypeId} style={{ borderBottom: '1px solid #f1f5f9' }}>
                                                <td style={{ padding: '10px', fontWeight: 600 }}>{t.Name}</td>
                                                <td style={{ padding: '10px', color: '#475569' }}>{t.Description || '-'}</td>
                                                <td style={{ padding: '10px' }}>Rp {Number(t.FineAmount).toLocaleString('id-ID')}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            )}
                        </section>

                        <section style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '16px' }}>
                            <h2 style={{ margin: '0 0 12px', fontSize: '17px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                                <AlertTriangle size={18} /> Riwayat Pelanggaran Saya
                            </h2>
                            {myViolations.length === 0 ? (
                                <p style={{ color: '#166534' }}>Tidak ada catatan pelanggaran atas akun Anda.</p>
                            ) : (
                                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                                    <thead>
                                        <tr style={{ background: '#f8fafc', textAlign: 'left', borderBottom: '1px solid #e2e8f0' }}>
                                            <th style={{ padding: '10px' }}>Tanggal</th>
                                            <th style={{ padding: '10px' }}>Jenis</th>
                                            <th style={{ padding: '10px' }}>Denda</th>
                                            <th style={{ padding: '10px' }}>Status</th>
                                            <th style={{ padding: '10px' }}>Catatan</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {myViolations.map((v) => (
                                            <tr key={v.ViolationId} style={{ borderBottom: '1px solid #f1f5f9' }}>
                                                <td style={{ padding: '10px' }}>{new Date(v.OccurredAt).toLocaleDateString('id-ID')}</td>
                                                <td style={{ padding: '10px', fontWeight: 600 }}>{v.ViolationTypeName}</td>
                                                <td style={{ padding: '10px' }}>Rp {Number(v.FineAmount).toLocaleString('id-ID')}</td>
                                                <td style={{ padding: '10px' }}>{v.Status}</td>
                                                <td style={{ padding: '10px' }}>{v.Notes || '-'}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            )}
                        </section>
                    </>
                )}
            </div>
        </ResidentLayout>
    )
}
