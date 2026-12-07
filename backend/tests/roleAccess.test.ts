import express from 'express';
import { EventEmitter } from 'events';
import { roleGuard } from '../src/middlewares/roleGuard';
import { idorGuard } from '../src/middlewares/idorGuard';
import { generateToken, verifyToken } from '../src/core/security/jwt';
import { AppError } from '../src/core/errors/appError';
import { errorHandler } from '../src/core/errors/errorHandler';
import auditLogsRouter from '../src/modules/auditLogs/auditLogs.routes';
import authSessionsRouter from '../src/modules/authSessions/authSessions.routes';
import branchesRouter from '../src/modules/branches/branches.routes';
import residentPortalRouter from '../src/modules/residentPortal/residentPortal.routes';
import regulationsRouter from '../src/modules/regulations/regulations.routes';
import violationsRouter from '../src/modules/violations/violations.routes';
import ownersRouter from '../src/modules/owners/owners.routes';
import { AuthService } from '../src/modules/auth/auth.service';
import { getDbPool } from '../src/core/database/pool';
import bcrypt from 'bcryptjs';

jest.mock('../src/core/database/sessionContext', () => ({
  withActorContext: jest.fn(async (_actor, fn) => fn({})),
}));

jest.mock('../src/core/database/pool', () => ({
  getDbPool: jest.fn(),
  mssql: {
    NVarChar: jest.fn(() => 'NVarChar'),
    UniqueIdentifier: 'UniqueIdentifier',
    DateTime2: 'DateTime2',
    MAX: -1,
    Request: jest.fn().mockImplementation(() => ({
      input: jest.fn().mockReturnThis(),
      query: jest.fn().mockResolvedValue({ recordset: [], rowsAffected: [1] }),
    })),
  },
}));

// Mock env for JWT tests
jest.mock('../src/config/env', () => ({
  env: {
    JWT_SECRET: 'test-secret-key-for-jest-1234567890',
    PIN_KEY: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
    NODE_ENV: 'test',
  },
}));

// Mock authGuard so route tests can inject req.user directly
jest.mock('../src/middlewares/authGuard', () => ({
  authGuard: (req: express.Request, _res: express.Response, next: express.NextFunction) => {
    const roleHeader = req.headers['x-test-role'] as 'SUPER_ADMIN' | 'OWNER' | 'RESIDENT' | undefined;
    const subHeader = (req.headers['x-test-sub'] as string) || '11111111-1111-4111-8111-111111111111';
    if (!roleHeader) {
      return next(new AppError(401, 'ERR-AUTH-04', 'Autentikasi diperlukan'));
    }
    req.user = {
      sub: subHeader,
      role: roleHeader,
      jti: 'test-jti',
    };
    req.sessionId = '22222222-2222-4222-8222-222222222222';
    next();
  },
}));

// Mock services for routes
jest.mock('../src/modules/regulations/regulations.service', () => ({
  regulationsService: {
    listRegulations: jest.fn().mockResolvedValue([]),
    createRegulation: jest.fn().mockResolvedValue({}),
  },
}));

jest.mock('../src/modules/violations/violations.service', () => ({
  violationsService: {
    listViolationTypes: jest.fn().mockResolvedValue([]),
    createViolationType: jest.fn().mockResolvedValue({}),
    listResidentViolations: jest.fn().mockResolvedValue([]),
  },
}));

jest.mock('../src/modules/owners/owners.service', () => ({
  ownersService: {
    listOwners: jest.fn().mockResolvedValue([]),
  },
}));

jest.mock('../src/modules/auditLogs/auditLogs.service', () => ({
  auditLogsService: {
    getAuditLogs: jest.fn().mockResolvedValue({
      items: [],
      page: 1,
      pageSize: 25,
      totalCount: 0,
      totalPages: 0,
    }),
  },
}));

