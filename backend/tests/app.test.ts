jest.mock('../src/core/database/pool', () => ({
  getPool: jest.fn().mockRejectedValue(new Error('DB not connected')),
  closePool: jest.fn(),
  sql: {}
}));

jest.mock('../src/core/database/sessionContext', () => ({
  withActorContext: jest.fn((actorId, actorType, callback) => callback({}))
}));

import request from 'supertest';
import app from '../src/app';

describe('Express Application & Core Middlewares', () => {
  it('GET /api/v1/health should return 200 OK with status and uptime', async () => {
    const res = await request(app).get('/api/v1/health');
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('status', 'ok');
    expect(res.body).toHaveProperty('timestamp');
    expect(res.body).toHaveProperty('uptime');
  });

  it('GET /api/v1/non-existent-route should return 404 with structured error', async () => {
    const res = await request(app).get('/api/v1/non-existent-route');
    expect(res.status).toBe(404);
    expect(res.body.status).toBe('error');
    expect(res.body.code).toBe('ERR-ROUTE-01');
    expect(res.body.message).toContain('tidak ditemukan');
  });

  it('POST /api/v1/auth/owner/login with invalid payload should return 422 Unprocessable Entity', async () => {
    const res = await request(app)
      .post('/api/v1/auth/owner/login')
      .send({ email: 'invalid-email', password: '' });
    expect(res.status).toBe(422);
    expect(res.body.status).toBe('error');
    expect(res.body.code).toBe('ERR-VAL-01');
    expect(res.body.details).toBeDefined();
  });

  it('POST /api/v1/auth/resident/login with missing fields should return 422 Unprocessable Entity', async () => {
    const res = await request(app)
      .post('/api/v1/auth/resident/login')
      .send({});
    expect(res.status).toBe(422);
    expect(res.body.status).toBe('error');
    expect(res.body.code).toBe('ERR-VAL-01');
  });

  it('GET /api/v1/branches without authorization token should return 401 Unauthorized', async () => {
    const res = await request(app).get('/api/v1/branches');
    expect(res.status).toBe(401);
    expect(res.body.status).toBe('error');
    expect(res.body.code).toBe('ERR-AUTH-04');
  });
});
