import { getDbPool, mssql } from '../../core/database/pool';
import { AppError } from '../../core/errors/appError';

export class SettingsService {
  async getSettingsByBranchId(branchId: string) {
    const pool = await getDbPool();
    const result = await pool
      .request()
      .input('branchId', mssql.UniqueIdentifier, branchId)
      .query(`
        SELECT SettingId, BranchId, ConfirmationDays, CancellationDays, ReminderDays, BankAccount, OwnerWhatsApp
        FROM dbo.pengaturan_sistem
        WHERE BranchId = @branchId
      `);

    if (result.recordset.length === 0) {
      throw new AppError(404, 'ERR-SETTING-01', 'Pengaturan cabang tidak ditemukan');
    }
    return result.recordset[0];
  }

  async updateSettings(
    branchId: string,
    data: Partial<{ confirmationDays: number; cancellationDays: number; reminderDays: number; bankAccount: string; ownerWhatsApp: string | null }>
  ) {
    const pool = await getDbPool();
    const existing = await this.getSettingsByBranchId(branchId);

    const confirmation = data.confirmationDays ?? existing.ConfirmationDays;
    const cancellation = data.cancellationDays ?? existing.CancellationDays;
    const reminder = data.reminderDays ?? existing.ReminderDays;
    const bank = data.bankAccount ?? existing.BankAccount;
    const wa = data.ownerWhatsApp !== undefined ? data.ownerWhatsApp : existing.OwnerWhatsApp;

    const result = await pool
      .request()
      .input('branchId', mssql.UniqueIdentifier, branchId)
      .input('conf', mssql.Int, confirmation)
      .input('canc', mssql.Int, cancellation)
      .input('rem', mssql.Int, reminder)
      .input('bank', mssql.NVarChar(50), bank)
      .input('wa', mssql.NVarChar(15), wa)
      .query(`
        UPDATE dbo.pengaturan_sistem
        SET ConfirmationDays = @conf,
            CancellationDays = @canc,
            ReminderDays = @rem,
            BankAccount = @bank,
            OwnerWhatsApp = @wa
        OUTPUT inserted.*
        WHERE BranchId = @branchId
      `);

    return result.recordset[0];
  }
}

export const settingsService = new SettingsService();
