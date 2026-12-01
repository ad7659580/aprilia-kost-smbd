import { useEffect, useMemo, useState } from 'react'
import {
    Plus,
    Wallet,
    CalendarDays,
    ReceiptText,
    X,
    Search,
    RefreshCw,
    AlertTriangle,
    CheckCircle2,
} from 'lucide-react'
import OwnerLayout from '../../layouts/owner-layout'
import { getBranchesApi, type BranchApi } from '../../services/branches'
import {
    createExpenseApi,
    getExpensesApi,
    type ExpenseApi,
} from '../../services/expenses'

const CATEGORIES = [
    'Listrik',
    'Air',
    'Internet',
    'Perbaikan umum',
    'Lainnya',
] as const

const ACTIVE_BRANCH_KEY = 'aprilia_kost_active_branch'
const ALL_BRANCHES = 'ALL'

const formatRupiah = (value: number) =>
    new Intl.NumberFormat('id-ID', {
        style: 'currency',
        currency: 'IDR',
        maximumFractionDigits: 0,
    }).format(value || 0)

const localDateString = (date: Date) => {
    const year = date.getFullYear()
    const month = String(date.getMonth() + 1).padStart(2, '0')
    const day = String(date.getDate()).padStart(2, '0')
    return `${year}-${month}-${day}`
}

const initialForm = () => ({
    branchId: '',
    date: localDateString(new Date()),
    category: 'Listrik',
    amount: '',
    description: '',
})

const expenseDateValue = (value: string) => String(value || '').slice(0, 10)

