import crypto from 'crypto';
import { encryptPin, decryptPin, verifyPinTimingSafe } from '../src/core/security/cryptoPin';
import { env } from '../src/config/env';
import { residentsService } from '../src/modules/residents/residents.service';
import { authService } from '../src/modules/auth/auth.service';
import { getDbPool } from '../src/core/database/pool';

jest.mock('../src/core/database/pool', () => ({
  getDbPool: jest.fn(),
  mssql: {
    UniqueIdentifier: 'UniqueIdentifier',
    NVarChar: () => 'NVarChar',
    MAX: 'MAX',
  },
}));

function encryptWithKey(pin6Digit: string, rawKey: string): string {
  const key = /^[0-9a-fA-F]{64}$/.test(rawKey)
    ? Buffer.from(rawKey, 'hex')
    : crypto.createHash('sha256').update(rawKey).digest();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  let enc = cipher.update(pin6Digit, 'utf8', 'hex');
  enc += cipher.final('hex');
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${tag.toString('hex')}:${enc}`;
}

describe('cryptoPin Service & PIN Recovery', () => {
  const pin = '123456';
  const originalLegacy = env.PIN_KEY_LEGACY;

  afterEach(() => {
    (env as { PIN_KEY_LEGACY?: string }).PIN_KEY_LEGACY = originalLegacy;
    jest.clearAllMocks();
  });

  it('should encrypt and decrypt a 6-digit PIN correctly with primary key', () => {
    const encrypted = encryptPin(pin);
    expect(typeof encrypted).toBe('string');
    expect(encrypted.split(':').length).toBe(3);

    const decrypted = decryptPin(encrypted);
    expect(decrypted).toBe(pin);
  });

  it('should decrypt legacy ciphertext when PIN_KEY_LEGACY is configured', () => {
    const legacyRawKey = 'legacy-test-key-32-bytes-for-unit-test-only';
    (env as { PIN_KEY_LEGACY?: string }).PIN_KEY_LEGACY = legacyRawKey;
    const legacyEncrypted = encryptWithKey('654321', legacyRawKey);

    expect(decryptPin(legacyEncrypted)).toBe('654321');
    expect(verifyPinTimingSafe('654321', legacyEncrypted)).toBe(true);
  });

  it('should always encrypt new PIN with primary PIN_KEY (not legacy)', () => {
    const legacyRawKey = 'legacy-test-key-32-bytes-for-unit-test-only';
    (env as { PIN_KEY_LEGACY?: string }).PIN_KEY_LEGACY = legacyRawKey;

    const newEncrypted = encryptPin('246810');
    (env as { PIN_KEY_LEGACY?: string }).PIN_KEY_LEGACY = undefined;

    expect(decryptPin(newEncrypted)).toBe('246810');
  });

  it('should fail when neither primary key nor legacy key matches', () => {
    const legacyRawKey = 'legacy-test-key-32-bytes-for-unit-test-only';
    (env as { PIN_KEY_LEGACY?: string }).PIN_KEY_LEGACY = legacyRawKey;
    const unknownEncrypted = encryptWithKey('777888', 'completely-unknown-key-material');

    expect(() => decryptPin(unknownEncrypted)).toThrow('Gagal mendekripsi PIN');
    expect(verifyPinTimingSafe('777888', unknownEncrypted)).toBe(false);
  });

  it('should verify correct PIN using verifyPinTimingSafe', () => {
    const encrypted = encryptPin(pin);
    expect(verifyPinTimingSafe(pin, encrypted)).toBe(true);
  });

  it('should reject incorrect PIN using verifyPinTimingSafe', () => {
    const encrypted = encryptPin(pin);
    expect(verifyPinTimingSafe('654321', encrypted)).toBe(false);
  });

  it('should throw error when encrypting invalid PIN format', () => {
    expect(() => encryptPin('12345')).toThrow('PIN harus tepat 6 digit angka');
    expect(() => encryptPin('abcdef')).toThrow('PIN harus tepat 6 digit angka');
    expect(() => encryptPin('1234567')).toThrow('PIN harus tepat 6 digit angka');
  });

  it('should throw error when decrypting tampered payload', () => {
    const encrypted = encryptPin(pin);
    const parts = encrypted.split(':');
    parts[1] = '00'.repeat(16);

    expect(() => {
      decryptPin(parts.join(':'));
    }).toThrow('Gagal mendekripsi PIN');
  });

  it('revealPin should throw controlled 422 AppError instead of 500 when both keys fail', async () => {
    const unknownEncrypted = encryptWithKey('112233', 'unmatched-key');
    const mockReq = {
      input: jest.fn().mockReturnThis(),
      query: jest.fn().mockResolvedValue({
        recordset: [
          { ResidentId: '00000000-0000-0000-0000-000000000001', FullName: 'Test', PinEncrypted: unknownEncrypted, Active: true },
        ],
      }),
    };
    (getDbPool as jest.Mock).mockResolvedValue({ request: () => mockReq });

    await expect(
      residentsService.revealPin('00000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001')
    ).rejects.toMatchObject({
      statusCode: 422,
      code: 'ERR-PIN-01',
    });
  });

  it('residentLogin should succeed with legacy-encrypted PIN when PIN_KEY_LEGACY matches', async () => {
    const legacyRawKey = 'legacy-test-key-32-bytes-for-unit-test-only';
    (env as { PIN_KEY_LEGACY?: string }).PIN_KEY_LEGACY = legacyRawKey;
    const legacyEncrypted = encryptWithKey('556677', legacyRawKey);

    const mockReq = {
      input: jest.fn().mockReturnThis(),
      query: jest
        .fn()
        .mockResolvedValueOnce({
          recordset: [
            {
              ResidentId: '00000000-0000-0000-0000-000000000001',
              FullName: 'Penghuni Legacy',
              Gender: 'L',
              WhatsApp: '08123456789',
              PinEncrypted: legacyEncrypted,
              Active: true,
              LockOutFields: null,
              CheckInId: '00000000-0000-0000-0000-000000000010',
              RoomId: '00000000-0000-0000-0000-000000000020',
              RoomNo: 'A01',
              BranchId: '00000000-0000-0000-0000-000000000030',
              BranchName: 'Cabang A',
            },
          ],
        })
        .mockResolvedValueOnce({ recordset: [] }),
    };
    (getDbPool as jest.Mock).mockResolvedValue({ request: () => mockReq });

    const res = await authService.residentLogin('A01', '556677');
    expect(res.user.role).toBe('RESIDENT');
    expect(res.user.roomNo).toBe('A01');
    expect(typeof res.token).toBe('string');
  });

  it('TS-BE-N132: updatePin should reject checked-out resident (Active=false) with 409 ERR-OCC-02 without updating DB or audit log', async () => {
    const mockReq = {
      input: jest.fn().mockReturnThis(),
      query: jest.fn().mockResolvedValueOnce({
        recordset: [
          { ResidentId: '00000000-0000-0000-0000-000000000099', FullName: 'Penghuni Checkout', Active: false },
        ],
      }),
    };
    (getDbPool as jest.Mock).mockResolvedValue({ request: () => mockReq });

    await expect(
      residentsService.updatePin(
        '00000000-0000-0000-0000-000000000002',
        '00000000-0000-0000-0000-000000000099'
      )
    ).rejects.toMatchObject({
      statusCode: 409,
      code: 'ERR-OCC-02',
    });

    expect(mockReq.query).toHaveBeenCalledTimes(1);

    expect(mockReq.query).not.toHaveBeenCalledWith(
      expect.stringContaining('UPDATE dbo.penghuni')
    );

    // Pastikan hanya 1 SELECT dijalankan (tidak ada UPDATE PinEncrypted maupun INSERT audit_logs)
    expect(mockReq.query).toHaveBeenCalledTimes(1);
  });

  it('TS-BE-P015: updatePin with empty body should generate 6-digit PIN for active resident and allow login', async () => {
    let storedPinEncrypted = '';
    const mockReq = {
      input: jest.fn(function (this: any, name: string, _type: unknown, val: unknown) {
        if (name === 'pin' && typeof val === 'string') {
          storedPinEncrypted = val;
        }
        return this;
      }),
      query: jest
        .fn()
        .mockResolvedValueOnce({
          recordset: [
            { ResidentId: '00000000-0000-0000-0000-000000000001', FullName: 'Penghuni Aktif', Active: true },
          ],
        })
        // Cek keunikan PIN antar penghuni aktif bernomor kamar sama
        .mockResolvedValueOnce({ recordset: [] })
        .mockResolvedValueOnce({ recordset: [] })
        .mockResolvedValueOnce({ recordset: [] }),
    };
    (getDbPool as jest.Mock).mockResolvedValue({ request: () => mockReq });

    const res = await residentsService.updatePin(
      '00000000-0000-0000-0000-000000000002',
      '00000000-0000-0000-0000-000000000001'
    );

    expect(res.pin).toMatch(/^\d{6}$/);
    expect(mockReq.query).toHaveBeenCalledTimes(4);
    expect(verifyPinTimingSafe(res.pin, storedPinEncrypted)).toBe(true);
  });

  it('TS-BE-P016: updatePin with explicit 6-digit PIN should store encrypted PIN for active resident', async () => {
    let storedPinEncrypted = '';
    const mockReq = {
      input: jest.fn(function (this: any, name: string, _type: unknown, val: unknown) {
        if (name === 'pin' && typeof val === 'string') {
          storedPinEncrypted = val;
        }
        return this;
      }),
      query: jest
        .fn()
        .mockResolvedValueOnce({
          recordset: [
            { ResidentId: '00000000-0000-0000-0000-000000000001', FullName: 'Penghuni Aktif', Active: true },
          ],
        })
        // Cek keunikan PIN antar penghuni aktif bernomor kamar sama
        .mockResolvedValueOnce({ recordset: [] })
        .mockResolvedValueOnce({ recordset: [] })
        .mockResolvedValueOnce({ recordset: [] }),
    };
    (getDbPool as jest.Mock).mockResolvedValue({ request: () => mockReq });

    const res = await residentsService.updatePin(
      '00000000-0000-0000-0000-000000000002',
      '00000000-0000-0000-0000-000000000001',
      '654321'
    );

    expect(res.pin).toBe('654321');
    expect(mockReq.query).toHaveBeenCalledTimes(4);
    expect(verifyPinTimingSafe('654321', storedPinEncrypted)).toBe(true);
  });
});
