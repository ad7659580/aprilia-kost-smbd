import { generateToken, verifyToken, hashJti } from '../src/core/security/jwt';
import { AppError } from '../src/core/errors/appError';

describe('jwt Service', () => {
  const sub = 'OW-001';
  const role = 'OWNER' as const;

  it('should generate a valid JWT token and verify it', () => {
    const { token, jti, jtiHash, expiresAt } = generateToken(sub, role);
    expect(typeof token).toBe('string');
    expect(typeof jti).toBe('string');
    expect(typeof jtiHash).toBe('string');
    expect(expiresAt).toBeInstanceOf(Date);

    const decoded = verifyToken(token);
    expect(decoded.sub).toBe(sub);
    expect(decoded.role).toBe(role);
    expect(decoded.jti).toBe(jti);
  });

  it('should include roomId in token payload for resident', () => {
    const residentSub = 'RES-001';
    const residentRole = 'RESIDENT' as const;
    const roomId = 'RM-101';

    const { token } = generateToken(residentSub, residentRole, roomId);
    const decoded = verifyToken(token);

    expect(decoded.sub).toBe(residentSub);
    expect(decoded.role).toBe(residentRole);
    expect(decoded.roomId).toBe(roomId);
  });

  it('should hash jti deterministically using SHA-256', () => {
    const jti = 'b6d3b41e-61f8-4e3b-9a9f-3d605c3127db';
    const hash1 = hashJti(jti);
    const hash2 = hashJti(jti);
    expect(hash1).toBe(hash2);
    expect(hash1.length).toBe(64);
  });

  it('should throw AppError when token is malformed', () => {
    expect(() => {
      verifyToken('invalid.jwt.token');
    }).toThrow(AppError);
  });
});
