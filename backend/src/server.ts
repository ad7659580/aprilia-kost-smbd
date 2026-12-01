import app from './app';
import { env } from './config/env';
import { getDbPool, closeDbPool } from './core/database/pool';
import { startDailyOverdueJob } from './core/cron/scheduler';

async function bootstrap() {
  try {
    console.log(`[Init] Memulai Sistem Informasi Aprilia Kost Backend (${env.NODE_ENV})...`);

    // Inisialisasi pool database
    try {
      await getDbPool();
    } catch (dbErr) {
      console.warn('[Init] Database SQL Server belum terhubung saat startup. Koneksi akan dicoba ulang saat ada request.');
    }

    // Inisialisasi cron scheduler
    startDailyOverdueJob();

    const server = app.listen(env.PORT, () => {
      console.log(`[Server] Backend aktif dan mendengarkan pada port ${env.PORT}`);
      console.log(`[Server] Healthcheck: http://localhost:${env.PORT}/api/v1/health`);
    });

    // Graceful Shutdown
    const shutdown = async (signal: string) => {
      console.log(`\n[Server] Menerima sinyal ${signal}. Menutup server secara aman...`);
      server.close(async () => {
        await closeDbPool();
        console.log('[Server] Seluruh proses telah dihentikan dengan aman.');
        process.exit(0);
      });
    };

    process.on('SIGINT', () => shutdown('SIGINT'));
    process.on('SIGTERM', () => shutdown('SIGTERM'));
  } catch (err) {
    console.error('[Fatal Error] Gagal memulai server:', err);
    process.exit(1);
  }
}

bootstrap();
