import type { FastifyReply, FastifyRequest } from 'fastify';
import { env } from '../config/env.js';
import { ForbiddenError, UnauthorizedError } from '../lib/errors.js';
import { verifyAdminSessionToken } from './admin-session.js';
import type { AdminRole } from '../repositories/admins.js';

export async function requireAdmin(request: FastifyRequest, _reply: FastifyReply): Promise<void> {
  const token = request.cookies[env.ADMIN_SESSION_COOKIE_NAME];
  if (!token) throw new UnauthorizedError('Administrator sign-in required.');

  const session = await verifyAdminSessionToken(token);
  request.admin = {
    username: session.username,
    displayName: session.displayName,
    role: session.role,
    bootstrap: session.bootstrap,
  };
}

export function currentAdmin(request: FastifyRequest) {
  if (!request.admin) throw new UnauthorizedError('Administrator sign-in required.');
  return request.admin;
}

export function requireAdminRole(...roles: AdminRole[]) {
  return async function checkRole(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    await requireAdmin(request, reply);
    const admin = currentAdmin(request);
    if (!roles.includes(admin.role)) {
      throw new ForbiddenError('Your administrator role does not allow this action.');
    }
  };
}
