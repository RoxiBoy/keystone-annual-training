import type { AdminSessionUser } from '../auth/admin-session.js';
import type { SessionUser } from '../auth/session.js';

declare module 'fastify' {
  interface FastifyRequest {
    user?: SessionUser;
    admin?: AdminSessionUser;
  }
}
