import { Request, Response } from 'express';
import { validateRequest, ValidateRequestOptions } from '../src/middlewares/validate';
import { errorHandler } from '../src/core/errors/errorHandler';
import { CheckinDirectSchema } from '../src/modules/residents/residents.validation';
import { CreateExpenseSchema } from '../src/modules/expenses/expenses.validation';
import { GetDashboardQuerySchema } from '../src/modules/dashboard/dashboard.validation';
import { PublicCatalogQuerySchema } from '../src/modules/publicCatalog/publicCatalog.validation';
import { GetRoomsQuerySchema } from '../src/modules/rooms/rooms.validation';
import { AnyZodObject } from 'zod';

interface MockResponseResult {
  statusCode: number;
  body: Record<string, any>;
}

async function runValidationMiddleware(
  schema: AnyZodObject,
  input: { body?: any; query?: any; params?: any },
  options?: ValidateRequestOptions
): Promise<MockResponseResult | null> {
  const req = {
    body: input.body ?? {},
    query: input.query ?? {},
    params: input.params ?? {}
  } as unknown as Request;

  let capturedStatus = 200;
  let capturedBody: Record<string, any> | null = null;
  const res = {
    status: jest.fn((code: number) => {
      capturedStatus = code;
      return res;
    }),
    json: jest.fn((payload: Record<string, any>) => {
      capturedBody = payload;
      return res;
    })
  } as unknown as Response;

  let passedError: unknown = undefined;
  const next = jest.fn((err?: unknown) => {
    passedError = err;
  });

  const middleware = validateRequest(schema, options);
  await middleware(req, res, next);

  if (!passedError) {
    return null;
  }

  errorHandler(passedError, req, res, jest.fn());
  return {
    statusCode: capturedStatus,
    body: capturedBody ?? {}
  };
}

