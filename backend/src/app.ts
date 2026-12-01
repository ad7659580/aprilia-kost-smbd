import express from 'express';
import cors from 'cors';
import apiRouter from './routes';
import { errorHandler } from './core/errors/errorHandler';
import { getDbPool } from './core/database/pool';

const app = express();

// Middlewares dasar
app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Healthcheck endpoint (PRD Bab 8.5)
app.get('/api/v1/health', async (req, res) => {
  let dbStatus = 'disconnected';
  try {
    const pool = await getDbPool();
    if (pool.connected) {
      dbStatus = 'connected';
    }
  } catch (err) {
    dbStatus = 'error';
  }

  res.status(200).json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
    database: dbStatus
  });
});

// Mount router utama /api/v1
app.use('/api/v1', apiRouter);

// 404 handler untuk rute yang tidak terdaftar
app.use((req, res) => {
  res.status(404).json({
    status: 'error',
    code: 'ERR-ROUTE-01',
    message: `Rute ${req.method} ${req.path} tidak ditemukan`
  });
});

// Global Error Handler
app.use(errorHandler);

export default app;
