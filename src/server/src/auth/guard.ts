import type { FastifyReply, FastifyRequest } from 'fastify';
import { env } from '../config/env.js';
import { UnauthorizedError } from '../lib/errors.js';
import { verifySessionToken } from './session.js';

export async function requireSession(request: FastifyRequest, _reply: FastifyReply): Promise<void> {
  const token = request.cookies[env.SESSION_COOKIE_NAME];
  if (!token) throw new UnauthorizedError('Sign in required.');

  const session = await verifySessionToken(token);
  request.user = {
    employeeId: session.employeeId,
    fullName: session.fullName,
    role: session.role,
    year: session.year,
  };
}

export function currentUser(request: FastifyRequest) {
  if (!request.user) throw new UnauthorizedError('Sign in required.');
  return request.user;
}
