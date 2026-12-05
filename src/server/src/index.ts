import { buildApp } from './app.js';
import { env } from './config/env.js';
import { logger } from './lib/logger.js';

const app = await buildApp();

try {
  await app.listen({ port: env.PORT, host: env.HOST });
  logger.info(
    {
      url: `http://${env.HOST}:${env.PORT}`,
      site: env.SITE_URL,
      year: env.TRAINING_YEAR,
      loginRequiresCode: env.REQUIRE_ACCESS_CODE,
      nameOnlyLogin: env.ALLOW_NAME_ONLY_LOGIN,
    },
    'Keystone training API started',
  );
} catch (error) {
  logger.error({ err: error }, 'Failed to start the API');
  process.exit(1);
}

async function shutdown(signal: string): Promise<void> {
  logger.info({ signal }, 'Shutting down');
  try {
    await app.close();
    process.exit(0);
  } catch (error) {
    logger.error({ err: error }, 'Error during shutdown');
    process.exit(1);
  }
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
