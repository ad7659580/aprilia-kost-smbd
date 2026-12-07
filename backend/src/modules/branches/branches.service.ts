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

  /**
   * Menghapus cabang hanya jika belum memiliki data turunan (kamar, pengeluaran, pelanggaran).
   * Baris pengaturan_sistem cabang (konfigurasi, bukan riwayat transaksi) ikut dihapus
   * dalam transaksi yang sama. Cabang yang sudah dipakai tidak dihapus agar riwayat tetap utuh.
   */
  async deleteBranch(id: string, actorId: string) {
    const branch = await this.getBranchById(id);
    const pool = await getDbPool();

    const usage = await pool
      .request()
      .input('id', mssql.UniqueIdentifier, id)
      .query(`
        SELECT
          (SELECT COUNT(*) FROM dbo.kamar WHERE BranchId = @id) AS Rooms,
          (SELECT COUNT(*) FROM dbo.pengeluaran WHERE BranchId = @id) AS Expenses,
          (SELECT COUNT(*) FROM dbo.pelanggaran_penghuni WHERE BranchId = @id) AS Violations
      `);
    const u = usage.recordset[0];
    const blockers: string[] = [];
    if (u.Rooms > 0) blockers.push(`${u.Rooms} kamar`);
    if (u.Expenses > 0) blockers.push(`${u.Expenses} data pengeluaran`);
    if (u.Violations > 0) blockers.push(`${u.Violations} data pelanggaran`);

    if (blockers.length > 0) {
      throw new AppError(
        409,
        'ERR-BRANCH-03',
        `Cabang tidak dapat dihapus karena masih memiliki ${blockers.join(', ')}. Hapus kamar terlebih dahulu; cabang dengan riwayat transaksi tidak dapat dihapus.`,
        { rooms: u.Rooms, expenses: u.Expenses, violations: u.Violations }
      );
    }

    const tx = new mssql.Transaction(pool);
    await tx.begin();
    try {
      await new mssql.Request(tx)
        .input('id', mssql.UniqueIdentifier, id)
        .query(`
          DELETE FROM dbo.pengaturan_sistem WHERE BranchId = @id;
          DELETE FROM dbo.cabang WHERE BranchId = @id;
        `);
      // Catat penghapusan cabang ke audit log dalam transaksi yang sama.
      await new mssql.Request(tx)
        .input('actorId', mssql.UniqueIdentifier, actorId)
        .input('resId', mssql.UniqueIdentifier, id)
        .input('details', mssql.NVarChar(mssql.MAX), JSON.stringify({
          branchCode: (branch as any)?.BranchCode ?? null,
          name: (branch as any)?.Name ?? null,
        }))
        .query(`
          INSERT INTO dbo.audit_logs (AuditId, ActorType, ActorId, EventType, ResourceType, ResourceId, OccurredAt, Result, Details)
          VALUES (NEWID(), N'SUPER_ADMIN', @actorId, N'DELETE_BRANCH', N'cabang', @resId, SYSDATETIME(), N'SUCCESS', @details)
        `);
      await tx.commit();
    } catch (error) {
      try { await tx.rollback(); } catch (_) { }
      throw error;
    }
    return { branchId: id, message: 'Cabang berhasil dihapus' };
  }
}

export const branchesService = new BranchesService();
