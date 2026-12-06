import { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';
import { AppError } from './appError';

export function errorHandler(
  err: any,
  req: Request,
  res: Response,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  next: NextFunction
) {
  // Zod Validation Error
  if (err instanceof ZodError) {
    const fieldErrors: Record<string, string> = {};
    err.errors.forEach((e) => {
      const pathKey = e.path.join('.') || 'body';
      fieldErrors[pathKey] = e.message;
    });

    res.status(422).json({
      status: 'error',
      code: 'ERR-VAL-01',
      statusCode: 422,
      error_code: 'ERR-VAL-01',
      message: 'Validasi input gagal',
      errors: fieldErrors,
      details: fieldErrors
    });
    return;
  }

  // Known AppError
  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      status: 'error',
      code: err.code,
      statusCode: err.statusCode,
      error_code: err.code,
      message: err.message,
      errors: err.details || null,
      ...(err.details ? { details: err.details } : {})
    });
    return;
  }

  // Multer File Upload Errors
  if (err.name === 'MulterError') {
    if (err.code === 'LIMIT_FILE_SIZE') {
      res.status(422).json({
        status: 'error',
        code: 'ERR-FILE-01',
        statusCode: 422,
        error_code: 'ERR-FILE-01',
        message: 'Ukuran berkas melebihi batas maksimal 5 MB',
        errors: null
      });
      return;
    }
    res.status(422).json({
      status: 'error',
      code: 'ERR-FILE-02',
      statusCode: 422,
      error_code: 'ERR-FILE-02',
      message: `Galat unggah berkas: ${err.message}`,
      errors: null
    });
    return;
  }

  // SQL Server 229: izin objek belum diberikan ke login runtime (mis. DELETE kamar/cabang).
  const sqlNumber = err?.number ?? err?.originalError?.info?.number ?? err?.originalError?.number;
  const sqlMessage: string = err?.message || '';
  if (sqlNumber === 229 || /permission was denied/i.test(sqlMessage)) {
    console.error('[Permission Error]:', sqlMessage);
    res.status(503).json({
      status: 'error',
      code: 'ERR-DB-02',
      statusCode: 503,
      error_code: 'ERR-DB-02',
      message: 'Izin database untuk operasi ini belum diberikan. Jalankan skrip db/10_grant_delete_room_branch.sql sebagai admin database.',
      errors: null
    });
    return;
  }

  // Fallback 500 Server Error
  console.error('[Unhandled Error]:', err?.stack || err?.message || err);
  res.status(500).json({
    status: 'error',
    code: 'ERR-SYS-01',
    statusCode: 500,
    error_code: 'ERR-SYS-01',
    message: 'Terjadi kesalahan internal pada server',
    errors: null
  });
}
