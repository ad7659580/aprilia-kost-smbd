import crypto from 'crypto';
import { getDbPool, mssql } from '../database/pool';
import { decryptPin } from './cryptoPin';
import { AppError } from '../errors/appError';

/**
 * Login penghuni memakai Nomor Kamar + PIN. Nomor kamar yang sama dapat dipakai
 * di beberapa cabang (mis. A5 di Aprilia Kost 1, 2, dan 3), sehingga PIN wajib
 * unik di antara penghuni aktif yang menempati nomor kamar yang sama agar akun
 * tidak saling tertukar saat login.
 */
async function getUsedPinsForRoomNo(
  target: { roomId?: string; residentId?: string },
  excludeResidentId?: string
): Promise<Set<string>> {
  const pool = await getDbPool();
  const req = pool.request();
  let roomNoSource: string;

  if (target.roomId) {
    req.input('roomId', mssql.UniqueIdentifier, target.roomId);
    roomNoSource = 'SELECT RoomNo FROM dbo.kamar WHERE RoomId = @roomId';
  } else {
    req.input('residentId', mssql.UniqueIdentifier, target.residentId);
    roomNoSource = `
      SELECT k2.RoomNo
      FROM dbo.check_ins ci2
      INNER JOIN dbo.kamar k2 ON k2.RoomId = ci2.RoomId
      WHERE ci2.ResidentId = @residentId
        AND NOT EXISTS (SELECT 1 FROM dbo.check_outs co2 WHERE co2.CheckInId = ci2.CheckInId)`;
  }
  req.input('excludeId', mssql.UniqueIdentifier, excludeResidentId ?? null);

  const result = await req.query(`
    SELECT p.PinEncrypted
    FROM dbo.kamar k
    INNER JOIN dbo.check_ins ci ON ci.RoomId = k.RoomId
    INNER JOIN dbo.penghuni p ON p.ResidentId = ci.ResidentId
    WHERE k.RoomNo IN (${roomNoSource})
      AND p.Active = 1
      AND (@excludeId IS NULL OR p.ResidentId <> @excludeId)
      AND NOT EXISTS (SELECT 1 FROM dbo.check_outs co WHERE co.CheckInId = ci.CheckInId)
  `);

  const used = new Set<string>();
  for (const row of result.recordset) {
    try {
      used.add(decryptPin(row.PinEncrypted));
    } catch {
      // PIN lama yang tidak dapat didekripsi diabaikan.
    }
  }
  return used;
}

/** Membuat PIN 6 digit acak yang belum dipakai penghuni aktif bernomor kamar sama. */
export async function generateUniqueResidentPin(target: { roomId?: string; residentId?: string }): Promise<string> {
  const used = await getUsedPinsForRoomNo(target);
  for (let i = 0; i < 50; i++) {
    const pin = crypto.randomInt(100000, 1000000).toString();
    if (!used.has(pin)) return pin;
  }
  throw new AppError(500, 'ERR-PIN-01', 'Gagal membuat PIN unik untuk penghuni. Silakan coba lagi.');
}

/** Memastikan PIN pilihan pengelola tidak bentrok dengan penghuni lain bernomor kamar sama. */
export async function assertResidentPinAvailable(residentId: string, pin: string): Promise<void> {
  const used = await getUsedPinsForRoomNo({ residentId }, residentId);
  if (used.has(pin)) {
    throw new AppError(
      409,
      'ERR-PIN-02',
      'PIN sudah digunakan penghuni lain dengan nomor kamar yang sama di cabang berbeda. Gunakan PIN lain.'
    );
  }
}
