import crypto from 'crypto';
import { getDbPool, mssql } from '../../core/database/pool';
import { withActorContext } from '../../core/database/sessionContext';
import { AppError } from '../../core/errors/appError';

export class ExpensesService {
  async getAllExpenses(filters?: { branchId?: string; startDate?: string; endDate?: string }) {
    const pool = await getDbPool();
    const req = pool.request();

    let sql = `
      SELECT e.ExpenseId, e.BranchId, c.Name AS BranchName, e.ExpenseDate,
             e.Category, e.Amount, e.Description, e.RecordedBy, e.RecordedByActorType,
             COALESCE(o.FullName, sa.FullName) AS RecordedByName
      FROM dbo.pengeluaran e
      JOIN dbo.cabang c ON c.BranchId = e.BranchId
      -- LEFT JOIN agar pengeluaran yang dicatat Super Admin tetap tampil.
      LEFT JOIN dbo.akun_pemilik o
        ON o.OwnerId = e.RecordedBy AND e.RecordedByActorType = N'OWNER'
      LEFT JOIN dbo.akun_super_admin sa
        ON sa.SuperAdminId = e.RecordedBy AND e.RecordedByActorType = N'SUPER_ADMIN'
      WHERE 1=1
    `;

    if (filters?.branchId) {
      req.input('branchId', mssql.UniqueIdentifier, filters.branchId);
      sql += ' AND e.BranchId = @branchId';
    }
    if (filters?.startDate) {
      req.input('startDate', mssql.Date, filters.startDate);
      sql += ' AND e.ExpenseDate >= @startDate';
    }
    if (filters?.endDate) {
      req.input('endDate', mssql.Date, filters.endDate);
      sql += ' AND e.ExpenseDate <= @endDate';
    }

    sql += ' ORDER BY e.ExpenseDate DESC';
    const result = await req.query(sql);
    return result.recordset;
  }

  async createExpense(ownerId: string, data: {
    branchId: string;
    expenseDate: string;
    category: string;
    amount: number;
    description: string;
  }, actorType: 'OWNER' | 'SUPER_ADMIN' = 'OWNER') {
    const pool = await getDbPool();
    const branchCheck = await pool
      .request()
      .input('branchId', mssql.UniqueIdentifier, data.branchId)
      .query('SELECT 1 FROM dbo.cabang WHERE BranchId = @branchId');

    if (branchCheck.recordset.length === 0) {
      throw new AppError(404, 'ERR-BRANCH-01', 'Cabang tidak ditemukan');
    }

    // Wajib menggunakan withActorContext agar trg_audit_pengeluaran_insert tidak melempar galat 51041!
    return withActorContext({ actorId: ownerId, actorType }, async (tx) => {
      const req = new mssql.Request(tx);
      req.input('branchId', mssql.UniqueIdentifier, data.branchId);
      req.input('expenseDate', mssql.Date, data.expenseDate);
      req.input('category', mssql.NVarChar(50), data.category);
      req.input('amount', mssql.BigInt, data.amount);
      req.input('description', mssql.NVarChar(mssql.MAX), data.description);
      req.input('recordedBy', mssql.UniqueIdentifier, ownerId);
      req.input('recordedByActorType', mssql.NVarChar(20), actorType);

      // OUTPUT tanpa INTO tidak diizinkan pada tabel yang memiliki trigger aktif (trg_audit_pengeluaran_*),
      // sehingga ExpenseId dibuat terlebih dahulu lalu baris dibaca ulang setelah INSERT.
      req.input('expenseId', mssql.UniqueIdentifier, crypto.randomUUID());
      const result = await req.query(`
        INSERT INTO dbo.pengeluaran (ExpenseId, BranchId, ExpenseDate, Category, Amount, Description, RecordedBy, RecordedByActorType)
        VALUES (@expenseId, @branchId, @expenseDate, @category, @amount, @description, @recordedBy, @recordedByActorType);

        SELECT * FROM dbo.pengeluaran WHERE ExpenseId = @expenseId;
      `);

      return result.recordset[0];
    });
  }
}

export const expensesService = new ExpensesService();
