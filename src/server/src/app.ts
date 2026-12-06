import Fastify, { type FastifyError, type FastifyInstance } from 'fastify';
import cookie from '@fastify/cookie';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import { ZodError } from 'zod';
import { env } from './config/env.js';
import { AppError, GraphError } from './lib/errors.js';
import { logger } from './lib/logger.js';
import { createServices, type Services } from './services.js';
import { healthRoutes } from './routes/health.js';
import { authRoutes } from './routes/auth.js';
import { trainingRoutes } from './routes/training.js';
import { adminRoutes } from './routes/admin.js';
import { renewalRoutes } from './routes/renewals.js';

export interface BuildAppOptions {
  services?: Services;
  /** Tests can silence Fastify's request logging. */
  logger?: boolean;
}

export async function buildApp(options: BuildAppOptions = {}): Promise<FastifyInstance> {
  const services = options.services ?? createServices();
  // The concrete logger type (pino) is narrower than Fastify's FastifyBaseLogger,
  // so normalize the instance type here and keep the public signature stable.
  const app = Fastify(
    options.logger === false
      ? { logger: false, trustProxy: true, bodyLimit: 15 * 1024 * 1024 }
      : { loggerInstance: logger, trustProxy: true, bodyLimit: 15 * 1024 * 1024 },
  ) as unknown as FastifyInstance;

  await app.register(helmet, {
    contentSecurityPolicy: false,
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  });

  await app.register(cors, {
    origin: env.ALLOWED_ORIGIN.split(',')
      .map((origin) => origin.trim())
      .filter(Boolean),
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
  });

  await app.register(cookie);
  await app.register(rateLimit, {
    global: true,
    max: 300,
    timeWindow: '1 minute',
  });

  app.addHook('onSend', async (request, reply, payload) => {
    reply.header('x-correlation-id', request.id);
    return payload;
  });

  app.get('/', async () => ({
    service: 'keystone-training-api',
    version: '0.1.0',
    docs: '/api/v1/health',
  }));

  app.setNotFoundHandler(async (request, reply) => {
    reply.status(404).send({
      error: {
        code: 'NOT_FOUND',
        message: `No route matches ${request.method} ${request.url}.`,
        correlationId: request.id,
      },
    });
  });

  app.setErrorHandler((error: FastifyError, request, reply) => {
    if (reply.sent) return;

    const correlationId = request.id;

    if (error instanceof AppError) {
      reply.status(error.statusCode).send({
        error: {
          code: error.code,
          message: error.message,
          details: error.details,
          correlationId,
        },
      });
      return;
    }

    if (error instanceof ZodError) {
      const fields: Record<string, string> = {};
      for (const issue of error.issues) {
        fields[issue.path.join('.') || '_'] = issue.message;
      }
      reply.status(400).send({
        error: {
          code: 'VALIDATION_FAILED',
          message: 'Please correct the highlighted fields.',
          fields,
          correlationId,
        },
      });
      return;
    }

    if (error instanceof GraphError) {
      request.log.error(
        { status: error.status, code: error.code, requestId: error.requestId },
        'Microsoft Graph request failed',
      );
      reply.status(502).send({
        error: {
          code: 'SHAREPOINT_UNAVAILABLE',
          message: 'SharePoint is temporarily unavailable. Please try again in a moment.',
          correlationId,
        },
      });
      return;
    }

    if (typeof error.statusCode === 'number' && error.statusCode >= 400 && error.statusCode < 500) {
      reply.status(error.statusCode).send({
        error: {
          code: error.code ?? 'BAD_REQUEST',
          message: error.message,
          correlationId,
        },
      });
      return;
    }

    request.log.error({ err: error }, 'Unhandled request error');
    reply.status(500).send({
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Something went wrong. Please try again or contact the Keystone office.',
        correlationId,
      },
    });
  });

  // Register routes after the error handler so encapsulated route plugins
  // inherit it; otherwise Zod and AppError failures fall through to Fastify's
  // default 500 response.
  await app.register(healthRoutes(services));
  await app.register(authRoutes(services), { prefix: '/api/v1' });
  await app.register(trainingRoutes(services), { prefix: '/api/v1' });
  await app.register(adminRoutes(services), { prefix: '/api/v1' });
  await app.register(renewalRoutes(services), { prefix: '/api/v1' });

  return app;
}
