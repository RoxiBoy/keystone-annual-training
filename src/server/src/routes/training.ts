import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { currentUser, requireSession } from '../auth/guard.js';
import { env } from '../config/env.js';
import {
  ACKNOWLEDGMENT_FORM_KEY,
  FORM_DEFINITIONS,
  HEALTH_FORM_KEYS,
  getFormDefinition,
  type FormAnswers,
} from '../config/forms.js';
import {
  QUIZ_SETTINGS,
  QUIZ_SCORED_QUESTION_COUNT,
  evaluateAttemptState,
  gradeAnswers,
  listQuizQuestions,
  type QuizAttemptState,
  type QuizGrade,
} from '../config/quiz.js';
import { AppError, NotProvisionedError, NotFoundError } from '../lib/errors.js';
import { toPublicEmployee } from '../repositories/roster.js';
import {
  isCompleteStatus,
  toPublicFormDefinition,
  toPublicFormRecord,
  type FormsSummary,
} from '../repositories/forms.js';
import type { TrackerRecord } from '../repositories/tracker.js';
import type { VideoProgressRecord } from '../repositories/video-progress.js';
import type { QuizAttemptRecord } from '../repositories/quiz-attempts.js';
import type { Services } from '../services.js';
import { buildCertificatePdf, certificateIdFor } from '../services/certificate.js';

type StepState = 'complete' | 'in_progress' | 'available' | 'locked' | 'not_started';

interface TrainingStep {
  key: string;
  label: string;
  state: StepState;
  detail: string;
}

const videoKeySchema = z.object({
  key: z.string().trim().min(1).max(64),
});

const attemptIdSchema = z.object({
  id: z.string().trim().min(1).max(64),
});

const progressSchema = z.object({
  positionSeconds: z.number().finite().min(0).max(86_400),
  durationSeconds: z.number().finite().positive().max(86_400).optional(),
  watchedSeconds: z.number().finite().min(0).max(86_400).optional(),
  progressPercent: z.number().finite().min(0).max(100).optional(),
  completed: z.boolean().optional(),
  playCount: z.number().int().min(0).max(100_000).optional(),
  deviceClass: z.enum(['mobile', 'tablet', 'desktop']).optional(),
});

const answerMapSchema = z
  .record(z.string().trim().min(1).max(64), z.enum(['A', 'B', 'C', 'D']))
  .refine((answers) => Object.keys(answers).length <= 40, {
    message: 'Too many answers were submitted.',
  });

const saveAnswersSchema = z.object({ answers: answerMapSchema });
const submitSchema = z.object({ answers: answerMapSchema.optional() });

const formKeySchema = z.object({
  key: z.string().trim().min(1).max(64),
});

const formAnswerSchema = z
  .record(
    z.string().trim().min(1).max(64),
    z.union([z.string().max(4000), z.array(z.string().max(200)).max(20)]),
  )
  .refine((answers) => Object.keys(answers).length <= 200, {
    message: 'Too many answers were submitted.',
  });

const saveFormSchema = z.object({ answers: formAnswerSchema });
const submitFormSchema = z.object({ answers: formAnswerSchema });

interface ProgressSnapshot {
  available: boolean;
  map: Record<string, VideoProgressRecord>;
  completedCount: number;
  totalCount: number;
}

interface QuizSnapshot {
  available: boolean;
  attempts: QuizAttemptRecord[];
  state: QuizAttemptState | null;
}

async function loadProgress(
  services: Services,
  employeeId: string,
  year: number,
  videoCount: number,
): Promise<ProgressSnapshot> {
  try {
    const map = await services.videoProgress.getMap(employeeId, year);
    return {
      available: true,
      map,
      completedCount: Object.values(map).filter((entry) => entry.completed).length,
      totalCount: videoCount,
    };
  } catch (error) {
    if (error instanceof NotFoundError) {
      return { available: false, map: {}, completedCount: 0, totalCount: videoCount };
    }
    throw error;
  }
}

async function loadQuiz(
  services: Services,
  employeeId: string,
  year: number,
): Promise<QuizSnapshot> {
  try {
    const summary = await services.quizAttempts.summary(employeeId, year);
    return { available: true, attempts: summary.attempts, state: summary.state };
  } catch (error) {
    if (error instanceof NotFoundError) {
      return { available: false, attempts: [], state: null };
    }
    throw error;
  }
}

