import type { FastifyInstance } from 'fastify';
import { env } from '../config/env.js';
import type { Services } from '../services.js';

const startedAt = Date.now();

export function healthRoutes(services: Services) {
  return async function registerHealthRoutes(app: FastifyInstance): Promise<void> {
    async function buildHealth(deep: boolean) {
      const payload: Record<string, unknown> = {
        status: 'ok',
        service: 'keystone-training-api',
        version: '0.1.0',
        environment: env.NODE_ENV,
        time: new Date().toISOString(),
        uptimeSeconds: Math.round((Date.now() - startedAt) / 1000),
        config: {
          graphConfigured: Boolean(env.ENTRA_TENANT_ID && env.ENTRA_CLIENT_ID && env.CLIENT_SECRET_VALUE),
          siteConfigured: Boolean(env.SITE_ID),
          sessionConfigured: Boolean(env.SESSION_SECRET),
          trainingYear: env.TRAINING_YEAR,
          login: {
            requireAccessCode: env.REQUIRE_ACCESS_CODE,
            allowNameOnlyLogin: env.ALLOW_NAME_ONLY_LOGIN,
          },
        },
      };

      if (deep) {
        try {
          const [site, lists, employees, videos] = await Promise.all([
            services.site.getSite(),
            services.site.getLists(),
            services.roster.listEmployees(),
            services.videos.listVideos(),
          ]);
          const videoProgressList = lists.find(
            (list) => list.name === env.VIDEO_PROGRESS_LIST_NAME,
          );
          const auditList = lists.find((list) => list.name === env.AUDIT_LIST_NAME);
          const quizAttemptsList = lists.find(
            (list) => list.name === env.QUIZ_ATTEMPTS_LIST_NAME,
          );
          const quizAnswersList = lists.find(
            (list) => list.name === env.QUIZ_ANSWERS_LIST_NAME,
          );

          payload.graph = {
            ok: true,
            siteId: site.id,
            siteName: site.displayName,
            listCount: lists.length,
            rosterCount: employees.length,
            videoCount: videos.length,
          };
          payload.provisioning = {
            videoProgressList: Boolean(videoProgressList),
            auditList: Boolean(auditList),
            quizAttemptsList: Boolean(quizAttemptsList),
            quizAnswersList: Boolean(quizAnswersList),
            readyForProgress: Boolean(videoProgressList && auditList),
            readyForQuiz: Boolean(quizAttemptsList && quizAnswersList),
          };
        } catch (error) {
          payload.status = 'degraded';
          payload.graph = {
            ok: false,
            error: error instanceof Error ? error.message : 'Unknown Graph error',
          };
        }
      }

      return payload;
    }

    app.get('/health', async () => buildHealth(false));
    app.get('/api/v1/health', async () => buildHealth(false));
    app.get('/api/v1/health/deep', async () => buildHealth(true));
  };
}
