import { roomsService } from '../src/modules/rooms/rooms.service';
import { GetRoomsQuerySchema } from '../src/modules/rooms/rooms.validation';
import { CheckinDirectSchema } from '../src/modules/residents/residents.validation';
import { residentsService } from '../src/modules/residents/residents.service';
import { CreateExpenseSchema } from '../src/modules/expenses/expenses.validation';
import { expensesService } from '../src/modules/expenses/expenses.service';
import { GetFinanceReportQuerySchema } from '../src/modules/reports/reports.validation';
import { GetDashboardQuerySchema } from '../src/modules/dashboard/dashboard.validation';
import { PublicCatalogQuerySchema } from '../src/modules/publicCatalog/publicCatalog.validation';
import { mapProcedureResult } from '../src/core/errors/resultCodeMapper';
import { getDbPool } from '../src/core/database/pool';

jest.mock('../src/core/database/pool', () => ({
  getDbPool: jest.fn(),
  mssql: {
    UniqueIdentifier: 'UniqueIdentifier',
    NVarChar: () => 'NVarChar',
    BigInt: 'BigInt',
    Date: 'Date',
    MAX: 'MAX',
  },
}));

describe('Priority 1 Negative Bug Fixes & Regression', () => {
  afterEach(() => {
    jest.clearAllMocks();
  });

  it('TS-BE-N022: createRoom should reject non-existent branchId with 404 ERR-BRANCH-01', async () => {
    const mockReq = {
      input: jest.fn().mockReturnThis(),
      query: jest.fn().mockResolvedValueOnce({ recordset: [] }),
    };
    (getDbPool as jest.Mock).mockResolvedValue({ request: () => mockReq });

    await expect(
      roomsService.createRoom({
        branchId: '00000000-0000-0000-0000-000000000000',
        roomNo: 'A99',
        rentPrice: 500000,
        roomType: 'Standard',
        area: 12,
      })
    ).rejects.toMatchObject({
      statusCode: 404,
      code: 'ERR-BRANCH-01',
    });
  });

  it('TS-BE-N024: GetRoomsQuerySchema should reject invalid status=RUSAK and per_page=1000', () => {
    const res = GetRoomsQuerySchema.safeParse({
      query: { status: 'RUSAK', per_page: '1000' },
    });
    expect(res.success).toBe(false);

    const valid = GetRoomsQuerySchema.safeParse({
      query: { occupancyStatus: 'KOSONG', per_page: '20' },
    });
    expect(valid.success).toBe(true);
  });

  it('TS-BE-N027: CheckinDirectSchema should reject WhatsApp without 62 prefix', () => {
    const invalid = CheckinDirectSchema.safeParse({
      body: {
        fullName: 'Budi',
        gender: 'PUTRA',
        whatsapp: '08123456789',
        roomId: '00000000-0000-0000-0000-000000000001',
        startDate: '2026-12-05',
        period: 3,
      },
    });
    expect(invalid.success).toBe(false);

    const valid = CheckinDirectSchema.safeParse({
      body: {
        fullName: 'Budi',
        gender: 'PUTRA',
        whatsapp: '628123456789',
        roomId: '00000000-0000-0000-0000-000000000001',
        startDate: '2026-12-05',
        period: 3,
      },
    });
    expect(valid.success).toBe(true);
  });

  it('TS-BE-N033: revealPin should reject checked-out resident (Active=false) with 409 ERR-OCC-02', async () => {
    const mockReq = {
      input: jest.fn().mockReturnThis(),
      query: jest.fn().mockResolvedValueOnce({
        recordset: [
          {
            ResidentId: '00000000-0000-0000-0000-000000000099',
            FullName: 'Checked Out',
            PinEncrypted: '00'.repeat(12) + ':' + '00'.repeat(16) + ':' + '00'.repeat(6),
            Active: false,
          },
        ],
      }),
    };
    (getDbPool as jest.Mock).mockResolvedValue({ request: () => mockReq });

    await expect(
      residentsService.revealPin(
        '00000000-0000-0000-0000-000000000002',
        '00000000-0000-0000-0000-000000000099'
      )
    ).rejects.toMatchObject({
      statusCode: 409,
      code: 'ERR-OCC-02',
    });
    expect(mockReq.query).toHaveBeenCalledTimes(1);
  });

  it('TS-BE-N152: checkoutResident should distinguish missing resident (404 ERR-AUTH-02) from no active check-in (404 ERR-CHK-01)', async () => {
    const mockReqMissing = {
      input: jest.fn().mockReturnThis(),
      query: jest.fn().mockResolvedValueOnce({ recordset: [] }),
    };
    (getDbPool as jest.Mock).mockResolvedValue({ request: () => mockReqMissing });

    await expect(
      residentsService.checkoutResident(
        '00000000-0000-0000-0000-000000000002',
        '00000000-0000-0000-0000-000000000000',
        '2026-12-05'
      )
    ).rejects.toMatchObject({
      statusCode: 404,
      code: 'ERR-AUTH-02',
      message: 'Data penghuni tidak ditemukan',
    });

    const mockReqNoCheckin = {
      input: jest.fn().mockReturnThis(),
      query: jest
        .fn()
        .mockResolvedValueOnce({ recordset: [{ ResidentId: '00000000-0000-0000-0000-000000000099' }] })
        .mockResolvedValueOnce({ recordset: [] }),
    };
    (getDbPool as jest.Mock).mockResolvedValue({ request: () => mockReqNoCheckin });

    await expect(
      residentsService.checkoutResident(
        '00000000-0000-0000-0000-000000000002',
        '00000000-0000-0000-0000-000000000099',
        '2026-12-05'
      )
    ).rejects.toMatchObject({
      statusCode: 404,
      code: 'ERR-CHK-01',
    });
  });

  it('TS-BE-N071 & N072: CreateExpenseSchema should reject invalid category and whitespace-only description', () => {
    const invalidCat = CreateExpenseSchema.safeParse({
      body: {
        branchId: '00000000-0000-0000-0000-000000000001',
        expenseDate: '2026-12-05',
        category: 'Hiburan',
        amount: 50000,
        description: 'Valid',
      },
    });
    expect(invalidCat.success).toBe(false);

    const invalidDesc = CreateExpenseSchema.safeParse({
      body: {
        branchId: '00000000-0000-0000-0000-000000000001',
        expenseDate: '2026-12-05',
        category: 'Listrik',
        amount: 50000,
        description: '   ',
      },
    });
    expect(invalidDesc.success).toBe(false);
  });

  it('TS-BE-N073: createExpense should reject non-existent branchId with 404 ERR-BRANCH-01', async () => {
    const mockReq = {
      input: jest.fn().mockReturnThis(),
      query: jest.fn().mockResolvedValueOnce({ recordset: [] }),
    };
    (getDbPool as jest.Mock).mockResolvedValue({ request: () => mockReq });

    await expect(
      expensesService.createExpense('00000000-0000-0000-0000-000000000002', {
        branchId: '00000000-0000-0000-0000-000000000000',
        expenseDate: '2026-12-05',
        category: 'Listrik',
        amount: 50000,
        description: 'Token listrik',
      })
    ).rejects.toMatchObject({
      statusCode: 404,
      code: 'ERR-BRANCH-01',
    });
  });

  it('TS-BE-N074, N077, N078: query schemas should reject reversed dates, invalid branch_id UUID, and negative/NaN price', () => {
    expect(
      GetFinanceReportQuerySchema.safeParse({
        query: { date_from: '2026-12-01', date_to: '2026-11-01' },
      }).success
    ).toBe(false);

    expect(
      GetDashboardQuerySchema.safeParse({
        query: { branch_id: 'bukan-guid' },
      }).success
    ).toBe(false);

    expect(
      PublicCatalogQuerySchema.safeParse({
        query: { min_price: '-100', max_price: 'abc' },
      }).success
    ).toBe(false);
  });

  it('TS-BE-N091, N092, N096, N100, N101, N037: resultCodeMapper should map all complaint & continuation SP codes', () => {
    expect(() => mapProcedureResult('DUPLICATE_OPEN')).toThrow(
      expect.objectContaining({ statusCode: 409, code: 'ERR-CMP-02' })
    );
    expect(() => mapProcedureResult('FACILITY_MISMATCH')).toThrow(
      expect.objectContaining({ statusCode: 422, code: 'ERR-CMP-01' })
    );
    expect(() => mapProcedureResult('INVALID_TRANSITION')).toThrow(
      expect.objectContaining({ statusCode: 409, code: 'ERR-CMP-03' })
    );
    expect(() => mapProcedureResult('INVALID_SERVICE')).toThrow(
      expect.objectContaining({ statusCode: 422, code: 'ERR-CMP-03' })
    );
    expect(() => mapProcedureResult('INVALID_COMPLAINT')).toThrow(
      expect.objectContaining({ statusCode: 404, code: 'ERR-CMP-03' })
    );
    expect(() => mapProcedureResult('CONTINUATION_INVOICE_EXISTS')).toThrow(
      expect.objectContaining({ statusCode: 409, code: 'ERR-CONT-01' })
    );
  });
});
