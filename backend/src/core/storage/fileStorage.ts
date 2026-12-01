import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { env } from '../../config/env';
import { AppError } from '../errors/appError';

export type SupportedFileType = 'jpg' | 'png' | 'pdf';

const MIME_MAP: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.pdf': 'application/pdf'
};

/**
 * Mendeteksi tipe file berdasarkan magic bytes buffer (bukan ekstensi atau header HTTP).
 */
export function detectFileType(buffer: Buffer): SupportedFileType | null {
  if (!Buffer.isBuffer(buffer) || buffer.length < 4) {
    return null;
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'jpg';
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'png';
  }

  // PDF: 25 50 44 46 (%PDF)
  if (
    buffer[0] === 0x25 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x44 &&
    buffer[3] === 0x46
  ) {
    return 'pdf';
  }

  return null;
}

function getStorageRoot(): string {
  return path.resolve(process.cwd(), env.STORAGE_PATH);
}

/**
 * Menyimpan buffer ke direktori storage privat dengan validasi magic bytes dan ukuran maksimum.
 * Mengembalikan path relatif terhadap STORAGE_PATH (menggunakan '/').
 */
export function saveFileToStorage(buffer: Buffer, subDir: 'proofs' | 'complaints' | 'rooms' | 'receipts'): string {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new AppError(422, 'ERR-FILE-01', 'Berkas kosong atau tidak valid');
  }

  const maxBytes = env.MAX_FILE_SIZE_MB * 1024 * 1024;
  if (buffer.length > maxBytes) {
    throw new AppError(413, 'ERR-FILE-02', `Ukuran berkas melebihi batas maksimum ${env.MAX_FILE_SIZE_MB} MB`);
  }

  const fileType = detectFileType(buffer);
  if (!fileType) {
    throw new AppError(422, 'ERR-FILE-01', 'Format berkas tidak didukung. Gunakan JPG, PNG, atau PDF');
  }

  const storageRoot = getStorageRoot();
  const safeSubDir = path.basename(subDir);
  const targetDir = path.resolve(storageRoot, 'privat', safeSubDir);

  if (!targetDir.startsWith(storageRoot)) {
    throw new AppError(400, 'ERR-FILE-03', 'Direktori penyimpanan tidak valid');
  }

  fs.mkdirSync(targetDir, { recursive: true });

  const fileName = `${crypto.randomUUID()}.${fileType}`;
  const fullPath = path.join(targetDir, fileName);
  fs.writeFileSync(fullPath, buffer);

  return path.posix.join('privat', safeSubDir, fileName);
}

/**
 * Membuka ReadStream berkas dari storage dengan proteksi path traversal.
 */
export function getFileStreamFromStorage(relativePath: string): {
  fullPath: string;
  mimeType: string;
  stream: fs.ReadStream;
} {
  if (!relativePath || typeof relativePath !== 'string') {
    throw new AppError(404, 'ERR-FILE-04', 'Berkas tidak ditemukan');
  }

  const storageRoot = getStorageRoot();
  const normalized = relativePath.replace(/^storage[\\/]+/i, '').replace(/\\/g, '/');
  const fullPath = path.resolve(storageRoot, normalized);

  if (!fullPath.startsWith(storageRoot + path.sep) && fullPath !== storageRoot) {
    throw new AppError(403, 'ERR-FILE-05', 'Akses path berkas ditolak');
  }

  if (!fs.existsSync(fullPath) || !fs.statSync(fullPath).isFile()) {
    throw new AppError(404, 'ERR-FILE-04', 'Berkas fisik tidak ditemukan di server');
  }

  const ext = path.extname(fullPath).toLowerCase();
  const mimeType = MIME_MAP[ext] || 'application/octet-stream';
  const stream = fs.createReadStream(fullPath);

  return { fullPath, mimeType, stream };
}
