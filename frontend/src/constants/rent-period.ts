// Pilihan durasi sewa (revisi): 6 harian, 3 mingguan, 3 bulanan = 12 pilihan.
// 7 hari = 1 minggu, sehingga tidak ada pilihan "7 hari" di kategori harian.
export type RentPeriodUnit = 'HARI' | 'MINGGU' | 'BULAN'

export interface RentPeriodOption {
    period: number
    unit: RentPeriodUnit
    label: string
}

export const RENT_PERIOD_GROUPS: { label: string; options: RentPeriodOption[] }[] = [
    {
        label: 'Harian',
        options: [1, 2, 3, 4, 5, 6].map((n) => ({ period: n, unit: 'HARI' as const, label: `${n} Hari` })),
    },
    {
        label: 'Mingguan',
        options: [1, 2, 3].map((n) => ({ period: n, unit: 'MINGGU' as const, label: `${n} Minggu (${n * 7} hari)` })),
    },
    {
        label: 'Bulanan',
        options: [1, 3, 6].map((n) => ({ period: n, unit: 'BULAN' as const, label: `${n} Bulan` })),
    },
]

export const RENT_PERIOD_OPTIONS: RentPeriodOption[] = RENT_PERIOD_GROUPS.flatMap((g) => g.options)

// Nilai <option> berbentuk "UNIT:jumlah", contoh "MINGGU:2".
export const encodeRentPeriod = (period: number, unit: RentPeriodUnit = 'BULAN') => `${unit}:${period}`

export const decodeRentPeriod = (value: string): { period: number; unit: RentPeriodUnit } => {
    const found = RENT_PERIOD_OPTIONS.find((o) => encodeRentPeriod(o.period, o.unit) === value)
    return found ? { period: found.period, unit: found.unit } : { period: 3, unit: 'BULAN' }
}

export const isValidRentPeriod = (period: number, unit: RentPeriodUnit) =>
    RENT_PERIOD_OPTIONS.some((o) => o.period === period && o.unit === unit)

const UNIT_LABEL: Record<RentPeriodUnit, string> = { HARI: 'Hari', MINGGU: 'Minggu', BULAN: 'Bulan' }

// Data lama tanpa PeriodUnit dianggap BULAN.
export const toRentPeriodUnit = (unit?: string | null): RentPeriodUnit =>
    unit === 'HARI' || unit === 'MINGGU' ? unit : 'BULAN'

export const formatRentPeriod = (period: number | string | null | undefined, unit?: string | null) =>
    period === null || period === undefined || period === '' ? '-' : `${period} ${UNIT_LABEL[toRentPeriodUnit(unit)]}`

// Harus sama dengan dbo.fn_calculate_rent_amount_by_unit (prorata RentPrice / 30 per hari).
export const calculateRentAmount = (rentPrice: number, period: number, unit: RentPeriodUnit) =>
    unit === 'BULAN' ? rentPrice * period : Math.round((rentPrice * (unit === 'MINGGU' ? 7 : 1) * period) / 30)

// DP booking = nilai terkecil antara harga sewa 1 bulan dan total sewa.
export const calculateBookingDp = (rentPrice: number, period: number, unit: RentPeriodUnit) =>
    Math.min(rentPrice, calculateRentAmount(rentPrice, period, unit))
