import { RENT_PERIOD_GROUPS, encodeRentPeriod } from '../../constants/rent-period'

// Isi <select> durasi sewa: 3 kategori (Harian, Mingguan, Bulanan), 12 pilihan.
export default function RentPeriodOptions() {
    return (
        <>
            {RENT_PERIOD_GROUPS.map((group) => (
                <optgroup key={group.label} label={group.label}>
                    {group.options.map((option) => (
                        <option key={encodeRentPeriod(option.period, option.unit)} value={encodeRentPeriod(option.period, option.unit)}>
                            {option.label}
                        </option>
                    ))}
                </optgroup>
            ))}
        </>
    )
}
