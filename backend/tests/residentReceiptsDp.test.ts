import { getDbPool } from '../src/core/database/pool';
import { receiptsService } from '../src/modules/receipts/receipts.service';
import { residentPortalService } from '../src/modules/residentPortal/residentPortal.service';
import { generateReceiptPdf } from '../src/core/pdf/receiptPdf';
import { getFileStreamFromStorage } from '../src/core/storage/fileStorage';

jest.mock('../src/core/database/pool', () => ({
  getDbPool: jest.fn(),
  mssql: { UniqueIdentifier: 'UniqueIdentifier', NVarChar: () => 'NVarChar', MAX: 'MAX', Request: jest.fn() }
}));
jest.mock('../src/core/database/sessionContext', () => ({
  withActorContext: jest.fn().mockResolvedValue(undefined)
}));
jest.mock('../src/core/pdf/receiptPdf', () => ({
  generateReceiptPdf: jest.fn().mockResolvedValue('receipts/dp.pdf'),
  isCurrentReceiptPdfDesign: jest.fn().mockReturnValue(false)
}));
jest.mock('../src/core/storage/fileStorage', () => ({
  getFileStreamFromStorage: jest.fn().mockReturnValue('PDF_STREAM')
}));

const RESIDENT_A = 'AAAAAAAA-0000-4000-8000-000000000001';
const RESIDENT_B = 'bbbbbbbb-0000-4000-8000-000000000002';
const resident = (sub: string) => ({ sub, role: 'RESIDENT' as const });

let lastSql = '';
const mockRows = (rows: any[]) => {
  (getDbPool as jest.Mock).mockResolvedValue({
    request: () => {
      const req: any = {
        input: () => req,
        query: jest.fn(async (sql: string) => {
          lastSql = sql;
          return { recordset: rows };
        })
      };
      return req;
    }
  });
};

const sewaRow = {
  ReceiptId: 'r-sewa', Type: 'SEWA', ReceiptNo: 'KW-SEWA', IssuedAt: '2026-12-01', PdfPath: null,
  ResidentId: RESIDENT_A, BookingResidentId: null, PaymentAmount: 900000, Method: 'CASH',
  ResidentName: 'Ani', ResidentWhatsApp: '62811', RentRoomNo: '01', RentBranchName: 'Cabang A', RentBranchAddress: 'Jl. A',
  Period: 1, PeriodUnit: 'BULAN', StartDate: '2026-12-01', EndDate: '2027-01-01'
};
const dpRow = {
  ReceiptId: 'r-dp', Type: 'DP_BOOKING', ReceiptNo: 'KW-DP', IssuedAt: '2026-12-01', PdfPath: null,
  ResidentId: null, BookingResidentId: RESIDENT_A, DPAmount: 120000, CandidateName: 'Ani', CandidateContact: '62811',
  BookingRoomNo: '02', BookingBranchName: 'Cabang B', BookingBranchAddress: 'Jl. B'
};

