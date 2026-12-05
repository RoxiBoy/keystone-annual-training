import { SignJWT, jwtVerify } from 'jose';
import { env } from '../config/env.js';
import { UnauthorizedError } from '../lib/errors.js';

const secret = new TextEncoder().encode(env.SESSION_SECRET);

export interface SessionUser {
  employeeId: string;
  fullName: string;
  role: 'employee';
  year: number;
}

export interface SessionPayload extends SessionUser {
  sub: string;
  iat: number;
  exp: number;
}

export async function createSessionToken(user: SessionUser): Promise<string> {
  return new SignJWT({ ...user, sub: user.employeeId })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setIssuedAt()
    .setExpirationTime(`${env.SESSION_TTL_HOURS}h`)
    .sign(secret);
}

export async function verifySessionToken(token: string): Promise<SessionPayload> {
  try {
    const { payload } = await jwtVerify(token, secret, { algorithms: ['HS256'] });
    const employeeId = typeof payload.employeeId === 'string' ? payload.employeeId : payload.sub;
    const fullName = typeof payload.fullName === 'string' ? payload.fullName : '';
    const year = typeof payload.year === 'number' ? payload.year : env.TRAINING_YEAR;

    if (typeof employeeId !== 'string' || !employeeId || !fullName) {
      throw new Error('Incomplete session payload');
    }

    return {
      sub: employeeId,
      employeeId,
      fullName,
      role: 'employee',
      year,
      iat: typeof payload.iat === 'number' ? payload.iat : 0,
      exp: typeof payload.exp === 'number' ? payload.exp : 0,
    };
  } catch {
    throw new UnauthorizedError('Your session has expired. Please sign in again.');
  }
}
