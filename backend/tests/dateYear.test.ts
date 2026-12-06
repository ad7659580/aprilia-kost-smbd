import { isBookingYear, isCheckinYear } from '../src/core/utils/dateYear';

describe('aturan tahun booking & check-in', () => {
  const y = new Date().getFullYear();

  it('check-in hanya tahun berjalan', () => {
    expect(isCheckinYear(`${y}-01-01`)).toBe(true);
    expect(isCheckinYear(`${y}-12-31`)).toBe(true);
    expect(isCheckinYear(`${y - 1}-12-31`)).toBe(false);
    expect(isCheckinYear(`${y + 1}-01-01`)).toBe(false);
    expect(isCheckinYear(`${y}-02-30`)).toBe(false);
  });

  it('booking boleh tahun berjalan atau tahun berjalan + 1', () => {
    expect(isBookingYear(`${y + 1}-06-15`)).toBe(true);
    expect(isBookingYear(`${y}-12-31`)).toBe(true);
    expect(isBookingYear(`${y}-01-01`)).toBe(true);
    expect(isBookingYear(`${y - 1}-06-15`)).toBe(false);
    expect(isBookingYear(`${y + 2}-01-01`)).toBe(false);
  });
});
