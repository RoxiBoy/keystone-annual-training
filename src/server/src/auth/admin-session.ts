import { SignJWT, jwtVerify } from 'jose';
import { env } from '../config/env.js';
import { UnauthorizedError } from '../lib/errors.js';
import type { AdminRole } from '../repositories/admins.js';

const secret = new TextEncoder().encode(env.SESSION_SECRET);

export interface AdminSessionUser {
  username: string;
  displayName: string;
  role: AdminRole;
  bootstrap: boolean;
}

export interface AdminSessionPayload extends AdminSessionUser {
  sub: string;
  kind: 'admin';
  iat: number;
  exp: number;
}

export async function createAdminSessionToken(user: AdminSessionUser): Promise<string> {
  return new SignJWT({ ...user, kind: 'admin', sub: user.username })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setIssuedAt()
    .setExpirationTime(`${env.ADMIN_SESSION_TTL_HOURS}h`)
    .sign(secret);
}

export async function verifyAdminSessionToken(token: string): Promise<AdminSessionPayload> {
  try {
    const { payload } = await jwtVerify(token, secret, { algorithms: ['HS256'] });
    const username = typeof payload.username === 'string' ? payload.username : payload.sub;
    const role = payload.role as AdminRole | undefined;
    if (
      payload.kind !== 'admin' ||
      typeof username !== 'string' ||
      !username ||
      (role !== 'Training Admin' && role !== 'Supervisor' && role !== 'IT Admin')
    ) {
      throw new Error('Incomplete admin session payload');
    }

    return {
      sub: username,
      kind: 'admin',
      username,
      displayName: typeof payload.displayName === 'string' ? payload.displayName : username,
      role,
      bootstrap: payload.bootstrap === true,
      iat: typeof payload.iat === 'number' ? payload.iat : 0,
      exp: typeof payload.exp === 'number' ? payload.exp : 0,
    };
  } catch {
    throw new UnauthorizedError('Your administrator session has expired. Please sign in again.');
  }
}
