/**
 * Durasi sewa yang didukung (revisi 12 pilihan):
 * - HARI   : 1-6 hari
 * - MINGGU : 1-3 minggu (kelipatan 7 hari)
 * - BULAN  : 1, 3, 6 bulan
 * Data lama tanpa satuan diperlakukan sebagai BULAN.
 */
export const RENT_PERIOD_UNITS = ['HARI', 'MINGGU', 'BULAN'] as const;
export type RentPeriodUnit = (typeof RENT_PERIOD_UNITS)[number];

export const ALLOWED_RENT_PERIODS: Record<RentPeriodUnit, readonly number[]> = {
  HARI: [1, 2, 3, 4, 5, 6],
  MINGGU: [1, 2, 3],
  BULAN: [1, 3, 6]
};

export const RENT_PERIOD_MESSAGE =
  'Durasi sewa hanya boleh 1-6 hari, 1-3 minggu, atau 1, 3, 6 bulan';

export const isValidRentPeriod = (period: unknown, unit: unknown): boolean =>
  typeof unit === 'string' &&
  (RENT_PERIOD_UNITS as readonly string[]).includes(unit) &&
  typeof period === 'number' &&
  ALLOWED_RENT_PERIODS[unit as RentPeriodUnit].includes(period);

const UNIT_LABEL: Record<RentPeriodUnit, string> = { HARI: 'Hari', MINGGU: 'Minggu', BULAN: 'Bulan' };

export const formatRentPeriod = (period: number, unit?: string | null): string =>
  `${period} ${UNIT_LABEL[(unit as RentPeriodUnit) ?? 'BULAN'] ?? 'Bulan'}`;

export const calculateRentAmount = (rentPrice: number, period: number, unit?: string | null): number => {
  if (unit === 'HARI') return Math.round((rentPrice * period) / 30);
  if (unit === 'MINGGU') return Math.round((rentPrice * 7 * period) / 30);
  return rentPrice * period;
};

/** DP booking = nilai terkecil antara harga sewa 1 bulan dan total sewa durasi terpilih. */
export const calculateBookingDp = (rentPrice: number, period: number, unit?: string | null): number =>
  Math.min(rentPrice, calculateRentAmount(rentPrice, period, unit));