function ExpensesPage() {
    const [branches, setBranches] = useState<BranchApi[]>([])
    const [branchesLoaded, setBranchesLoaded] = useState(false)
    const [expenses, setExpenses] = useState<ExpenseApi[]>([])
    const [activeBranch, setActiveBranch] = useState(
        () => localStorage.getItem(ACTIVE_BRANCH_KEY) || ALL_BRANCHES,
    )

    const [startDate, setStartDate] = useState('')
    const [endDate, setEndDate] = useState('')
    const [search, setSearch] = useState('')

    const [showForm, setShowForm] = useState(false)
    const [form, setForm] = useState(initialForm)
    const [formError, setFormError] = useState('')
    const [pageError, setPageError] = useState('')
    const [feedback, setFeedback] = useState('')
    const [loading, setLoading] = useState(true)
    const [saving, setSaving] = useState(false)

    const activeBranchId = useMemo(() => {
        if (activeBranch === ALL_BRANCHES) return undefined
        return branches.find((branch) => branch.BranchCode === activeBranch)?.BranchId
    }, [branches, activeBranch])

    const availableBranches = useMemo(() => {
        if (activeBranch === ALL_BRANCHES) return branches
        return branches.filter((branch) => branch.BranchCode === activeBranch)
    }, [branches, activeBranch])

    const invalidDateRange = Boolean(startDate && endDate && startDate > endDate)

    useEffect(() => {
        let cancelled = false

        getBranchesApi()
            .then((data) => {
                if (!cancelled) {
                    setBranches(data)
                    setPageError('')
                }
            })
            .catch((error: unknown) => {
                if (!cancelled) {
                    setPageError(
                        error instanceof Error
                            ? error.message
                            : 'Daftar cabang gagal dimuat.',
                    )
                }
            })
            .finally(() => {
                if (!cancelled) setBranchesLoaded(true)
            })

        return () => {
            cancelled = true
        }
    }, [])

    useEffect(() => {
        const handleBranchChange = (event: Event) => {
            const customEvent = event as CustomEvent<{ branchCode?: string }>
            const nextBranch =
                customEvent.detail?.branchCode ||
                localStorage.getItem(ACTIVE_BRANCH_KEY) ||
                ALL_BRANCHES
            setActiveBranch(nextBranch)
            setFeedback('')
        }

        const handleStorageChange = (event: StorageEvent) => {
            if (event.key === ACTIVE_BRANCH_KEY || event.key === null) {
                setActiveBranch(
                    localStorage.getItem(ACTIVE_BRANCH_KEY) || ALL_BRANCHES,
                )
            }
        }

        window.addEventListener('aprilia-kost-branch-change', handleBranchChange)
        window.addEventListener('storage', handleStorageChange)

        return () => {
            window.removeEventListener('aprilia-kost-branch-change', handleBranchChange)
            window.removeEventListener('storage', handleStorageChange)
        }
    }, [])

    useEffect(() => {
        if (!branchesLoaded) return

        if (invalidDateRange) {
            setLoading(false)
            return
        }

        if (activeBranch !== ALL_BRANCHES && !activeBranchId) {
            setExpenses([])
            setLoading(false)
            setPageError('Cabang aktif tidak ditemukan. Pilih kembali cabang yang tersedia.')
            return
        }

        let cancelled = false
        setLoading(true)
        setPageError('')

        getExpensesApi({
            branchId: activeBranchId,
            startDate: startDate || undefined,
            endDate: endDate || undefined,
        })
            .then((data) => {
                if (!cancelled) setExpenses(data)
            })
            .catch((error: unknown) => {
                if (!cancelled) {
                    setPageError(
                        error instanceof Error
                            ? error.message
                            : 'Daftar pengeluaran gagal dimuat.',
                    )
                }
            })
            .finally(() => {
                if (!cancelled) setLoading(false)
            })

        return () => {
            cancelled = true
        }
    }, [branchesLoaded, activeBranch, activeBranchId, startDate, endDate, invalidDateRange])

    const filteredExpenses = useMemo(() => {
        const keyword = search.toLowerCase().trim()
        return expenses.filter((expense) => {
            const matchesSearch =
                !keyword ||
                expense.Category.toLowerCase().includes(keyword) ||
                expense.Description.toLowerCase().includes(keyword) ||
                expense.BranchName.toLowerCase().includes(keyword) ||
                (expense.RecordedByName || '').toLowerCase().includes(keyword)
            return matchesSearch
        })
    }, [expenses, search])

    const totalExpense = filteredExpenses.reduce(
        (total, expense) => total + Number(expense.Amount || 0),
        0,
    )

    const activeBranchName =
        activeBranch === ALL_BRANCHES
            ? 'Semua Cabang'
            : branches.find((branch) => branch.BranchCode === activeBranch)?.Name || activeBranch

    const openAddForm = () => {
        setForm({
            ...initialForm(),
            branchId:
                activeBranch === ALL_BRANCHES
                    ? branches[0]?.BranchId || ''
                    : activeBranchId || '',
        })
        setFormError('')
        setPageError('')
        setFeedback('')
        setShowForm(true)
    }

    const closeForm = () => {
        if (saving) return
        setShowForm(false)
        setForm(initialForm())
        setFormError('')
    }

    const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
        event.preventDefault()
        if (saving) return

        setFormError('')
        setPageError('')
        setFeedback('')

        const branchId = activeBranch === ALL_BRANCHES ? form.branchId : activeBranchId
        const amount = Number(form.amount)

        if (!branchId || !branches.some((branch) => branch.BranchId === branchId)) {
            setFormError('Cabang wajib dipilih dan harus tersedia.')
            return
        }
        if (activeBranch !== ALL_BRANCHES && branchId !== activeBranchId) {
            setFormError('Cabang pengeluaran tidak sesuai dengan Cabang Aktif.')
            return
        }
        if (!form.date) {
            setFormError('Tanggal pengeluaran wajib diisi.')
            return
        }
        if (!form.category.trim() || form.category.trim().length > 50) {
            setFormError('Kategori wajib diisi dan maksimal 50 karakter.')
            return
        }
        if (!Number.isSafeInteger(amount) || amount <= 0) {
            setFormError('Nominal harus berupa angka bulat lebih dari 0.')
            return
        }
        if (!form.description.trim()) {
            setFormError('Keterangan pengeluaran wajib diisi.')
            return
        }
        if (form.description.trim().length > 1000) {
            setFormError('Keterangan maksimal 1000 karakter.')
            return
        }

        setSaving(true)
        try {
            await createExpenseApi({
                branchId,
                expenseDate: form.date,
                category: form.category.trim(),
                amount,
                description: form.description.trim(),
            })

            setShowForm(false)
            setForm(initialForm())
            setFeedback('Pengeluaran berhasil dicatat ke database.')

            try {
                const refreshed = await getExpensesApi({
                    branchId: activeBranchId,
                    startDate: startDate || undefined,
                    endDate: endDate || undefined,
                })
                setExpenses(refreshed)
            } catch (refreshError) {
                setPageError(
                    refreshError instanceof Error
                        ? `Pengeluaran sudah tersimpan, tetapi daftar gagal dimuat ulang: ${refreshError.message}`
                        : 'Pengeluaran sudah tersimpan, tetapi daftar gagal dimuat ulang.',
                )
            }
        } catch (error) {
            setFormError(
                error instanceof Error
                    ? error.message
                    : 'Pengeluaran gagal dicatat. Silakan coba kembali.',
            )
        } finally {
            setSaving(false)
        }
    }

    const resetFilters = () => {
        setStartDate('')
        setEndDate('')
        setSearch('')
    }

    const handleRefresh = async () => {
        if (invalidDateRange) return
        setLoading(true)
        setPageError('')
        try {
            const refreshed = await getExpensesApi({
                branchId: activeBranchId,
                startDate: startDate || undefined,
                endDate: endDate || undefined,
            })
            setExpenses(refreshed)
        } catch (error) {
            setPageError(
                error instanceof Error
                    ? error.message
                    : 'Daftar pengeluaran gagal dimuat.',
            )
        } finally {
            setLoading(false)
        }
    }

    return (
        <OwnerLayout>
            <div className="expenses-page">
                <div className="expenses-breadcrumb">
                    Dashboard <span>/</span> Keuangan <span>/</span>
                    <strong>Pengeluaran</strong>
                </div>

                <div className="expenses-heading">
                    <div>
                        <h1>Pengeluaran</h1>
                        <p>
                            Catat dan pantau pengeluaran operasional seluruh cabang kost.
                        </p>
                        <small>
                            Cabang Aktif: <strong>{activeBranchName}</strong>
                        </small>
                    </div>

                    <button
                        type="button"
                        className="expenses-add-button"
                        onClick={openAddForm}
                        disabled={branches.length === 0 || loading}
                    >
                        <Plus size={18} />
                        Tambah Pengeluaran
                    </button>
                </div>

                {feedback && (
                    <div className="expenses-feedback">
                        <CheckCircle2 size={17} />
                        <span>{feedback}</span>
                        <button type="button" onClick={() => setFeedback('')} aria-label="Tutup pesan">
                            <X size={15} />
                        </button>
                    </div>
                )}

                {pageError && (
                    <p className="expenses-error">
                        <AlertTriangle size={15} /> {pageError}
                    </p>
                )}

                <div className="expenses-summary-card">
                    <div className="expenses-summary-icon">
                        <Wallet size={25} />
                    </div>
                    <div className="expenses-summary-content">
                        <span>Total Pengeluaran</span>
                        <h2>{formatRupiah(totalExpense)}</h2>
                        <p>{filteredExpenses.length} catatan pengeluaran sesuai filter</p>
                    </div>
                </div>

                <section className="expenses-filter-section">
                    <div className="expenses-section-heading">
                        <div>
                            <h2>Filter Pengeluaran</h2>
                            <p>Pilih rentang tanggal untuk melihat pengeluaran tertentu.</p>
                        </div>
                    </div>

                    <div className="expenses-filter-grid">
                        <div className="expenses-field">
                            <label htmlFor="expense-start-date">Tanggal Awal</label>
                            <div className="expenses-input-icon">
                                <CalendarDays size={17} />
                                <input
                                    id="expense-start-date"
                                    type="date"
                                    value={startDate}
                                    max={endDate || undefined}
                                    onChange={(event) => setStartDate(event.target.value)}
                                />
                            </div>
                        </div>

                        <div className="expenses-field">
                            <label htmlFor="expense-end-date">Tanggal Akhir</label>
                            <div className="expenses-input-icon">
                                <CalendarDays size={17} />
                                <input
                                    id="expense-end-date"
                                    type="date"
                                    value={endDate}
                                    min={startDate || undefined}
                                    onChange={(event) => setEndDate(event.target.value)}
                                />
                            </div>
                        </div>

                        <div className="expenses-field expenses-search-field">
                            <label htmlFor="expense-search">Cari Pengeluaran</label>
                            <div className="expenses-input-icon">
                                <Search size={17} />
                                <input
                                    id="expense-search"
                                    type="text"
                                    placeholder="Cari kategori, cabang, atau keterangan..."
                                    value={search}
                                    onChange={(event) => setSearch(event.target.value)}
                                />
                            </div>
                        </div>

                        <div className="expenses-filter-actions">
                            <button type="button" className="expenses-reset-button" onClick={resetFilters}>
                                Reset Filter
                            </button>
                            <button type="button" className="expenses-reset-button" onClick={handleRefresh} disabled={loading || invalidDateRange} title="Muat ulang data">
                                <RefreshCw size={15} /> Muat Ulang
                            </button>
                        </div>
                    </div>

                    {invalidDateRange && (
                        <p className="expenses-error">Tanggal awal tidak boleh melewati tanggal akhir.</p>
                    )}
                </section>

                <section className="expenses-table-section">
                    <div className="expenses-section-heading">
                        <div>
                            <h2>Daftar Pengeluaran</h2>
                            <p>Riwayat pengeluaran operasional dari database.</p>
                        </div>
                    </div>

                    <div className="expenses-table-wrapper">
                        <table className="expenses-table">
                            <thead>
                                <tr>
                                    <th>No.</th>
                                    <th>Tanggal</th>
                                    <th>Cabang</th>
                                    <th>Kategori</th>
                                    <th>Keterangan</th>
                                    <th>Nominal</th>
                                    <th>Dicatat Oleh</th>
                                </tr>
                            </thead>
                            <tbody>
                                {loading ? (
                                    <tr>
                                        <td colSpan={7} className="expenses-empty">Memuat data pengeluaran...</td>
                                    </tr>
                                ) : filteredExpenses.length > 0 ? (
                                    filteredExpenses.map((expense, index) => (
                                        <tr key={expense.ExpenseId}>
                                            <td>{index + 1}</td>
                                            <td>
                                                {new Date(`${expenseDateValue(expense.ExpenseDate)}T00:00:00`).toLocaleDateString('id-ID', {
                                                    day: '2-digit', month: 'short', year: 'numeric',
                                                })}
                                            </td>
                                            <td>{expense.BranchName}</td>
                                            <td><span className="expenses-category-badge">{expense.Category}</span></td>
                                            <td className="expenses-description-cell">{expense.Description}</td>
                                            <td className="expenses-amount-cell">{formatRupiah(Number(expense.Amount || 0))}</td>
                                            <td>{expense.RecordedByName || '-'}</td>
                                        </tr>
                                    ))
                                ) : (
                                    <tr>
                                        <td colSpan={7} className="expenses-empty">
                                            <ReceiptText size={35} />
                                            <strong>Tidak Ada Data Pengeluaran</strong>
                                            <span>Belum ada pengeluaran yang sesuai dengan filter.</span>
                                        </td>
                                    </tr>
                                )}
                            </tbody>
                            {!loading && filteredExpenses.length > 0 && (
                                <tfoot>
                                    <tr>
                                        <td colSpan={5}>Total Pengeluaran</td>
                                        <td className="expenses-amount-cell">{formatRupiah(totalExpense)}</td>
                                        <td></td>
                                    </tr>
                                </tfoot>
                            )}
                        </table>
                    </div>
                    <p className="expenses-note">
                        Catatan pengeluaran hanya dapat ditambahkan. Fitur ubah dan hapus belum tersedia pada API backend.
                    </p>
                </section>

                {showForm && (
                    <div className="expenses-modal-overlay" onClick={closeForm}>
                        <div className="expenses-modal" onClick={(event) => event.stopPropagation()}>
                            <div className="expenses-modal-header">
                                <div>
                                    <h2>Tambah Pengeluaran</h2>
                                    <p>Lengkapi informasi pengeluaran operasional kost.</p>
                                </div>
                                <button type="button" onClick={closeForm} className="expenses-modal-close" aria-label="Tutup formulir" disabled={saving}>
                                    <X size={20} />
                                </button>
                            </div>

                            <form onSubmit={handleSubmit}>
                                <div className="expenses-form-grid">
                                    <div className="expenses-field">
                                        <label htmlFor="expense-branch">Cabang <span>*</span></label>
                                        <select
                                            id="expense-branch"
                                            value={form.branchId}
                                            onChange={(event) => setForm({ ...form, branchId: event.target.value })}
                                            disabled={activeBranch !== ALL_BRANCHES || saving}
                                            required
                                        >
                                            <option value="">Pilih Cabang</option>
                                            {availableBranches.map((branch) => (
                                                <option key={branch.BranchId} value={branch.BranchId}>{branch.Name}</option>
                                            ))}
                                        </select>
                                    </div>

                                    <div className="expenses-field">
                                        <label htmlFor="expense-date">Tanggal <span>*</span></label>
                                        <input
                                            id="expense-date"
                                            type="date"
                                            value={form.date}
                                            onChange={(event) => setForm({ ...form, date: event.target.value })}
                                            required
                                            disabled={saving}
                                        />
                                    </div>

                                    <div className="expenses-field">
                                        <label htmlFor="expense-category">Kategori <span>*</span></label>
                                        <select
                                            id="expense-category"
                                            value={form.category}
                                            onChange={(event) => setForm({ ...form, category: event.target.value })}
                                            required
                                            disabled={saving}
                                        >
                                            {CATEGORIES.map((category) => (
                                                <option key={category} value={category}>{category}</option>
                                            ))}
                                        </select>
                                    </div>

                                    <div className="expenses-field">
                                        <label htmlFor="expense-amount">Nominal (Rp) <span>*</span></label>
                                        <input
                                            id="expense-amount"
                                            type="number"
                                            min="1"
                                            step="1"
                                            placeholder="Contoh: 250000"
                                            value={form.amount}
                                            onChange={(event) => setForm({ ...form, amount: event.target.value })}
                                            required
                                            disabled={saving}
                                        />
                                    </div>

                                    <div className="expenses-field expenses-description-field">
                                        <label htmlFor="expense-description">Keterangan <span>*</span></label>
                                        <textarea
                                            id="expense-description"
                                            rows={4}
                                            maxLength={1000}
                                            placeholder="Tuliskan detail pengeluaran..."
                                            value={form.description}
                                            onChange={(event) => setForm({ ...form, description: event.target.value })}
                                            required
                                            disabled={saving}
                                        />
                                        <small>{form.description.length}/1000 karakter</small>
                                    </div>
                                </div>

                                {formError && <p className="expenses-error"><AlertTriangle size={15} /> {formError}</p>}
                                {branches.length === 0 && (
                                    <p className="expenses-error">Belum ada cabang. Tambahkan cabang terlebih dahulu melalui menu Cabang &amp; Kamar.</p>
                                )}

                                <div className="expenses-form-actions">
                                    <button type="button" className="expenses-cancel-button" onClick={closeForm} disabled={saving}>Batal</button>
                                    <button type="submit" className="expenses-save-button" disabled={saving || availableBranches.length === 0}>
                                        {saving ? 'Menyimpan...' : 'Simpan Pengeluaran'}
                                    </button>
                                </div>
                            </form>
                        </div>
                    </div>
                )}
            </div>
        </OwnerLayout>
    )
}

export default ExpensesPage