async function loadVideoCompletion(services: Services, employeeId: string, year: number) {
  const [record, videos] = await Promise.all([
    services.tracker.find(employeeId, year),
    services.videos.listVideos(),
  ]);
  const progress = await loadProgress(services, employeeId, year, videos.length);
  const complete =
    (record?.videoCompleted ?? false) ||
    (progress.totalCount > 0 && progress.completedCount >= progress.totalCount);
  return { record, videos, progress, complete };
}

interface FormCompletion {
  healthComplete: boolean;
  acknowledgmentComplete: boolean;
  healthCompletedCount: number;
  perForm: Record<string, boolean>;
}

/**
 * Form responses are authoritative once a form list exists. Missing lists fall
 * back to the tracker so existing records keep working during provisioning.
 */
function deriveFormCompletion(
  summary: FormsSummary,
  record: TrackerRecord | null,
): FormCompletion {
  const trackerHealth: Record<string, boolean> = {
    'tb-screening': record?.tbScreeningCompleted ?? false,
    'tb-risk': record?.baselineTbRiskAssessmentComplete ?? false,
    'health-statement': record?.healthStatementCompleted ?? false,
    'hep-b': record?.hepBFormCompleted ?? false,
  };
  const provisionedHealth = HEALTH_FORM_KEYS.filter(
    (key) => summary.statuses[key]?.provisioned,
  );
  const perForm: Record<string, boolean> = {};

  for (const key of HEALTH_FORM_KEYS) {
    const status = summary.statuses[key];
    perForm[key] = status?.provisioned
      ? isCompleteStatus(status.status)
      : trackerHealth[key] ?? false;
  }

  const healthComplete =
    provisionedHealth.length === 0
      ? (record?.formsSigned ?? false)
      : HEALTH_FORM_KEYS.every((key) => perForm[key]);

  const acknowledgmentStatus = summary.statuses[ACKNOWLEDGMENT_FORM_KEY];
  const acknowledgmentComplete = acknowledgmentStatus?.provisioned
    ? isCompleteStatus(acknowledgmentStatus.status)
    : (record?.acknowledgementSigned ?? false);

  perForm[ACKNOWLEDGMENT_FORM_KEY] = acknowledgmentComplete;
  const healthCompletedCount = HEALTH_FORM_KEYS.filter((key) => perForm[key]).length;

  return { healthComplete, acknowledgmentComplete, healthCompletedCount, perForm };
}

function buildCertificateGates(input: {
  videosComplete: boolean;
  quizPassed: boolean;
  formCompletion: FormCompletion;
}) {
  return [
    { key: 'videos', label: 'Required videos complete', met: input.videosComplete },
    { key: 'quiz', label: 'Knowledge Check passed', met: input.quizPassed },
    {
      key: 'tb-screening',
      label: 'TB Screening received',
      met: input.formCompletion.perForm['tb-screening'] ?? false,
    },
    {
      key: 'tb-risk',
      label: 'TB Risk Assessment received',
      met: input.formCompletion.perForm['tb-risk'] ?? false,
    },
    {
      key: 'health-statement',
      label: 'Health Statement received',
      met: input.formCompletion.perForm['health-statement'] ?? false,
    },
    {
      key: 'hep-b',
      label: 'Hepatitis B Acknowledgment received',
      met: input.formCompletion.perForm['hep-b'] ?? false,
    },
    {
      key: 'acknowledgment',
      label: 'Annual acknowledgment signed',
      met: input.formCompletion.perForm[ACKNOWLEDGMENT_FORM_KEY] ?? false,
    },
  ];
}