jest.mock('../src/modules/authSessions/authSessions.service', () => ({
  authSessionsService: {
    getAuthSessions: jest.fn().mockResolvedValue({
      items: [],
      page: 1,
      pageSize: 25,
      totalCount: 0,
      totalPages: 0,
    }),
    revokeAuthSession: jest.fn().mockResolvedValue({
      sessionId: '33333333-3333-4333-8333-333333333333',
      status: 'REVOKED',
      alreadyRevoked: false,
      message: 'Sesi berhasil dicabut',
    }),
  },
}));

jest.mock('../src/modules/branches/branches.service', () => ({
  branchesService: {
    getAllBranches: jest.fn().mockResolvedValue([]),
  },
}));

jest.mock('../src/modules/residentPortal/residentPortal.service', () => ({
  residentPortalService: {
    getMyInvoices: jest.fn().mockResolvedValue([]),
  },
}));

jest.mock('../src/modules/complaints/complaints.controller', () => ({
  complaintsController: {
    getMyComplaints: jest.fn(),
    createComplaint: jest.fn(),
    previewMyPhoto: jest.fn(),
  },
  complaintUpload: (_req: express.Request, _res: express.Response, next: express.NextFunction) => next(),
}));

// Helper to invoke an Express app without binding a TCP port
function invokeApp(
  app: express.Express,
  method: string,
  url: string,
  headers: Record<string, string> = {}
): Promise<{ status: number; body: any }> {
  return new Promise((resolve, reject) => {
    const req: any = new EventEmitter();
    req.method = method.toUpperCase();
    req.url = url;
    req.originalUrl = url;
    req.headers = Object.fromEntries(
      Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v])
    );
    req.query = {};
    req.params = {};
    req.body = {};
    req.socket = {};
    req.connection = {};

    let statusCode = 200;
    const resHeaders: Record<string, string> = {};
    const res: any = {
      statusCode: 200,
      locals: {},
      setHeader(name: string, value: string) {
        resHeaders[name.toLowerCase()] = value;
        return this;
      },
      getHeader(name: string) {
        return resHeaders[name.toLowerCase()];
      },
      status(code: number) {
        statusCode = code;
        this.statusCode = code;
        return this;
      },
      json(data: any) {
        resolve({ status: statusCode, body: data });
        return this;
      },
      send(data: any) {
        resolve({ status: statusCode, body: data });
        return this;
      },
    };

    app(req, res, (err: any) => {
      if (err) reject(err);
      else resolve({ status: statusCode, body: null });
    });
  });
}

