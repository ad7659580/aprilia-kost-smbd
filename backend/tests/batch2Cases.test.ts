import { residentsService } from '../src/modules/residents/residents.service';
import { continuationsService } from '../src/modules/continuations/continuations.service';
import { complaintsService } from '../src/modules/complaints/complaints.service';
import { complaintsController } from '../src/modules/complaints/complaints.controller';
import { CreateComplaintSchema } from '../src/modules/complaints/complaints.validation';
import { getDbPool } from '../src/core/database/pool';
import { withActorContext } from '../src/core/database/sessionContext';

jest.mock('../src/core/database/pool', () => ({
  getDbPool: jest.fn(),
  mssql: {
    UniqueIdentifier: 'UniqueIdentifier',
    VarChar: () => 'VarChar',
    NVarChar: () => 'NVarChar',
    SmallInt: 'SmallInt',
    Char: () => 'Char',
    Date: 'Date',
    MAX: 'MAX',
    Request: jest.fn(),
  },
}));

jest.mock('../src/core/database/sessionContext', () => ({
  withActorContext: jest.fn(),
}));

describe('Batch 2 Debugging Regression (N032, N035, N037, N091)', () => {
  afterEach(() => {
    jest.clearAllMocks();
  });

  it('TS-BE-N032: checkoutResident should reject already checked-out resident (Active=false) with 409 ERR-OCC-02', async () => {
    const mockReq = {
      input: jest.fn().mockReturnThis(),
      query: jest.fn().mockResolvedValueOnce({
        recordset: [{ ResidentId: '00000000-0000-0000-0000-000000000032', Active: false }],
      }),
    };
    (getDbPool as jest.Mock).mockResolvedValue({ request: () => mockReq });

    await expect(
      residentsService.checkoutResident(
        '00000000-0000-0000-0000-000000000001',
        '00000000-0000-0000-0000-000000000032',
        '2026-12-05'
      )
    ).rejects.toMatchObject({
      statusCode: 409,
      code: 'ERR-OCC-02',
    });

    expect(withActorContext).not.toHaveBeenCalled();
  });

  it('TS-BE-N035: setContinuationStatus should distinguish missing resident (404 ERR-AUTH-02), checked-out resident (409 ERR-OCC-02), and no active check-in (404 ERR-CHK-01)', async () => {
    const mockReqMissing = {
      input: jest.fn().mockReturnThis(),
      query: jest.fn().mockResolvedValueOnce({ recordset: [] }),
    };
    (getDbPool as jest.Mock).mockResolvedValue({ request: () => mockReqMissing });

    await expect(
      continuationsService.setContinuationStatus(
        '00000000-0000-0000-0000-000000000001',
        '00000000-0000-0000-0000-000000000000',
        'LANJUT',
        3
      )
    ).rejects.toMatchObject({
      statusCode: 404,
      code: 'ERR-AUTH-02',
    });

    const mockReqCheckedOut = {
      input: jest.fn().mockReturnThis(),
      query: jest.fn().mockResolvedValueOnce({
        recordset: [{ ResidentId: '00000000-0000-0000-0000-000000000035', Active: false }],
      }),
    };
    (getDbPool as jest.Mock).mockResolvedValue({ request: () => mockReqCheckedOut });

    await expect(
      continuationsService.setContinuationStatus(
        '00000000-0000-0000-0000-000000000001',
        '00000000-0000-0000-0000-000000000035',
        'LANJUT',
        3
      )
    ).rejects.toMatchObject({
      statusCode: 409,
      code: 'ERR-OCC-02',
    });

    const mockReqNoActiveCheckin = {
      input: jest.fn().mockReturnThis(),
      query: jest
        .fn()
        .mockResolvedValueOnce({
          recordset: [{ ResidentId: '00000000-0000-0000-0000-000000000036', Active: true }],
        })
        .mockResolvedValueOnce({ recordset: [] }),
    };
    (getDbPool as jest.Mock).mockResolvedValue({ request: () => mockReqNoActiveCheckin });

    await expect(
      continuationsService.setContinuationStatus(
        '00000000-0000-0000-0000-000000000001',
        '00000000-0000-0000-0000-000000000036',
        'LANJUT',
        3
      )
    ).rejects.toMatchObject({
      statusCode: 404,
      code: 'ERR-CHK-01',
    });
  });

  it('TS-BE-N037: setContinuationStatus should reject duplicate continuation invoice with 409 ERR-CONT-01', async () => {
    const mockPoolReq = {
      input: jest.fn().mockReturnThis(),
      query: jest
        .fn()
        .mockResolvedValueOnce({
          recordset: [{ ResidentId: '00000000-0000-0000-0000-000000000037', Active: true }],
        })
        .mockResolvedValueOnce({
          recordset: [{ CheckInId: '00000000-0000-0000-0000-000000000137' }],
        }),
    };
    (getDbPool as jest.Mock).mockResolvedValue({ request: () => mockPoolReq });

    const { mssql } = require('../src/core/database/pool');
    const mockTxReq = {
      input: jest.fn().mockReturnThis(),
      output: jest.fn().mockReturnThis(),
      execute: jest.fn().mockResolvedValueOnce({
        output: {
          p_result: 'CONTINUATION_INVOICE_EXISTS',
          p_invoice_id: null,
        },
      }),
    };
    (mssql.Request as jest.Mock).mockImplementation(() => mockTxReq);
    (withActorContext as jest.Mock).mockImplementation(async (_actor, fn) => fn({}));

    await expect(
      continuationsService.setContinuationStatus(
        '00000000-0000-0000-0000-000000000001',
        '00000000-0000-0000-0000-000000000037',
        'LANJUT',
        3
      )
    ).rejects.toMatchObject({
      statusCode: 409,
      code: 'ERR-CONT-01',
    });
  });

  it('TS-BE-N091: CreateComplaintSchema + createComplaint should preserve facility_id and map DUPLICATE_OPEN to 409 ERR-CMP-02', async () => {
    const facilityUuid = '00000000-0000-0000-0000-000000000091';
    const parsed = CreateComplaintSchema.parse({
      body: {
        facility_id: facilityUuid,
        description: 'AC bocor lagi',
      },
    });
    expect(parsed.body.facility_id).toBe(facilityUuid);

    const spyCreate = jest
      .spyOn(complaintsService, 'createComplaint')
      .mockResolvedValueOnce({
        complaintId: 'comp-1',
        description: 'AC bocor lagi',
        photoPath: null,
        status: 'BARU',
        message: 'Keluhan fasilitas berhasil diajukan',
      });

    const next = jest.fn();
    const res: any = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn(),
    };
    await complaintsController.createComplaint(
      {
        user: { sub: '00000000-0000-0000-0000-000000000099' },
        body: parsed.body,
      } as any,
      res,
      next
    );

    expect(spyCreate).toHaveBeenCalledWith('00000000-0000-0000-0000-000000000099', {
      facilityId: facilityUuid,
      description: 'AC bocor lagi',
      photoBuffer: undefined,
    });
    spyCreate.mockRestore();

    const { mssql } = require('../src/core/database/pool');
    const mockTxReq = {
      input: jest.fn().mockReturnThis(),
      output: jest.fn().mockReturnThis(),
      execute: jest.fn().mockResolvedValueOnce({
        output: {
          p_result: 'DUPLICATE_OPEN',
          p_complaint_id: null,
        },
      }),
    };
    (mssql.Request as jest.Mock).mockImplementation(() => mockTxReq);
    (withActorContext as jest.Mock).mockImplementation(async (_actor, fn) => fn({}));

    await expect(
      complaintsService.createComplaint('00000000-0000-0000-0000-000000000099', {
        facilityId: facilityUuid,
        description: 'AC bocor lagi',
      })
    ).rejects.toMatchObject({
      statusCode: 409,
      code: 'ERR-CMP-02',
    });
  });
});
