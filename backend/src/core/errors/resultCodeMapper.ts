import { AppError } from './appError';

interface ResultMapping {
  status: number;
  code: string;
  message: string;
}

// Berdasarkan PRD Bab 6.5 dan FSD Error Map
const RESULT_CODE_MAP: Record<string, ResultMapping> = {
  // 404
  ROOM_NOT_FOUND: { status: 404, code: 'ERR-ROOM-01', message: 'Kamar tidak ditemukan' },
  PAYMENT_NOT_FOUND: { status: 404, code: 'ERR-PAY-01', message: 'Pembayaran tidak ditemukan' },
  INVOICE_NOT_FOUND: { status: 404, code: 'ERR-PAY-01', message: 'Tagihan tidak ditemukan' },

  // 409
  ROOM_NOT_VACANT: { status: 409, code: 'ERR-OCC-01', message: 'Kamar tidak kosong' },
  ROOM_OCCUPIED: { status: 409, code: 'ERR-OCC-02', message: 'Kamar sedang terisi' },
  ROOM_BOOKED: { status: 409, code: 'ERR-BOOK-01', message: 'Kamar memiliki booking aktif' },
  CONTINUATION_UNKNOWN: { status: 409, code: 'ERR-OCC-03', message: 'Status kelanjutan penghuni kamar belum diputuskan' },
  ACTIVE_BOOKING_CONFLICT: { status: 409, code: 'ERR-BOOK-02', message: 'Terdapat konflik booking aktif pada kamar ini' },
  ALREADY_CONVERTED: { status: 409, code: 'ERR-BOOK-03', message: 'Booking sudah pernah dikonversi menjadi check-in' },
  PENDING_TRANSFER_EXISTS: { status: 409, code: 'ERR-PAY-03', message: 'Masih ada pembayaran transfer yang menunggu verifikasi' },
  CONTINUATION_INVOICE_EXISTS: { status: 409, code: 'ERR-CONT-01', message: 'Tagihan perpanjangan sewa sudah pernah diterbitkan' },
  NOT_ACTIVE: { status: 409, code: 'ERR-AUTH-02', message: 'Status penghuni atau sewa tidak aktif' },
  NOT_PAYABLE: { status: 409, code: 'ERR-PAY-04', message: 'Tagihan tidak dapat dibayar atau sudah lunas' },
  INVALID_BOOKING: { status: 409, code: 'ERR-BOOK-04', message: 'Data booking tidak valid atau tidak aktif' },
  INVALID_CANCELLATION: { status: 409, code: 'ERR-BOOK-05', message: 'Pembatalan booking tidak valid atau melewati deadline' },
  INVALID_CHECKIN: { status: 409, code: 'ERR-CHK-01', message: 'Data check-in tidak valid' },
  INVALID_CHECKOUT: { status: 409, code: 'ERR-CHK-02', message: 'Data check-out tidak valid' },
  ALREADY_CHECKED_OUT: { status: 409, code: 'ERR-CHK-03', message: 'Penghuni sudah melakukan check-out sebelumnya' },
  BOOKING_NOT_LAPSED: { status: 409, code: 'ERR-BOOK-06', message: 'Booking belum melewati batas deadline' },
  INVALID_DECISION: { status: 409, code: 'ERR-PAY-05', message: 'Keputusan verifikasi tidak valid' },
  INVALID_STATUS: { status: 409, code: 'ERR-VAL-01', message: 'Status yang dimasukkan tidak valid' },
  INVALID_PAYMENT: { status: 409, code: 'ERR-PAY-06', message: 'Data pembayaran tidak valid' },

  // 422
  GENDER_MISMATCH: { status: 422, code: 'ERR-VAL-02', message: 'Gender tidak sesuai dengan jenis kost cabang' },
  INVALID_GENDER: { status: 422, code: 'ERR-VAL-03', message: 'Gender harus PUTRA atau PUTRI' },
  INVALID_PERIOD: { status: 422, code: 'ERR-VAL-04', message: 'Durasi sewa hanya boleh 1-6 hari, 1-3 minggu, atau 1, 3, 6 bulan' },
  DP_EXCEEDS_RENT: { status: 422, code: 'ERR-VAL-12', message: 'Nominal DP melebihi total sewa untuk durasi yang dipilih' },
  INVALID_START_DATE: { status: 422, code: 'ERR-VAL-05', message: 'Tanggal mulai sewa tidak valid' },
  INVALID_PLANNED_CHECKIN: { status: 422, code: 'ERR-VAL-06', message: 'Rencana tanggal check-in tidak valid' },
  INVALID_BOARDING_TYPE: { status: 422, code: 'ERR-VAL-07', message: 'Jenis kost cabang tidak valid' },
  DP_REQUIRED: { status: 422, code: 'ERR-VAL-08', message: 'Uang muka (DP) wajib lebih dari 0' },
  NOTE_REQUIRED: { status: 422, code: 'ERR-VAL-09', message: 'Catatan alasan wajib diisi' },
  REASON_REQUIRED: { status: 422, code: 'ERR-VAL-10', message: 'Alasan penolakan wajib diisi' },
  AMOUNT_MISMATCH: { status: 422, code: 'ERR-PAY-02', message: 'Nominal pembayaran tidak sesuai dengan total tagihan' },
  INVOICE_MISMATCH: { status: 422, code: 'ERR-PAY-07', message: 'Tagihan tidak cocok dengan data penghuni' },
  INVALID_DATE: { status: 422, code: 'ERR-VAL-11', message: 'Tanggal evaluasi tidak valid' },
  INVALID_OWNER: { status: 403, code: 'ERR-AUTHZ-01', message: 'Identitas pemilik tidak valid atau nonaktif' },

  // Complaints
  DUPLICATE_OPEN: { status: 409, code: 'ERR-CMP-02', message: 'Masih ada keluhan aktif untuk fasilitas yang sama' },
  FACILITY_MISMATCH: { status: 422, code: 'ERR-CMP-01', message: 'Fasilitas tidak ditemukan pada kamar penghuni' },
  INVALID_TRANSITION: { status: 409, code: 'ERR-CMP-03', message: 'Transisi status keluhan tidak valid' },
  INVALID_SERVICE: { status: 422, code: 'ERR-CMP-03', message: 'Riwayat servis tidak valid atau bukan milik kamar keluhan' },
  INVALID_COMPLAINT: { status: 404, code: 'ERR-CMP-03', message: 'Keluhan tidak ditemukan' },

  // System
  ERROR: { status: 500, code: 'ERR-DB-01', message: 'Terjadi kesalahan pada transaksi database' }
};

export function mapProcedureResult(resultCode: string | null | undefined, customDetails?: Record<string, any>): never {
  const code = resultCode || 'ERROR';
  const mapping = RESULT_CODE_MAP[code] || {
    status: 500,
    code: 'ERR-SYS-01',
    message: `Kesalahan sistem tidak terduga (${code})`
  };

  throw new AppError(mapping.status, mapping.code, mapping.message, customDetails);
}