function deriveSteps(
  record: TrackerRecord | null,
  progress: ProgressSnapshot,
  videoStarted: boolean,
  quiz: { passed: boolean; score: number | null },
  forms: FormCompletion,
): TrainingStep[] {
  const videosComplete =
    (record?.videoCompleted ?? false) ||
    (progress.totalCount > 0 && progress.completedCount >= progress.totalCount);
  const quizPassed = quiz.passed || (record?.finalPassed ?? false);
  const formsSigned = forms.healthComplete;
  const acknowledgmentSigned = forms.acknowledgmentComplete;
  const certificateIssued = record?.certificateIssued ?? false;
  const started = videoStarted || Boolean(record && record.trainingStatus !== 'Assigned');

  return [
    {
      key: 'videos',
      label: 'Watch the required videos',
      state: videosComplete ? 'complete' : started ? 'in_progress' : 'available',
      detail: videosComplete
        ? 'All required videos complete'
        : `${progress.completedCount} of ${progress.totalCount} modules complete`,
    },
    {
      key: 'quiz',
      label: 'Pass the Knowledge Check',
      state: quizPassed ? 'complete' : videosComplete ? 'available' : 'locked',
      detail: quizPassed
        ? `Passed${quiz.score !== null ? ` with ${quiz.score}%` : ''}`
        : videosComplete
          ? 'Ready when you are'
          : 'Finish the videos first',
    },
    {
      key: 'forms',
      label: 'Complete the annual health forms',
      state: formsSigned ? 'complete' : quizPassed ? 'available' : 'locked',
      detail: formsSigned
        ? 'All forms received'
        : `${forms.healthCompletedCount} of ${HEALTH_FORM_KEYS.length} health forms complete`,
    },
    {
      key: 'acknowledgment',
      label: 'Sign the annual acknowledgment',
      state: acknowledgmentSigned ? 'complete' : formsSigned ? 'available' : 'locked',
      detail: acknowledgmentSigned ? 'Signed' : 'Typed signature and date',
    },
    {
      key: 'certificate',
      label: 'Receive your certificate',
      state: certificateIssued ? 'complete' : acknowledgmentSigned ? 'available' : 'locked',
      detail: certificateIssued ? 'Ready to download or print' : 'Available after every step is complete',
    },
  ];
}

function toAttemptView(attempt: QuizAttemptRecord) {
  return {
    id: attempt.attemptId,
    attemptNumber: attempt.attemptNumber,
    status: attempt.status,
    quizVersion: attempt.quizVersion,
    startedAt: attempt.startedAt,
    expiresAt: attempt.expiresAt,
    submittedAt: attempt.submittedAt,
    score: attempt.score,
    passed: attempt.passed,
  };
}

function buildQuizResult(attempt: QuizAttemptRecord, grade: QuizGrade, state: QuizAttemptState) {
  return {
    attemptId: attempt.attemptId,
    score: grade.score,
    passed: grade.passed,
    correctCount: grade.correctCount,
    totalScored: grade.totalScored,
    earnedPoints: grade.earnedPoints,
    totalPoints: grade.totalPoints,
    passMarkPercent: QUIZ_SETTINGS.passMarkPercent,
    attemptsUsed: state.attemptsUsed,
    attemptsRemaining: state.attemptsRemaining,
    cooldownUntil: grade.passed ? null : state.cooldownUntil,
    submittedAt: attempt.submittedAt,
    topics: grade.topics,
  };
}

async function findOwnedAttempt(
  services: Services,
  employeeId: string,
  year: number,
  attemptId: string,
): Promise<QuizAttemptRecord> {
  const attempt = await services.quizAttempts.find(employeeId, year, attemptId);
  if (!attempt) throw new NotFoundError('That Knowledge Check attempt was not found.');
  return attempt;
}

function ensureOpenAttempt(attempt: QuizAttemptRecord): void {
  if (attempt.status !== 'In Progress') {
    throw new AppError(
      409,
      'QUIZ_ATTEMPT_CLOSED',
      'This Knowledge Check attempt is already finished. Start a new attempt.',
    );
  }
  if (new Date(attempt.expiresAt).getTime() <= Date.now()) {
    throw new AppError(
      409,
      'QUIZ_ATTEMPT_EXPIRED',
      'This attempt expired. Start a new attempt to continue.',
    );
  }
}

async function ensureFormsUnlocked(
  services: Services,
  employeeId: string,
  year: number,
): Promise<void> {
  const quiz = await loadQuiz(services, employeeId, year);
  if (!quiz.available || !quiz.state?.passed) {
    throw new AppError(
      409,
      'FORMS_LOCKED',
      'Pass the Knowledge Check before completing the annual forms.',
    );
  }
}

async function ensureAcknowledgmentUnlocked(
  services: Services,
  employeeId: string,
  year: number,
  formKey: string,
): Promise<void> {
  if (formKey !== ACKNOWLEDGMENT_FORM_KEY) return;

  const [summary, record] = await Promise.all([
    services.forms.summary(employeeId, year),
    services.tracker.find(employeeId, year),
  ]);
  const completion = deriveFormCompletion(summary, record);
  if (!completion.healthComplete) {
    throw new AppError(
      409,
      'ACKNOWLEDGMENT_LOCKED',
      'Complete the four annual health forms before signing the acknowledgment.',
    );
  }
}

