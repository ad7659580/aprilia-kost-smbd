import { apiRequest } from './api'

export interface ExpenseApi {
    ExpenseId: string
    BranchId: string
    BranchName: string
    ExpenseDate: string
    Category: string
    Amount: number | string
    Description: string
    RecordedBy: string
    RecordedByName: string
}

export interface ExpenseFiltersApi {
    branchId?: string
    startDate?: string
    endDate?: string
}

export interface CreateExpensePayloadApi {
    branchId: string
    expenseDate: string
    category: string
    amount: number
    description: string
}

// Mengambil daftar pengeluaran langsung dari backend.
export function getExpensesApi(
    filters: ExpenseFiltersApi = {},
): Promise<ExpenseApi[]> {
    const params = new URLSearchParams()

    if (filters.branchId) params.set('branchId', filters.branchId)
    if (filters.startDate) params.set('startDate', filters.startDate)
    if (filters.endDate) params.set('endDate', filters.endDate)

    const query = params.toString()
    return apiRequest<ExpenseApi[]>(`/expenses${query ? `?${query}` : ''}`)
}

// Menambahkan pengeluaran baru ke database.
export function createExpenseApi(
    payload: CreateExpensePayloadApi,
): Promise<ExpenseApi> {
    return apiRequest<ExpenseApi>('/expenses', {
        method: 'POST',
        body: JSON.stringify(payload),
    })
}
