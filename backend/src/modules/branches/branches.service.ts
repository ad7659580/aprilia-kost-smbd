import { getDbPool, mssql } from '../../core/database/pool';
import { AppError } from '../../core/errors/appError';

export class BranchesService {
  async getAllBranches() {
    const pool = await getDbPool();
    const result = await pool.request().query(`
      SELECT c.BranchId, c.BranchCode, c.Name, c.Address, c.BoardingType,
             COUNT(k.RoomId) AS TotalRooms
      FROM dbo.cabang c
      LEFT JOIN dbo.kamar k ON k.BranchId = c.BranchId
      GROUP BY c.BranchId, c.BranchCode, c.Name, c.Address, c.BoardingType
      ORDER BY c.BranchCode
    `);
    return result.recordset;
  }

  async getBranchById(id: string) {
    const pool = await getDbPool();
    const result = await pool
      .request()
      .input('id', mssql.UniqueIdentifier, id)
      .query(`
        SELECT BranchId, BranchCode, Name, Address, BoardingType
        FROM dbo.cabang
        WHERE BranchId = @id
      `);

    if (result.recordset.length === 0) {
      throw new AppError(404, 'ERR-BRANCH-02', 'Cabang tidak ditemukan');
    }
    return result.recordset[0];
  }

  async createBranch(data: { branchCode: string; name: string; address: string; boardingType: 'PUTRA' | 'PUTRI' | 'CAMPUR' }) {
    const pool = await getDbPool();

    // Cek duplikasi kode cabang
    const check = await pool
      .request()
      .input('code', mssql.NVarChar(20), data.branchCode)
      .query('SELECT 1 FROM dbo.cabang WHERE BranchCode = @code');

    if (check.recordset.length > 0) {
      throw new AppError(409, 'ERR-BRANCH-01', 'Kode cabang sudah digunakan');
    }

    const insertResult = await pool
      .request()
      .input('code', mssql.NVarChar(20), data.branchCode)
      .input('name', mssql.NVarChar(100), data.name)
      .input('address', mssql.NVarChar(mssql.MAX), data.address)
      .input('type', mssql.NVarChar(10), data.boardingType)
      .query(`
        INSERT INTO dbo.cabang (BranchId, BranchCode, Name, Address, BoardingType)
        OUTPUT inserted.*
        VALUES (NEWID(), @code, @name, @address, @type)
      `);

    const newBranch = insertResult.recordset[0];

    // Otomatis buat pengaturan sistem default untuk cabang baru
    await pool
      .request()
      .input('branchId', mssql.UniqueIdentifier, newBranch.BranchId)
      .query(`
        INSERT INTO dbo.pengaturan_sistem (SettingId, BranchId, ConfirmationDays, CancellationDays, ReminderDays, BankAccount)
        VALUES (NEWID(), @branchId, 1, 7, 14, N'-')
      `);

    return newBranch;
  }

  async updateBranch(id: string, data: Partial<{ branchCode: string; name: string; address: string; boardingType: 'PUTRA' | 'PUTRI' | 'CAMPUR' }>) {
    const pool = await getDbPool();

    const existing = await this.getBranchById(id);

    if (data.branchCode && data.branchCode !== existing.BranchCode) {
      const check = await pool
        .request()
        .input('code', mssql.NVarChar(20), data.branchCode)
        .input('id', mssql.UniqueIdentifier, id)
        .query('SELECT 1 FROM dbo.cabang WHERE BranchCode = @code AND BranchId <> @id');

      if (check.recordset.length > 0) {
        throw new AppError(409, 'ERR-BRANCH-01', 'Kode cabang sudah digunakan');
      }
    }

    const updated = await pool
      .request()
      .input('id', mssql.UniqueIdentifier, id)
      .input('code', mssql.NVarChar(20), data.branchCode || existing.BranchCode)
      .input('name', mssql.NVarChar(100), data.name || existing.Name)
      .input('address', mssql.NVarChar(mssql.MAX), data.address || existing.Address)
      .input('type', mssql.NVarChar(10), data.boardingType || existing.BoardingType)
      .query(`
        UPDATE dbo.cabang
        SET BranchCode = @code, Name = @name, Address = @address, BoardingType = @type
        OUTPUT inserted.*
        WHERE BranchId = @id
      `);

    return updated.recordset[0];
  }
}

export const branchesService = new BranchesService();
