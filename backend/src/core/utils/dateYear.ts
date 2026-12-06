/**
 * Aturan tahun tanggal transaksi (zona waktu server, TZ=Asia/Jakarta):
 * - Check-in  : tahun tanggal harus sama dengan tahun berjalan.
 * - Booking   : tahun rencana check-in boleh tahun berjalan atau tahun berjalan + 1.
 */
export function currentYear(): number {
  return new Date().getFullYear();
}

/** Tahun dari string YYYY-MM-DD, atau NaN bila tanggal tidak valid. */
export function yearOfIsoDate(value: string): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return NaN;
  const [, y, m, d] = match.map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) {
    return NaN;
  }
  return y;
}

export function isCheckinYear(value: string): boolean {
  return yearOfIsoDate(value) === currentYear();
}

export function isBookingYear(value: string): boolean {
  const year = yearOfIsoDate(value);
  return year === currentYear() || year === currentYear() + 1;
}
