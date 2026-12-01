import { mapProcedureResult } from '../src/core/errors/resultCodeMapper';
import { AppError } from '../src/core/errors/appError';

describe('resultCodeMapper Service', () => {
  it('should map ROOM_NOT_FOUND to 404 ERR-ROOM-01', () => {
    try {
      mapProcedureResult('ROOM_NOT_FOUND');
      fail('Should have thrown AppError');
    } catch (err) {
      expect(err).toBeInstanceOf(AppError);
      const appErr = err as AppError;
      expect(appErr.statusCode).toBe(404);
      expect(appErr.code).toBe('ERR-ROOM-01');
    }
  });

  it('should map ROOM_BOOKED to 409 ERR-BOOK-01', () => {
    try {
      mapProcedureResult('ROOM_BOOKED');
      fail('Should have thrown AppError');
    } catch (err) {
      expect(err).toBeInstanceOf(AppError);
      const appErr = err as AppError;
      expect(appErr.statusCode).toBe(409);
      expect(appErr.code).toBe('ERR-BOOK-01');
    }
  });

  it('should map AMOUNT_MISMATCH to 422 ERR-PAY-02', () => {
    try {
      mapProcedureResult('AMOUNT_MISMATCH');
      fail('Should have thrown AppError');
    } catch (err) {
      expect(err).toBeInstanceOf(AppError);
      const appErr = err as AppError;
      expect(appErr.statusCode).toBe(422);
      expect(appErr.code).toBe('ERR-PAY-02');
    }
  });

  it('should map unknown code to 500 ERR-SYS-01', () => {
    try {
      mapProcedureResult('UNKNOWN_UNMAPPED_ERROR');
      fail('Should have thrown AppError');
    } catch (err) {
      expect(err).toBeInstanceOf(AppError);
      const appErr = err as AppError;
      expect(appErr.statusCode).toBe(500);
      expect(appErr.code).toBe('ERR-SYS-01');
    }
  });
});
