import { ClientSecretCredential } from '@azure/identity';
import { env } from './config/env.js';
import { GraphClient } from './graph/client.js';
import { SiteService } from './graph/site.js';
import { logger } from './lib/logger.js';
import { RosterService } from './repositories/roster.js';
import { TrackerService } from './repositories/tracker.js';
import { VideoService } from './repositories/videos.js';
import { VideoProgressService } from './repositories/video-progress.js';
import { AuditService } from './repositories/audit.js';
import { QuizService } from './repositories/quiz.js';
import { QuizAttemptService } from './repositories/quiz-attempts.js';
import { FormService } from './repositories/forms.js';
import { AccessCodeService } from './repositories/access-codes.js';
import { AdminService } from './repositories/admins.js';
import { AuthService } from './auth/service.js';
import { EmailService } from './email/service.js';

export interface Services {
  graph: GraphClient;
  site: SiteService;
  roster: RosterService;
  tracker: TrackerService;
  videos: VideoService;
  videoProgress: VideoProgressService;
  audit: AuditService;
  quiz: QuizService;
  quizAttempts: QuizAttemptService;
  forms: FormService;
  accessCodes: AccessCodeService;
  admins: AdminService;
  email: EmailService;
  auth: AuthService;
}

export function createServices(): Services {
  const credential = new ClientSecretCredential(
    env.ENTRA_TENANT_ID,
    env.ENTRA_CLIENT_ID,
    env.CLIENT_SECRET_VALUE,
  );

  const graph = new GraphClient({ credential, logger });
  const site = new SiteService(graph);
  const roster = new RosterService(graph, site);
  const tracker = new TrackerService(graph, site);
  const videos = new VideoService(site);
  const audit = new AuditService(graph, site);
  const videoProgress = new VideoProgressService(graph, site, audit);
  const quiz = new QuizService(graph, site);
  const quizAttempts = new QuizAttemptService(graph, site, audit);
  const forms = new FormService(graph, site, audit);
  const accessCodes = new AccessCodeService(graph, site, audit);
  const admins = new AdminService(graph, site, audit);
  const email = new EmailService();
  const auth = new AuthService(roster, accessCodes);

  return {
    graph,
    site,
    roster,
    tracker,
    videos,
    videoProgress,
    audit,
    quiz,
    quizAttempts,
    forms,
    accessCodes,
    admins,
    email,
    auth,
  };
}
