import { getDbPool, mssql } from '../../core/database/pool';

export class ReportsService {
  async getFinanceReport(branchId?: string) {
    const pool = await getDbPool();
    const req = pool.request();

    let sql = `
      SELECT BranchId, BranchName,
             PaidRent, DPApplied, DPForfeited, Arrears, Expenses,
             (PaidRent + DPApplied + DPForfeited - Expenses) AS NetIncome,
             PaidRentMonth, DPAppliedMonth, DPForfeitedMonth, ArrearsMonth, ExpensesMonth,
             (PaidRentMonth + DPAppliedMonth + DPForfeitedMonth - ExpensesMonth) AS NetIncomeMonth,
             DPReceivedCum, DPReceivedMonth, MonthStart, MonthEnd
      FROM dbo.v_finance_by_branch
      WHERE 1=1
    `;

    if (branchId) {
      req.input('branchId', mssql.UniqueIdentifier, branchId);
      sql += ' AND BranchId = @branchId';
    }

    sql += ' ORDER BY BranchName';
    const result = await req.query(sql);
    return result.recordset;
  }
}

export const reportsService = new ReportsService();
