import cron from 'node-cron';
import { mssql } from '../database/pool';
import { withActorContext } from '../database/sessionContext';

/**
 * Job Terjadwal Harian (PRD Bab 6.6):
 * Setiap hari pukul 00.05 WIB, node-cron memanggil sp_mark_overdue_invoices
 * Menggunakan sp_getapplock agar tidak berjalan ganda pada cluster/multi-instance
 */
export function startDailyOverdueJob() {
  // Jadwal: 05 00 * * * (00:05 WIB)
  cron.schedule('5 0 * * *', async () => {
    console.log('[Cron Job] Menjalankan sp_mark_overdue_invoices (00:05 WIB)...');
    try {
      await withActorContext({ actorId: null, actorType: 'SYSTEM' }, async (transaction) => {
        // Ambil application lock
        const lockReq = new mssql.Request(transaction);
        lockReq.input('Resource', mssql.NVarChar(255), 'DailyOverdueMarkingLock');
        lockReq.input('LockMode', mssql.NVarChar(32), 'Exclusive');
        lockReq.input('LockOwner', mssql.NVarChar(32), 'Transaction');
        lockReq.input('LockTimeout', mssql.Int, 5000);
        lockReq.output('Result', mssql.Int);

        const lockRes = await lockReq.execute('sys.sp_getapplock');
        const lockStatus = lockRes.output.Result;

        // 0 = Granted, 1 = Granted after wait
        if (lockStatus < 0) {
          console.log('[Cron Job] Instance lain sedang menjalankan job overdue. Melewati proses.');
          return;
        }

        const today = new Date().toISOString().slice(0, 10);
        const execReq = new mssql.Request(transaction);
        execReq.input('p_as_of_date', mssql.Date, today);
        execReq.output('p_updated', mssql.Int);

        const execRes = await execReq.execute('dbo.sp_mark_overdue_invoices');
        const updatedCount = execRes.output.p_updated || 0;

        console.log(`[Cron Job] Selesai. Sebanyak ${updatedCount} tagihan diperbarui menjadi TUNGGAK.`);
      });
    } catch (err) {
      console.error('[Cron Job Error] Gagal memperbarui tagihan tunggakan:', err);
    }
  }, {
    timezone: 'Asia/Jakarta'
  });

  console.log('[Scheduler] Job harian penandaan tunggakan (00:05 WIB) telah diaktifkan');
}