describe('Kuitansi DP booking & riwayat DP di Portal Penghuni', () => {
  afterEach(() => jest.clearAllMocks());

  test('getMyReceipts membaca SEWA (via pembayaran) dan DP_BOOKING (via booking -> check_ins)', async () => {
    mockRows([]);
    await residentPortalService.getMyReceipts(RESIDENT_A);
    expect(lastSql).toMatch(/LEFT JOIN dbo\.pembayaran py ON py\.PaymentId = r\.PaymentId/);
    expect(lastSql).toMatch(/LEFT JOIN dbo\.check_ins cib ON cib\.BookingId = b\.BookingId/);
    expect(lastSql).toMatch(/r\.Type = N'SEWA' AND ci\.ResidentId = @residentId/);
    expect(lastSql).toMatch(/r\.Type = N'DP_BOOKING' AND cib\.ResidentId = @residentId/);
    expect(lastSql).toMatch(/ELSE b\.DPAmount END AS Amount/);
    expect(lastSql).toMatch(/ELSE kb\.RoomNo END AS RoomNo/);
    expect(lastSql).toMatch(/ELSE cb\.Name END AS BranchName/);
    expect(lastSql).not.toMatch(/\n\s*JOIN dbo\.pembayaran/); // tidak boleh INNER JOIN lagi
  });

  test('getAllReceipts role RESIDENT memfilter kedua jalur relasi', async () => {
    mockRows([]);
    await receiptsService.getAllReceipts(resident(RESIDENT_A));
    expect(lastSql).toMatch(/LEFT JOIN dbo\.check_ins cib ON cib\.BookingId = b\.BookingId/);
    expect(lastSql).toMatch(/\(r\.Type = N'SEWA' AND ci\.ResidentId = @residentId\) OR \(r\.Type = N'DP_BOOKING' AND cib\.ResidentId = @residentId\)/);
  });

  test('getAllReceipts owner tidak berubah (filter cabang dua jalur)', async () => {
    mockRows([]);
    await receiptsService.getAllReceipts({ sub: 'owner', role: 'OWNER' }, 'branch-1');
    expect(lastSql).toMatch(/c\.BranchId = @branchId OR cb\.BranchId = @branchId/);
    expect(lastSql).not.toMatch(/@residentId/);
  });

  test('penghuni boleh membuka kuitansi SEWA miliknya (beda kapitalisasi GUID tetap cocok)', async () => {
    mockRows([sewaRow]);
    await expect(receiptsService.getReceiptById('r-sewa', resident(RESIDENT_A.toLowerCase()))).resolves.toMatchObject({ Type: 'SEWA' });
  });

  test('penghuni boleh membuka kuitansi DP_BOOKING miliknya', async () => {
    mockRows([dpRow]);
    await expect(receiptsService.getReceiptById('r-dp', resident(RESIDENT_A))).resolves.toMatchObject({ Type: 'DP_BOOKING' });
  });

  test('penghuni lain ditolak untuk kuitansi SEWA maupun DP_BOOKING', async () => {
    mockRows([sewaRow]);
    await expect(receiptsService.getReceiptById('r-sewa', resident(RESIDENT_B))).rejects.toMatchObject({ statusCode: 403 });
    mockRows([dpRow]);
    await expect(receiptsService.getReceiptById('r-dp', resident(RESIDENT_B))).rejects.toMatchObject({ statusCode: 403 });
  });

  test('DP_BOOKING dari booking yang belum dikonversi (tanpa check-in) ditolak untuk penghuni', async () => {
    mockRows([{ ...dpRow, BookingResidentId: null }]);
    await expect(receiptsService.getReceiptById('r-dp', resident(RESIDENT_A))).rejects.toMatchObject({ statusCode: 403 });
  });

  test('kuitansi SEWA tidak bisa diklaim lewat jalur booking', async () => {
    mockRows([{ ...sewaRow, ResidentId: RESIDENT_B, BookingResidentId: RESIDENT_A }]);
    await expect(receiptsService.getReceiptById('r-sewa', resident(RESIDENT_A))).rejects.toMatchObject({ statusCode: 403 });
  });

  test('penghuni dapat mengunduh PDF kuitansi DP miliknya dengan data booking yang benar', async () => {
    mockRows([dpRow]);
    await expect(receiptsService.getReceiptPdfStream('r-dp', resident(RESIDENT_A))).resolves.toBe('PDF_STREAM');
    expect(generateReceiptPdf).toHaveBeenCalledWith(expect.objectContaining({
      type: 'DP_BOOKING', amount: 120000, roomNo: '02', branchName: 'Cabang B'
    }));
    expect(getFileStreamFromStorage).toHaveBeenCalledWith('receipts/dp.pdf');
  });

  test('riwayat DP booking: dari dbo.booking, hanya yang sudah dikonversi, satu baris per booking', async () => {
    mockRows([]);
    await residentPortalService.getMyBookingDpTransactions(RESIDENT_A);
    expect(lastSql).toMatch(/b\.DPAmount AS Amount, b\.DPDate, b\.DPStatus/);
    expect(lastSql).toMatch(/\n\s*JOIN dbo\.check_ins ci ON ci\.BookingId = b\.BookingId/); // INNER: belum dikonversi tidak muncul
    expect(lastSql).toMatch(/WHERE ci\.ResidentId = @residentId/);
    expect(lastSql).toMatch(/OUTER APPLY \(\s*SELECT TOP \(1\)/); // kuitansi tidak menggandakan baris
    expect(lastSql).not.toMatch(/dbo\.pembayaran/);
  });

  test('riwayat pembayaran SEWA lama tidak berubah', async () => {
    mockRows([]);
    await residentPortalService.getMyPayments(RESIDENT_A);
    expect(lastSql).toMatch(/FROM dbo\.pembayaran p/);
    expect(lastSql).not.toMatch(/dbo\.booking/);
  });
});
