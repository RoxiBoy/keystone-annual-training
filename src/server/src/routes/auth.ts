import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { currentUser, requireSession } from '../auth/guard.js';
import { createSessionToken } from '../auth/session.js';
import { env } from '../config/env.js';
import { NotFoundError } from '../lib/errors.js';
import { toPublicEmployee } from '../repositories/roster.js';
import type { Services } from '../services.js';

const loginSchema = z.object({
  employeeId: z.string().trim().min(1).max(32),
  lastName: z.string().trim().min(1).max(80),
  accessCode: z.string().trim().max(64).optional(),
});

export function authRoutes(services: Services) {
  return async function registerAuthRoutes(app: FastifyInstance): Promise<void> {
    app.post(
      '/auth/login',
      { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } },
      async (request, reply) => {
        const body = loginSchema.parse(request.body);
        const employee = await services.auth.login(body);

        const token = await createSessionToken({
          employeeId: employee.employeeId,
          fullName: employee.fullName,
          role: 'employee',
          year: env.TRAINING_YEAR,
        });

        reply.setCookie(env.SESSION_COOKIE_NAME, token, {
          httpOnly: true,
          secure: env.IS_PRODUCTION,
          sameSite: 'lax',
          path: '/',
          maxAge: env.SESSION_TTL_HOURS * 60 * 60,
        });

        return { employee: toPublicEmployee(employee), year: env.TRAINING_YEAR };
      },
    );

    app.post('/auth/logout', async (_request, reply) => {
      reply.clearCookie(env.SESSION_COOKIE_NAME, { path: '/' });
      return { ok: true };
    });

    app.get('/me', { preHandler: requireSession }, async (request) => {
      const user = currentUser(request);
      const employee = await services.roster.findById(user.employeeId);
      if (!employee) throw new NotFoundError('Your employee record was not found. Please contact the office.');
      return { employee: toPublicEmployee(employee), year: user.year };
    });
  };
}