describe('Role-Based Access Control (SUPER_ADMIN, OWNER, RESIDENT)', () => {
  describe('JWT generateToken & verifyToken', () => {
    it('supports SUPER_ADMIN, OWNER, and RESIDENT roles', () => {
      for (const role of ['SUPER_ADMIN', 'OWNER', 'RESIDENT'] as const) {
        const { token } = generateToken('11111111-1111-4111-8111-111111111111', role);
        const decoded = verifyToken(token);
        expect(decoded.role).toBe(role);
        expect(decoded.sub).toBe('11111111-1111-4111-8111-111111111111');
      }
    });
  });

  describe('roleGuard middleware', () => {
    const runGuard = (
      allowedRoles: Array<'SUPER_ADMIN' | 'OWNER' | 'RESIDENT'>,
      userRole?: 'SUPER_ADMIN' | 'OWNER' | 'RESIDENT'
    ) => {
      const req = { user: userRole ? { sub: 'u1', role: userRole, jti: 'j1' } : undefined } as unknown as express.Request;
      const res = {} as express.Response;
      const next = jest.fn();
      roleGuard(allowedRoles)(req, res, next);
      return next;
    };

    it('rejects unauthenticated requests with 401', () => {
      const next = runGuard(['OWNER']);
      expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 401, code: 'ERR-AUTH-04' }));
    });

    it('allows SUPER_ADMIN on all protected routes', () => {
      expect(runGuard(['SUPER_ADMIN'], 'SUPER_ADMIN')).toHaveBeenCalledWith();
      expect(runGuard(['OWNER'], 'SUPER_ADMIN')).toHaveBeenCalledWith();
      expect(runGuard(['RESIDENT'], 'SUPER_ADMIN')).toHaveBeenCalledWith();
      expect(runGuard(['OWNER', 'RESIDENT'], 'SUPER_ADMIN')).toHaveBeenCalledWith();
    });

    it('allows OWNER on OWNER routes, but blocks OWNER from SUPER_ADMIN-only routes', () => {
      expect(runGuard(['OWNER'], 'OWNER')).toHaveBeenCalledWith();
      expect(runGuard(['OWNER', 'RESIDENT'], 'OWNER')).toHaveBeenCalledWith();
      expect(runGuard(['SUPER_ADMIN'], 'OWNER')).toHaveBeenCalledWith(
        expect.objectContaining({ statusCode: 403, code: 'ERR-AUTHZ-01' })
      );
      expect(runGuard(['RESIDENT'], 'OWNER')).toHaveBeenCalledWith(
        expect.objectContaining({ statusCode: 403, code: 'ERR-AUTHZ-01' })
      );
    });

    it('allows RESIDENT on RESIDENT routes, but blocks RESIDENT from OWNER and SUPER_ADMIN routes', () => {
      expect(runGuard(['RESIDENT'], 'RESIDENT')).toHaveBeenCalledWith();
      expect(runGuard(['OWNER', 'RESIDENT'], 'RESIDENT')).toHaveBeenCalledWith();
      expect(runGuard(['OWNER'], 'RESIDENT')).toHaveBeenCalledWith(
        expect.objectContaining({ statusCode: 403, code: 'ERR-AUTHZ-01' })
      );
      expect(runGuard(['SUPER_ADMIN'], 'RESIDENT')).toHaveBeenCalledWith(
        expect.objectContaining({ statusCode: 403, code: 'ERR-AUTHZ-01' })
      );
    });
  });

  describe('idorGuard middleware', () => {
    it('allows SUPER_ADMIN and OWNER to access any resident ID', () => {
      for (const role of ['SUPER_ADMIN', 'OWNER'] as const) {
        const req = {
          user: { sub: 'admin-id', role, jti: 'j1' },
          params: { residentId: 'other-resident-id' },
        } as unknown as express.Request;
        const next = jest.fn();
        idorGuard(req, {} as express.Response, next);
        expect(next).toHaveBeenCalledWith();
      }
    });

    it('allows RESIDENT to access own ID, blocks access to other ID', () => {
      const ownReq = {
        user: { sub: 'res-1', role: 'RESIDENT', jti: 'j1' },
        params: { residentId: 'res-1' },
      } as unknown as express.Request;
      const ownNext = jest.fn();
      idorGuard(ownReq, {} as express.Response, ownNext);
      expect(ownNext).toHaveBeenCalledWith();

      const otherReq = {
        user: { sub: 'res-1', role: 'RESIDENT', jti: 'j1' },
        params: { residentId: 'res-2' },
      } as unknown as express.Request;
      const otherNext = jest.fn();
      idorGuard(otherReq, {} as express.Response, otherNext);
      expect(otherNext).toHaveBeenCalledWith(
        expect.objectContaining({ statusCode: 403, code: 'ERR-AUTHZ-02' })
      );
    });
  });

  describe('Route Authorization Matrix (without port binding)', () => {
    const app = express();
    app.use('/api/v1/audit-logs', auditLogsRouter);
    app.use('/api/v1/auth-sessions', authSessionsRouter);
    app.use('/api/v1/branches', branchesRouter);
    app.use('/api/v1/resident-portal/me', residentPortalRouter);
    app.use('/api/v1/regulations', regulationsRouter);
    app.use('/api/v1/violations', violationsRouter);
    app.use('/api/v1/owners', ownersRouter);
    app.use(errorHandler);

    it('GET /api/v1/audit-logs: SUPER_ADMIN=200, OWNER=403, RESIDENT=403', async () => {
      expect((await invokeApp(app, 'GET', '/api/v1/audit-logs', { 'x-test-role': 'SUPER_ADMIN' })).status).toBe(200);

      const ownerRes = await invokeApp(app, 'GET', '/api/v1/audit-logs', { 'x-test-role': 'OWNER' });
      expect(ownerRes.status).toBe(403);
      expect(ownerRes.body.code).toBe('ERR-AUTHZ-01');

      const residentRes = await invokeApp(app, 'GET', '/api/v1/audit-logs', { 'x-test-role': 'RESIDENT' });
      expect(residentRes.status).toBe(403);
      expect(residentRes.body.code).toBe('ERR-AUTHZ-01');
    });

    it('GET /api/v1/auth-sessions: SUPER_ADMIN=200, OWNER=403, RESIDENT=403', async () => {
      expect((await invokeApp(app, 'GET', '/api/v1/auth-sessions', { 'x-test-role': 'SUPER_ADMIN' })).status).toBe(200);

      const ownerRes = await invokeApp(app, 'GET', '/api/v1/auth-sessions', { 'x-test-role': 'OWNER' });
      expect(ownerRes.status).toBe(403);
      expect(ownerRes.body.code).toBe('ERR-AUTHZ-01');

      const residentRes = await invokeApp(app, 'GET', '/api/v1/auth-sessions', { 'x-test-role': 'RESIDENT' });
      expect(residentRes.status).toBe(403);
      expect(residentRes.body.code).toBe('ERR-AUTHZ-01');
    });

    it('DELETE /api/v1/auth-sessions/:id: SUPER_ADMIN=200, OWNER=403', async () => {
      const sessionId = '33333333-3333-4333-8333-333333333333';
      expect(
        (await invokeApp(app, 'DELETE', `/api/v1/auth-sessions/${sessionId}`, { 'x-test-role': 'SUPER_ADMIN' })).status
      ).toBe(200);

      const ownerRes = await invokeApp(app, 'DELETE', `/api/v1/auth-sessions/${sessionId}`, { 'x-test-role': 'OWNER' });
      expect(ownerRes.status).toBe(403);
      expect(ownerRes.body.code).toBe('ERR-AUTHZ-01');
    });

    it('GET /api/v1/branches (OWNER route): SUPER_ADMIN=200, OWNER=200, RESIDENT=403', async () => {
      expect((await invokeApp(app, 'GET', '/api/v1/branches', { 'x-test-role': 'SUPER_ADMIN' })).status).toBe(200);
      expect((await invokeApp(app, 'GET', '/api/v1/branches', { 'x-test-role': 'OWNER' })).status).toBe(200);

      const residentRes = await invokeApp(app, 'GET', '/api/v1/branches', { 'x-test-role': 'RESIDENT' });
      expect(residentRes.status).toBe(403);
      expect(residentRes.body.code).toBe('ERR-AUTHZ-01');
    });

    it('GET /api/v1/resident-portal/me/invoices (RESIDENT route): SUPER_ADMIN=200, RESIDENT=200, OWNER=403', async () => {
      expect(
        (await invokeApp(app, 'GET', '/api/v1/resident-portal/me/invoices', { 'x-test-role': 'SUPER_ADMIN' })).status
      ).toBe(200);
      expect(
        (await invokeApp(app, 'GET', '/api/v1/resident-portal/me/invoices', { 'x-test-role': 'RESIDENT' })).status
      ).toBe(200);

      const ownerRes = await invokeApp(app, 'GET', '/api/v1/resident-portal/me/invoices', { 'x-test-role': 'OWNER' });
      expect(ownerRes.status).toBe(403);
      expect(ownerRes.body.code).toBe('ERR-AUTHZ-01');
    });

    it('GET/POST /api/v1/regulations: all 3 roles can GET, only SUPER_ADMIN can POST', async () => {
      expect((await invokeApp(app, 'GET', '/api/v1/regulations', { 'x-test-role': 'SUPER_ADMIN' })).status).toBe(200);
      expect((await invokeApp(app, 'GET', '/api/v1/regulations', { 'x-test-role': 'OWNER' })).status).toBe(200);
      expect((await invokeApp(app, 'GET', '/api/v1/regulations', { 'x-test-role': 'RESIDENT' })).status).toBe(200);

      expect((await invokeApp(app, 'POST', '/api/v1/regulations', { 'x-test-role': 'OWNER' })).status).toBe(403);
      expect((await invokeApp(app, 'POST', '/api/v1/regulations', { 'x-test-role': 'RESIDENT' })).status).toBe(403);
    });

    it('GET /api/v1/violations & /types & /my: RBAC 3 role', async () => {
      expect((await invokeApp(app, 'GET', '/api/v1/violations/types', { 'x-test-role': 'RESIDENT' })).status).toBe(200);
      expect((await invokeApp(app, 'GET', '/api/v1/violations/my', { 'x-test-role': 'RESIDENT' })).status).toBe(200);
      expect((await invokeApp(app, 'GET', '/api/v1/violations', { 'x-test-role': 'RESIDENT' })).status).toBe(403);
      expect((await invokeApp(app, 'GET', '/api/v1/violations', { 'x-test-role': 'OWNER' })).status).toBe(200);
      expect((await invokeApp(app, 'POST', '/api/v1/violations/types', { 'x-test-role': 'OWNER' })).status).toBe(403);
    });

    it('GET /api/v1/owners: SUPER_ADMIN=200, OWNER=403, RESIDENT=403', async () => {
      expect((await invokeApp(app, 'GET', '/api/v1/owners', { 'x-test-role': 'SUPER_ADMIN' })).status).toBe(200);
      expect((await invokeApp(app, 'GET', '/api/v1/owners', { 'x-test-role': 'OWNER' })).status).toBe(403);
      expect((await invokeApp(app, 'GET', '/api/v1/owners', { 'x-test-role': 'RESIDENT' })).status).toBe(403);
    });
  });

  describe('AuthService.superAdminLogin', () => {
    it('authenticates valid super_admin and creates SUPER_ADMIN session', async () => {
      const passwordHash = await bcrypt.hash('SuperAdmin@123', 4);
      const mockQuery = jest
        .fn()
        .mockResolvedValueOnce({
          recordset: [
            {
              SuperAdminId: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',
              Username: 'super_admin',
              PasswordHash: passwordHash,
              FullName: 'Super Administrator',
              LockOutFields: null,
              Active: true,
            },
          ],
        })
        .mockResolvedValueOnce({ recordset: [] });

      const mockRequest = {
        input: jest.fn().mockReturnThis(),
        query: mockQuery,
      };
      (getDbPool as jest.Mock).mockResolvedValue({
        request: jest.fn(() => mockRequest),
      });

      const authService = new AuthService();
      const result = await authService.superAdminLogin('super_admin', 'SuperAdmin@123');

      expect(result.user.role).toBe('SUPER_ADMIN');
      expect(result.user.username).toBe('super_admin');
      expect(verifyToken(result.token).role).toBe('SUPER_ADMIN');
      expect(mockRequest.input).toHaveBeenCalledWith('actorType', 'NVarChar', 'SUPER_ADMIN');
    });

    it('rejects wrong password with 401 ERR-AUTH-01', async () => {
      const passwordHash = await bcrypt.hash('SuperAdmin@123', 4);
      const mockQuery = jest
        .fn()
        .mockResolvedValueOnce({
          recordset: [
            {
              SuperAdminId: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',
              Username: 'super_admin',
              PasswordHash: passwordHash,
              FullName: 'Super Administrator',
              LockOutFields: null,
              Active: true,
            },
          ],
        })
        .mockResolvedValueOnce({ recordset: [] });

      const mockRequest = {
        input: jest.fn().mockReturnThis(),
        query: mockQuery,
      };
      (getDbPool as jest.Mock).mockResolvedValue({
        request: jest.fn(() => mockRequest),
      });

      const authService = new AuthService();
      await expect(authService.superAdminLogin('super_admin', 'WrongPass')).rejects.toMatchObject({
        statusCode: 401,
        code: 'ERR-AUTH-01',
      });
    });
  });
});
