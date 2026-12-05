import { Readable } from 'stream';
import { complaintsService } from '../src/modules/complaints/complaints.service';
import { complaintsController } from '../src/modules/complaints/complaints.controller';
import { roleGuard } from '../src/middlewares/roleGuard';
import { getDbPool } from '../src/core/database/pool';
import { getFileStreamFromStorage } from '../src/core/storage/fileStorage';

jest.mock('../src/core/database/pool', () => ({
  getDbPool: jest.fn(),
  mssql: {
    UniqueIdentifier: 'UniqueIdentifier',
  },
}));

jest.mock('../src/core/storage/fileStorage', () => ({
  saveFileToStorage: jest.fn(),
  getFileStreamFromStorage: jest.fn(),
}));

describe('Complaints Photo Endpoints & Service (N104, N103, P069, P087)', () => {
  afterEach(() => {
    jest.clearAllMocks();
  });

  it('TS-BE-N104: should throw 404 ERR-FILE-01 when complaint has no PhotoPath', async () => {
    const mockReq = {
      input: jest.fn().mockReturnThis(),
      query: jest.fn().mockResolvedValue({
        recordset: [{ PhotoPath: null }],
      }),
    };
    (getDbPool as jest.Mock).mockResolvedValue({ request: () => mockReq });

    await expect(
      complaintsService.getComplaintPhotoFile('00000000-0000-0000-0000-000000000104')
    ).rejects.toMatchObject({
      statusCode: 404,
      code: 'ERR-FILE-01',
      message: 'Dokumentasi foto keluhan tidak tersedia',
    });

    expect(getFileStreamFromStorage).not.toHaveBeenCalled();
  });

  it('should throw 404 ERR-COMPLAINT-01 when complaint does not exist', async () => {
    const mockReq = {
      input: jest.fn().mockReturnThis(),
      query: jest.fn().mockResolvedValue({
        recordset: [],
      }),
    };
    (getDbPool as jest.Mock).mockResolvedValue({ request: () => mockReq });

    await expect(
      complaintsService.getComplaintPhotoFile('00000000-0000-0000-0000-000000000404')
    ).rejects.toMatchObject({
      statusCode: 404,
      code: 'ERR-COMPLAINT-01',
    });
  });

  it('TS-BE-N103: roleGuard(["OWNER"]) should reject RESIDENT with 403 ERR-AUTHZ-01', () => {
    const guard = roleGuard(['OWNER']);
    const next = jest.fn();
    guard(
      { user: { sub: 'res-1', role: 'RESIDENT', jti: 'jti-1' } } as any,
      {} as any,
      next
    );

    expect(next).toHaveBeenCalledTimes(1);
    const err = next.mock.calls[0][0];
    expect(err).toMatchObject({
      statusCode: 403,
      code: 'ERR-AUTHZ-01',
    });
  });

  it('TS-BE-P069: previewPhoto should stream complaint photo inline without leaking internal directory path', async () => {
    const mockReq = {
      input: jest.fn().mockReturnThis(),
      query: jest.fn().mockResolvedValue({
        recordset: [{ PhotoPath: 'complaints/foto-rusak.jpg' }],
      }),
    };
    (getDbPool as jest.Mock).mockResolvedValue({ request: () => mockReq });

    const stream = Readable.from([Buffer.from('fake-jpg-bytes')]);
    (getFileStreamFromStorage as jest.Mock).mockReturnValue({
      stream,
      mimeType: 'image/jpeg',
      fullPath: 'D:\\aprilia-kost-smbd\\storage\\complaints\\foto-rusak.jpg',
    });

    const headers: Record<string, string> = {};
    let streamedData = Buffer.alloc(0);
    const res: any = {
      headersSent: false,
      status: jest.fn().mockReturnThis(),
      setHeader: jest.fn((k: string, v: string) => {
        headers[k] = v;
      }),
      on: jest.fn(),
      once: jest.fn(),
      emit: jest.fn(),
      write: jest.fn((chunk: Buffer) => {
        streamedData = Buffer.concat([streamedData, Buffer.from(chunk)]);
        return true;
      }),
      end: jest.fn(),
    };
    const next = jest.fn();

    await complaintsController.previewPhoto(
      { params: { id: '00000000-0000-0000-0000-000000000069' } } as any,
      res,
      next
    );

    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(200);
    expect(headers['Content-Type']).toBe('image/jpeg');
    expect(headers['Content-Disposition']).toBe('inline; filename="foto-rusak.jpg"');
    expect(headers['X-Content-Type-Options']).toBe('nosniff');
    expect(streamedData.toString()).toBe('fake-jpg-bytes');
  });

  it('TS-BE-P087: downloadPhoto should stream complaint photo as attachment', async () => {
    const mockReq = {
      input: jest.fn().mockReturnThis(),
      query: jest.fn().mockResolvedValue({
        recordset: [{ PhotoPath: 'complaints/foto-rusak.png' }],
      }),
    };
    (getDbPool as jest.Mock).mockResolvedValue({ request: () => mockReq });

    const stream = Readable.from([Buffer.from('fake-png-bytes')]);
    (getFileStreamFromStorage as jest.Mock).mockReturnValue({
      stream,
      mimeType: 'image/png',
      fullPath: 'D:\\aprilia-kost-smbd\\storage\\complaints\\foto-rusak.png',
    });

    const headers: Record<string, string> = {};
    const res: any = {
      headersSent: false,
      status: jest.fn().mockReturnThis(),
      setHeader: jest.fn((k: string, v: string) => {
        headers[k] = v;
      }),
      on: jest.fn(),
      once: jest.fn(),
      emit: jest.fn(),
      write: jest.fn().mockReturnValue(true),
      end: jest.fn(),
    };
    const next = jest.fn();

    await complaintsController.downloadPhoto(
      { params: { id: '00000000-0000-0000-0000-000000000087' } } as any,
      res,
      next
    );

    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(200);
    expect(headers['Content-Type']).toBe('image/png');
    expect(headers['Content-Disposition']).toBe('attachment; filename="foto-rusak.png"');
  });
});
