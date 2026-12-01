import { apiRequest } from './api'

export interface FinanceReportRowApi {
    BranchId: string
    BranchName: string
    PaidRent: number
    DPApplied: number
    DPForfeited: number
    Arrears: number
    Expenses: number
    NetIncome: number
    PaidRentMonth: number
    DPAppliedMonth: number
    DPForfeitedMonth: number
    ArrearsMonth: number
    ExpensesMonth: number
    NetIncomeMonth: number
    DPReceivedCum: number
    DPReceivedMonth: number
    MonthStart: string
    MonthEnd: string
}

/** Laporan backend bersumber dari dbo.v_finance_by_branch. */
export function getFinanceReportApi(
    branchId?: string,
): Promise<FinanceReportRowApi[]> {
    const params = new URLSearchParams()
    if (branchId) params.set('branchId', branchId)

    const query = params.toString()
    return apiRequest<FinanceReportRowApi[]>(
        `/reports/finance${query ? `?${query}` : ''}`,
    )
}
