import { Response } from 'express';

export interface ApiResponse<T = any> {
  status: 'success';
  data: T;
  message: string;
  errors: null;
  meta: Record<string, any> | null;
}

export function sendSuccess<T = any>(
  res: Response,
  data: T,
  message: string = 'Operasi berhasil',
  statusCode: number = 200,
  meta: Record<string, any> | null = null
): Response {
  return res.status(statusCode).json({
    status: 'success',
    data,
    message,
    errors: null,
    meta
  });
}