export function trainingRoutes(services: Services) {
  return async function registerTrainingRoutes(app: FastifyInstance): Promise<void> {
    app.get('/training/current', { preHandler: requireSession }, async (request) => {
      const user = currentUser(request);
      const employee = await services.roster.findById(user.employeeId);
      if (!employee) throw new NotFoundError('Your employee record was not found. Please contact the office.');

      const [record, videos, quiz, formsSummary] = await Promise.all([
        services.tracker.find(employee.employeeId, user.year),
        services.videos.listVideos(),
        loadQuiz(services, employee.employeeId, user.year),
        services.forms.summary(employee.employeeId, user.year),
      ]);
      const progress = await loadProgress(services, employee.employeeId, user.year, videos.length);
      const videoStarted = Object.values(progress.map).some(
        (entry) => entry.completed || entry.positionSeconds > 0 || entry.progressPercent > 0,
      );

      const quizPassed = quiz.state?.passed ?? false;
      const quizScore = quiz.state?.bestScore ?? record?.latestCount ?? null;
      const formCompletion = deriveFormCompletion(formsSummary, record);
      const steps = deriveSteps(record, progress, videoStarted, {
        passed: quizPassed,
        score: quizScore,
      }, formCompletion);
      const nextStep = steps.find((step) => step.state !== 'complete');

      return {
        employee: toPublicEmployee(employee),
        year: user.year,
        assigned: Boolean(record),
        status: record?.trainingStatus ?? (videoStarted ? 'In progress' : 'Not Assigned'),
        assignedDate: record?.assignedDate ?? null,
        dueDate: record?.dueDate ?? null,
        quizScore,
        certificateIssued: record?.certificateIssued ?? false,
        formsComplete: formCompletion.healthComplete,
        acknowledgmentComplete: formCompletion.acknowledgmentComplete,
        steps,
        nextAction: nextStep?.key ?? 'complete',
      };
    });

    app.get('/videos', { preHandler: requireSession }, async (request) => {
      const user = currentUser(request);
      const videos = await services.videos.listVideos();
      const progress = await loadProgress(services, user.employeeId, user.year, videos.length);

      return {
        videos,
        progress: progress.map,
        progressAvailable: progress.available,
        progressNote: progress.available
          ? 'Progress saves automatically as you watch. A module counts as complete at 90%.'
          : 'Per-video progress storage is not provisioned yet. Playback works; progress will be persisted once the AT Video Progress list is created.',
        completedCount: progress.completedCount,
        totalCount: progress.totalCount,
      };
    });

    app.get('/videos/:key/token', { preHandler: requireSession }, async (request) => {
      const user = currentUser(request);
      const { key } = videoKeySchema.parse(request.params);
      const grant = await services.videos.getPlaybackGrant(key);

      // Playback is not blocked by audit availability.
      void services.audit.record({
        eventType: 'Video Token Issued',
        actorType: 'Employee',
        actorId: user.employeeId,
        targetEmployeeId: user.employeeId,
        trainingYear: user.year,
        ip: request.ip,
        userAgent: request.headers['user-agent'],
        correlationId: request.id,
        details: { videoKey: key },
      });

      return grant;
    });

    app.post('/videos/:key/progress', { preHandler: requireSession }, async (request) => {
      const user = currentUser(request);
      const { key } = videoKeySchema.parse(request.params);
      const body = progressSchema.parse(request.body ?? {});
      const video = await services.videos.getVideoByKey(key);

      try {
        return await services.videoProgress.upsert(user.employeeId, user.year, video.key, body, {
          videoVersion: video.fileName,
          ip: request.ip,
          userAgent: request.headers['user-agent'],
          correlationId: request.id,
        });
      } catch (error) {
        if (error instanceof NotFoundError) {
          throw new NotProvisionedError(
            'Progress storage is not available yet. Playback works, but your position cannot be saved. Please contact the Keystone office.',
          );
        }
        throw error;
      }
    });

    app.get('/quiz', { preHandler: requireSession }, async (request) => {
      const user = currentUser(request);
      const video = await loadVideoCompletion(services, user.employeeId, user.year);
      const quiz = await loadQuiz(services, user.employeeId, user.year);
      const state = quiz.state;

      let canStart = false;
      let reason: string | null = null;
      let reasonCode:
        | 'videos'
        | 'not-provisioned'
        | 'passed'
        | 'in-progress'
        | 'cooldown'
        | 'max-attempts'
        | 'ready' = 'ready';
      if (!video.complete) {
        reasonCode = 'videos';
        reason = `Finish all ${video.progress.totalCount} required videos first.`;
      } else if (!quiz.available || !state) {
        reasonCode = 'not-provisioned';
        reason = 'The Knowledge Check storage has not been provisioned yet. Please contact the Keystone office.';
      } else if (state.passed) {
        reasonCode = 'passed';
        reason = 'You already passed this year. Open the forms to continue.';
      } else if (state.reason === 'in-progress') {
        reasonCode = 'in-progress';
        reason = 'You have an attempt in progress. Resume it to continue.';
      } else if (state.reason === 'cooldown' && state.cooldownUntil) {
        reasonCode = 'cooldown';
        reason = `You can retake the Knowledge Check after ${state.cooldownUntil}.`;
      } else if (state.reason === 'max-attempts') {
        reasonCode = 'max-attempts';
        reason = 'You have used all attempts. Please contact the Keystone office for help.';
      } else {
        canStart = true;
      }

      return {
        available: quiz.available,
        canStart,
        reason,
        reasonCode,
        passMarkPercent: QUIZ_SETTINGS.passMarkPercent,
        maxAttempts: QUIZ_SETTINGS.maxAttempts,
        attemptsUsed: state?.attemptsUsed ?? 0,
        attemptsRemaining: state?.attemptsRemaining ?? QUIZ_SETTINGS.maxAttempts,
        cooldownUntil: state?.cooldownUntil ?? null,
        activeAttemptId: state?.activeAttemptId ?? null,
        lastResult: state?.lastResult ?? null,
        bestScore: state?.bestScore ?? null,
        passed: state?.passed ?? false,
        questionCount: listQuizQuestions().length,
        scoredCount: QUIZ_SCORED_QUESTION_COUNT,
        version: QUIZ_SETTINGS.version,
        contentStatus: QUIZ_SETTINGS.contentStatus,
        videoCompletedCount: video.progress.completedCount,
        videoTotalCount: video.progress.totalCount,
      };
    });

    app.get('/quiz/attempts', { preHandler: requireSession }, async (request) => {
      const user = currentUser(request);
      const quiz = await loadQuiz(services, user.employeeId, user.year);
      return {
        available: quiz.available,
        attempts: quiz.attempts
          .filter((attempt) => attempt.status !== 'In Progress' || attempt.attemptId === quiz.state?.activeAttemptId)
          .map(toAttemptView)
          .sort((a, b) => b.attemptNumber - a.attemptNumber),
      };
    });

    app.post(
      '/quiz/attempts',
      {
        preHandler: requireSession,
        config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
      },
      async (request) => {
        const user = currentUser(request);
        const video = await loadVideoCompletion(services, user.employeeId, user.year);
        if (!video.complete) {
          throw new AppError(
            409,
            'QUIZ_LOCKED',
            'Finish all required videos before starting the Knowledge Check.',
          );
        }

        const quiz = await loadQuiz(services, user.employeeId, user.year);
        if (!quiz.available || !quiz.state) {
          throw new NotProvisionedError(
            'The Knowledge Check storage is not provisioned yet. Please contact the Keystone office.',
          );
        }

        const state = quiz.state;
        if (state.passed) {
          throw new AppError(
            409,
            'QUIZ_ALREADY_PASSED',
            'You already passed the Knowledge Check for this year.',
          );
        }

        if (state.activeAttemptId) {
          const active = quiz.attempts.find((attempt) => attempt.attemptId === state.activeAttemptId);
          if (active) {
            return {
              attempt: toAttemptView(active),
              questions: listQuizQuestions(),
              answers: active.draftAnswers,
            };
          }
        }

        if (state.reason === 'cooldown' && state.cooldownUntil) {
          throw new AppError(
            429,
            'QUIZ_COOLDOWN',
            `You can retake the Knowledge Check after ${state.cooldownUntil}.`,
            { cooldownUntil: state.cooldownUntil },
          );
        }

        if (state.reason === 'max-attempts') {
          throw new AppError(
            409,
            'QUIZ_MAX_ATTEMPTS',
            'You have used all attempts. Please contact the Keystone office for help.',
          );
        }

        const attempt = await services.quizAttempts.create(
          user.employeeId,
          user.year,
          state.attemptsUsed + 1,
          { ip: request.ip, userAgent: request.headers['user-agent'] },
        );

        return {
          attempt: toAttemptView(attempt),
          questions: listQuizQuestions(),
          answers: {},
        };
      },
    );

    app.get('/quiz/attempts/:id', { preHandler: requireSession }, async (request) => {
      const user = currentUser(request);
      const { id } = attemptIdSchema.parse(request.params);
      const attempt = await findOwnedAttempt(services, user.employeeId, user.year, id);

      if (attempt.status === 'In Progress' && new Date(attempt.expiresAt).getTime() <= Date.now()) {
        await services.quizAttempts.markExpired(attempt);
        throw new AppError(
          409,
          'QUIZ_ATTEMPT_EXPIRED',
          'This attempt expired. Start a new attempt to continue.',
        );
      }

      const quiz = await loadQuiz(services, user.employeeId, user.year);
      const state = quiz.state ?? evaluateAttemptState(quiz.attempts);
      const grade = attempt.status === 'Submitted' ? gradeAnswers(attempt.draftAnswers) : null;

      return {
        attempt: toAttemptView(attempt),
        questions: listQuizQuestions(),
        answers: attempt.draftAnswers,
        result: grade ? buildQuizResult(attempt, grade, state) : null,
      };
    });

    app.patch('/quiz/attempts/:id', { preHandler: requireSession }, async (request) => {
      const user = currentUser(request);
      const { id } = attemptIdSchema.parse(request.params);
      const body = saveAnswersSchema.parse(request.body ?? {});
      const attempt = await findOwnedAttempt(services, user.employeeId, user.year, id);
      ensureOpenAttempt(attempt);

      await services.quizAttempts.saveDraft(attempt, body.answers);
      return { saved: true, savedAt: new Date().toISOString() };
    });

    app.post(
      '/quiz/attempts/:id/submit',
      {
        preHandler: requireSession,
        config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
      },
      async (request) => {
        const user = currentUser(request);
        const { id } = attemptIdSchema.parse(request.params);
        const body = submitSchema.parse(request.body ?? {});
        const attempt = await findOwnedAttempt(services, user.employeeId, user.year, id);

        if (attempt.status === 'Submitted') {
          const quiz = await loadQuiz(services, user.employeeId, user.year);
          const state = quiz.state ?? evaluateAttemptState(quiz.attempts);
          return buildQuizResult(attempt, gradeAnswers(attempt.draftAnswers), state);
        }

        ensureOpenAttempt(attempt);

        const answers = body.answers ?? attempt.draftAnswers;
        const grade = gradeAnswers(answers);
        if (!grade.ok) {
          throw new AppError(
            422,
            'QUIZ_INCOMPLETE',
            'Answer every question, including the compliance acknowledgment, before submitting.',
            { missing: grade.missing, invalid: grade.invalid },
          );
        }

        const submitted = await services.quizAttempts.submit(attempt, grade, {
          answers,
          ip: request.ip,
          userAgent: request.headers['user-agent'],
          correlationId: request.id,
        });

        const quiz = await loadQuiz(services, user.employeeId, user.year);
        const state = quiz.state ?? evaluateAttemptState(quiz.attempts);
        return buildQuizResult(submitted, grade, state);
      },
    );

    app.get('/forms', { preHandler: requireSession }, async (request) => {
      const user = currentUser(request);
      const [summary, record, quiz] = await Promise.all([
        services.forms.summary(user.employeeId, user.year),
        services.tracker.find(user.employeeId, user.year),
        loadQuiz(services, user.employeeId, user.year),
      ]);
      const completion = deriveFormCompletion(summary, record);
      const quizPassed = quiz.state?.passed ?? false;

      const forms = FORM_DEFINITIONS.map((form) => {
        const status = summary.statuses[form.key]!;
        return {
          ...toPublicFormDefinition(form),
          status: status.status,
          provisioned: status.provisioned,
          submittedAt: status.submittedAt,
          validatedAt: status.validatedAt,
          reviewFlags: status.reviewFlags,
        };
      });

      const note =
        summary.provisionedCount < summary.totalCount
          ? 'Some form response lists have not been created yet. Those forms cannot be submitted until the Keystone site owner provisions them.'
          : !quizPassed
            ? 'Forms unlock after you pass the Knowledge Check.'
            : 'The form wording is draft pending management approval. Your answers are recorded against this form version.';

      return {
        forms,
        unlocked: quizPassed,
        quizPassed,
        healthComplete: completion.healthComplete,
        acknowledgmentComplete: completion.acknowledgmentComplete,
        allComplete: completion.healthComplete && completion.acknowledgmentComplete,
        provisionedCount: summary.provisionedCount,
        totalCount: summary.totalCount,
        contentStatus: 'draft-pending-approval' as const,
        note,
      };
    });

    app.get('/forms/:key', { preHandler: requireSession }, async (request) => {
      const user = currentUser(request);
      const { key } = formKeySchema.parse(request.params);
      const form = getFormDefinition(key);
      if (!form) throw new NotFoundError('That annual form was not found.');

      const [detail, summary, record, quiz] = await Promise.all([
        services.forms.getDetail(form, user.employeeId, user.year),
        services.forms.summary(user.employeeId, user.year),
        services.tracker.find(user.employeeId, user.year),
        loadQuiz(services, user.employeeId, user.year),
      ]);
      const completion = deriveFormCompletion(summary, record);
      const quizPassed = quiz.state?.passed ?? false;
      const unlocked =
        quizPassed && (key !== ACKNOWLEDGMENT_FORM_KEY || completion.healthComplete);

      return {
        form: toPublicFormDefinition(form),
        status: detail.status,
        provisioned: detail.provisioned,
        unlocked,
        quizPassed,
        readOnly: detail.readOnly,
        answers: detail.answers,
        record: detail.record ? toPublicFormRecord(detail.record) : null,
        reviewFlags: detail.reviewFlags,
        rejectionReason: detail.rejectionReason,
        healthComplete: completion.healthComplete,
        acknowledgmentComplete: completion.acknowledgmentComplete,
        note: detail.provisioned
          ? null
          : 'This form response list has not been provisioned yet. Please contact the Keystone office.',
      };
    });

    app.patch(
      '/forms/:key/draft',
      {
        preHandler: requireSession,
        config: { rateLimit: { max: 60, timeWindow: '1 minute' } },
      },
      async (request) => {
        const user = currentUser(request);
        const { key } = formKeySchema.parse(request.params);
        const form = getFormDefinition(key);
        if (!form) throw new NotFoundError('That annual form was not found.');

        const body = saveFormSchema.parse(request.body ?? {});
        await ensureFormsUnlocked(services, user.employeeId, user.year);
        await ensureAcknowledgmentUnlocked(services, user.employeeId, user.year, key);

        const record = await services.forms.saveDraft(
          form,
          user.employeeId,
          user.year,
          user.fullName,
          body.answers as FormAnswers,
          {
            ip: request.ip,
            userAgent: request.headers['user-agent'],
            correlationId: request.id,
          },
        );

        return {
          saved: true,
          savedAt: new Date().toISOString(),
          status: 'draft',
          recordId: record.recordId,
        };
      },
    );

    app.post(
      '/forms/:key/submit',
      {
        preHandler: requireSession,
        config: { rateLimit: { max: 20, timeWindow: '1 minute' } },
      },
      async (request) => {
        const user = currentUser(request);
        const { key } = formKeySchema.parse(request.params);
        const form = getFormDefinition(key);
        if (!form) throw new NotFoundError('That annual form was not found.');

        const body = submitFormSchema.parse(request.body ?? {});
        await ensureFormsUnlocked(services, user.employeeId, user.year);
        await ensureAcknowledgmentUnlocked(services, user.employeeId, user.year, key);

        const tracker = await services.tracker.find(user.employeeId, user.year);
        const record = await services.forms.submit(
          form,
          user.employeeId,
          user.year,
          user.fullName,
          body.answers as FormAnswers,
          { dueDate: tracker?.dueDate ?? null },
          {
            ip: request.ip,
            userAgent: request.headers['user-agent'],
            correlationId: request.id,
          },
        );

        const [summary, latestTracker] = await Promise.all([
          services.forms.summary(user.employeeId, user.year),
          services.tracker.find(user.employeeId, user.year),
        ]);
        const completion = deriveFormCompletion(summary, latestTracker ?? tracker);

        return {
          record: toPublicFormRecord(record),
          status: summary.statuses[key]?.status ?? 'submitted',
          healthComplete: completion.healthComplete,
          acknowledgmentComplete: completion.acknowledgmentComplete,
          allComplete: completion.healthComplete && completion.acknowledgmentComplete,
        };
      },
    );

    app.get('/certificate', { preHandler: requireSession }, async (request) => {
      const user = currentUser(request);
      const [record, videos, quiz, formsSummary] = await Promise.all([
        services.tracker.find(user.employeeId, user.year),
        services.videos.listVideos(),
        loadQuiz(services, user.employeeId, user.year),
        services.forms.summary(user.employeeId, user.year),
      ]);
      const progress = await loadProgress(services, user.employeeId, user.year, videos.length);
      const videosComplete =
        (record?.videoCompleted ?? false) ||
        (progress.totalCount > 0 && progress.completedCount >= progress.totalCount);
      const quizPassed = (quiz.state?.passed ?? false) || (record?.finalPassed ?? false);
      const formCompletion = deriveFormCompletion(formsSummary, record);
      const gates = buildCertificateGates({ videosComplete, quizPassed, formCompletion });
      const eligible = gates.every((gate) => gate.met);
      const employee = await services.roster.findById(user.employeeId);
      const certificateId = employee
        ? certificateIdFor(employee.employeeId, user.year, employee.fullName)
        : null;

      return {
        eligible,
        issued: Boolean(record?.certificateIssued) || eligible,
        certificateLink: eligible ? '/api/v1/certificate/pdf' : null,
        certificateId,
        signatory: env.CERTIFICATE_SIGNATORY_NAME,
        generationAvailable: true,
        generationNote: eligible
          ? 'Download or print your certificate. The server checks every gate before generating it.'
          : 'Finish every gate to unlock the certificate download.',
        gates,
      };
    });

    app.get('/certificate/pdf', { preHandler: requireSession }, async (request, reply) => {
      const user = currentUser(request);
      const employee = await services.roster.findById(user.employeeId);
      if (!employee) {
        throw new NotFoundError('Your employee record was not found. Please contact the office.');
      }

      const [record, videos, quiz, formsSummary] = await Promise.all([
        services.tracker.find(employee.employeeId, user.year),
        services.videos.listVideos(),
        loadQuiz(services, employee.employeeId, user.year),
        services.forms.summary(employee.employeeId, user.year),
      ]);
      const progress = await loadProgress(services, employee.employeeId, user.year, videos.length);
      const videosComplete =
        (record?.videoCompleted ?? false) ||
        (progress.totalCount > 0 && progress.completedCount >= progress.totalCount);
      const quizPassed = (quiz.state?.passed ?? false) || (record?.finalPassed ?? false);
      const formCompletion = deriveFormCompletion(formsSummary, record);
      const gates = buildCertificateGates({ videosComplete, quizPassed, formCompletion });
      if (!gates.every((gate) => gate.met)) {
        throw new AppError(
          409,
          'CERTIFICATE_NOT_ELIGIBLE',
          'Complete every required step before downloading your certificate.',
          { gates },
        );
      }

      const { bytes, details } = await buildCertificatePdf({
        employeeName: employee.fullName,
        employeeId: employee.employeeId,
        trainingYear: user.year,
        score: quiz.state?.bestScore ?? record?.latestCount ?? null,
        completedAt: new Date().toISOString(),
      });

      void services.audit.record({
        eventType: 'Certificate Downloaded',
        actorType: 'Employee',
        actorId: employee.employeeId,
        targetEmployeeId: employee.employeeId,
        trainingYear: user.year,
        ip: request.ip,
        userAgent: request.headers['user-agent'],
        correlationId: request.id,
        details: { certificateId: details.certificateId, templateVersion: details.templateVersion },
      });

      return reply
        .header('content-type', 'application/pdf')
        .header('content-disposition', `attachment; filename="${details.certificateId}.pdf"`)
        .send(Buffer.from(bytes));
    });

    app.get('/history', { preHandler: requireSession }, async (request) => {
      const user = currentUser(request);
      const records = await services.tracker.listRecords();
      return {
        years: records
          .filter((record) => record.employeeId === user.employeeId)
          .sort((a, b) => b.trainingYear - a.trainingYear),
      };
    });

    app.get('/help', { preHandler: requireSession }, async () => {
      return {
        officePhone: null,
        officeEmail: null,
        message: 'Contact the Keystone office if you need help signing in or completing your training.',
        faq: [
          {
            question: 'I lost my access code.',
            answer: 'Call the Keystone office. A staff member can read your current code to you.',
          },
          {
            question: 'Can I pause a video?',
            answer: 'Yes. Your position is saved automatically and you can resume where you left off.',
          },
          {
            question: 'What happens if I do not pass the Knowledge Check?',
            answer:
              'Review the training videos and try again after the cooldown. You have a limited number of attempts, and the office can help if you need more.',
          },
        ],
      };
    });
  };
}