describe('Validation Error Code Mapping (validateRequest + errorHandler)', () => {
  it('TS-BE-N027: CheckinDirectSchema invalid body.whatsapp returns 422 ERR-WA-01', async () => {
    const result = await runValidationMiddleware(
      CheckinDirectSchema,
      {
        body: {
          fullName: 'Budi Santoso',
          gender: 'PUTRA',
          whatsapp: '081234567890',
          roomId: '00000000-0000-0000-0000-000000000001',
          startDate: '2026-12-05',
          period: 3
        }
      },
      { fieldErrorCodes: { 'body.whatsapp': 'ERR-WA-01' } }
    );

    expect(result).not.toBeNull();
    expect(result!.statusCode).toBe(422);
    expect(result!.body.code).toBe('ERR-WA-01');
    expect(result!.body.error_code).toBe('ERR-WA-01');
    expect(result!.body.details['body.whatsapp']).toBeTruthy();
  });

  it('TS-BE-N027 fallback & multi-field: unmapped field returns ERR-VAL-01, multi-field with whatsapp preserves both details', async () => {
    const unmappedOnly = await runValidationMiddleware(
      CheckinDirectSchema,
      {
        body: {
          gender: 'PUTRA',
          whatsapp: '6281234567890',
          roomId: '00000000-0000-0000-0000-000000000001',
          startDate: '2026-12-05',
          period: 3
        }
      },
      { fieldErrorCodes: { 'body.whatsapp': 'ERR-WA-01' } }
    );

    expect(unmappedOnly!.statusCode).toBe(422);
    expect(unmappedOnly!.body.error_code).toBe('ERR-VAL-01');
    expect(unmappedOnly!.body.details['body.fullName']).toBeTruthy();

    const multiField = await runValidationMiddleware(
      CheckinDirectSchema,
      {
        body: {
          gender: 'PUTRA',
          whatsapp: '081234567890',
          roomId: '00000000-0000-0000-0000-000000000001',
          startDate: '2026-12-05',
          period: 3
        }
      },
      { fieldErrorCodes: { 'body.whatsapp': 'ERR-WA-01' } }
    );

    expect(multiField!.statusCode).toBe(422);
    expect(multiField!.body.error_code).toBe('ERR-WA-01');
    expect(multiField!.body.details['body.fullName']).toBeTruthy();
    expect(multiField!.body.details['body.whatsapp']).toBeTruthy();
  });

  it('TS-BE-N071: CreateExpenseSchema invalid body.category returns 422 ERR-VAL-10', async () => {
    const result = await runValidationMiddleware(
      CreateExpenseSchema,
      {
        body: {
          branchId: '00000000-0000-0000-0000-000000000001',
          expenseDate: '2026-12-05',
          category: 'Hiburan',
          amount: 50000,
          description: 'Pengeluaran tidak valid'
        }
      },
      { fieldErrorCodes: { 'body.category': 'ERR-VAL-10' } }
    );

    expect(result).not.toBeNull();
    expect(result!.statusCode).toBe(422);
    expect(result!.body.code).toBe('ERR-VAL-10');
    expect(result!.body.error_code).toBe('ERR-VAL-10');
    expect(result!.body.details['body.category']).toBeTruthy();
  });

  it('TS-BE-N071 fallback: CreateExpenseSchema with valid category and invalid amount returns 422 ERR-VAL-01', async () => {
    const result = await runValidationMiddleware(
      CreateExpenseSchema,
      {
        body: {
          branchId: '00000000-0000-0000-0000-000000000001',
          expenseDate: '2026-12-05',
          category: 'Listrik',
          amount: -100,
          description: 'Token listrik'
        }
      },
      { fieldErrorCodes: { 'body.category': 'ERR-VAL-10' } }
    );

    expect(result!.statusCode).toBe(422);
    expect(result!.body.error_code).toBe('ERR-VAL-01');
    expect(result!.body.details['body.amount']).toBeTruthy();
  });

  it('TS-BE-N077: GetDashboardQuerySchema invalid query.branch_id returns 422 ERR-VAL-08', async () => {
    const result = await runValidationMiddleware(
      GetDashboardQuerySchema,
      {
        query: { branch_id: 'not-a-uuid' }
      },
      {
        fieldErrorCodes: {
          'query.branch_id': 'ERR-VAL-08',
          'query.branchId': 'ERR-VAL-08'
        }
      }
    );

    expect(result).not.toBeNull();
    expect(result!.statusCode).toBe(422);
    expect(result!.body.code).toBe('ERR-VAL-08');
    expect(result!.body.error_code).toBe('ERR-VAL-08');
    expect(result!.body.details['query.branch_id']).toBeTruthy();
  });

  it('TS-BE-N078: PublicCatalogQuerySchema invalid min_price/max_price returns 422 ERR-VAL-08', async () => {
    const options: ValidateRequestOptions = {
      fieldErrorCodes: {
        'query.min_price': 'ERR-VAL-08',
        'query.max_price': 'ERR-VAL-08',
        'query.minPrice': 'ERR-VAL-08',
        'query.maxPrice': 'ERR-VAL-08',
        query: 'ERR-VAL-08'
      }
    };

    const negativeMin = await runValidationMiddleware(
      PublicCatalogQuerySchema,
      { query: { min_price: '-50000' } },
      options
    );
    expect(negativeMin!.statusCode).toBe(422);
    expect(negativeMin!.body.error_code).toBe('ERR-VAL-08');
    expect(negativeMin!.body.details['query.min_price']).toBeTruthy();

    const minGreaterThanMax = await runValidationMiddleware(
      PublicCatalogQuerySchema,
      { query: { min_price: '2000000', max_price: '500000' } },
      options
    );
    expect(minGreaterThanMax!.statusCode).toBe(422);
    expect(minGreaterThanMax!.body.error_code).toBe('ERR-VAL-08');
    expect(minGreaterThanMax!.body.details.query).toBeTruthy();
  });

  it('General Zod validation without fieldErrorCodes returns 422 ERR-VAL-01', async () => {
    const result = await runValidationMiddleware(GetRoomsQuerySchema, {
      query: { status: 'RUSAK', per_page: '1000' }
    });

    expect(result).not.toBeNull();
    expect(result!.statusCode).toBe(422);
    expect(result!.body.code).toBe('ERR-VAL-01');
    expect(result!.body.error_code).toBe('ERR-VAL-01');
  });
});
