import assert from 'node:assert/strict';
import Fastify from 'fastify';
import cookie from '@fastify/cookie';
import { ZodError } from 'zod';
import { env } from '../config/env.js';
import {
  QUIZ_QUESTIONS,
  QUIZ_SETTINGS,
  evaluateAttemptState,
  gradeAnswers,
} from '../config/quiz.js';
import {
  ACKNOWLEDGMENT_FORM_KEY,
  FORM_DEFINITIONS,
  HEALTH_FORM_KEYS,
  getFormDefinition,
  validateForm,
  type FormAnswers,
  type FormDefinition,
} from '../config/forms.js';
import {
  isCompleteStatus,
  type FormResponseRecord,
  type FormStatusView,
  type FormsSummary,
} from '../repositories/forms.js';
import { AppError, NotFoundError, NotProvisionedError } from '../lib/errors.js';
import { createSessionToken } from '../auth/session.js';
import type { RosterEmployee } from '../repositories/roster.js';
import type { TrackerRecord } from '../repositories/tracker.js';
import type { TrainingVideo } from '../repositories/videos.js';
import type { VideoProgressRecord } from '../repositories/video-progress.js';
import type { AuditRecordInput } from '../repositories/audit.js';
import type { QuizAttemptRecord } from '../repositories/quiz-attempts.js';
import type { Services } from '../services.js';
import { trainingRoutes } from '../routes/training.js';
import { buildApp } from '../app.js';

const YEAR = env.TRAINING_YEAR;

const employee: RosterEmployee = {
  employeeId: 'E001',
  fullName: 'Test Employee',
  firstName: 'Test',
  lastName: 'Employee',
  status: 'Active',
  email: null,
  phone: null,
  folderName: null,
  folderId: null,
  accessCode: null,
};

const videos: TrainingVideo[] = Array.from({ length: 6 }, (_, index) => ({
  key: `module-${index + 1}`,
  title: `Module ${index + 1}`,
  topic: `Topic ${index + 1}`,
  sequence: index + 1,
  required: true,
  fileName: `Module-${index + 1}.mp4`,
  sizeBytes: 1_000,
  mimeType: 'video/mp4',
  itemId: `video-${index + 1}`,
  webUrl: null,
}));

function baseTracker(overrides: Partial<TrackerRecord> = {}): TrackerRecord {
  return {
    itemId: 'tracker-1',
    employeeId: 'E001',
    employeeName: 'Test Employee',
    employeeEmail: null,
    trainingYear: YEAR,
    employmentStatus: 'Active',
    trainingStatus: 'Assigned',
    videoCompleted: false,
    videoCompletionDate: null,
    attemptCount: 0,
    latestCount: null,
    finalPassed: false,
    lastAttemptDate: null,
    retrainingRequired: false,
    retrainingCompleted: false,
    formsSigned: false,
    acknowledgementSigned: false,
    certificateIssued: false,
    certificateLink: null,
    completionDate: null,
    currentAttemptCycle: null,
    assignedDate: '2026-01-01T00:00:00.000Z',
    dueDate: '2026-12-31T23:59:59.000Z',
    lastReminderDate: null,
    lastReminderLevel: null,
    tbScreeningCompleted: false,
    hepBFormCompleted: false,
    healthStatementCompleted: false,
    baselineTbRiskAssessmentComplete: false,
    ...overrides,
  };
}

function progressRecord(
  videoKey: string,
  percent: number,
  completed: boolean,
): VideoProgressRecord {
  return {
    itemId: `progress-${videoKey}`,
    employeeId: 'E001',
    trainingYear: YEAR,
    videoKey,
    videoVersion: `Module-${videoKey.split('-')[1]}.mp4`,
    positionSeconds: percent,
    watchedSeconds: percent,
    progressPercent: percent,
    completed,
    completedAt: completed ? '2026-02-01T00:00:00.000Z' : null,
    lastWatchedAt: '2026-02-01T00:00:00.000Z',
    playCount: 1,
    deviceClass: 'desktop',
  };
}

async function main(): Promise<void> {
  let tracker: TrackerRecord | null = null;
  let progressWritable = true;
  let progressAvailable = true;
  let progressMap: Record<string, VideoProgressRecord> = {};
  let quizAvailable = true;
  let quizAttempts: QuizAttemptRecord[] = [];
  let nextQuizItem = 1;
  let formsAvailable = false;
  const formResponses = new Map<string, FormResponseRecord>();
  let nextFormItem = 1;
  const auditEvents: AuditRecordInput[] = [];
  const upsertCalls: Array<Record<string, unknown>> = [];

  const formStatusOf = (record: FormResponseRecord): FormStatusView['status'] =>
    record.status.toLowerCase() as FormStatusView['status'];

  const makeFormRecord = (
    formKey: string,
    status: FormResponseRecord['status'],
    answers: FormAnswers,
  ): FormResponseRecord => {
    const definition = getFormDefinition(formKey);
    if (!definition) throw new Error(`Unknown form ${formKey}`);
    const index = nextFormItem++;
    return {
      itemId: `form-item-${index}`,
      recordId: `form-record-${index}`,
      formKey,
      employeeId: 'E001',
      employeeName: employee.fullName,
      trainingYear: YEAR,
      formVersion: definition.version,
      status,
      submittedAt: status === 'Draft' ? null : new Date().toISOString(),
      signatureName: typeof answers.signatureName === 'string' ? answers.signatureName : null,
      signatureDate: typeof answers.signatureDate === 'string' ? answers.signatureDate : null,
      pdfLink: null,
      contentHash: null,
      reviewFlags: [],
      answers: status === 'Draft' ? {} : { ...answers },
      draftAnswers: status === 'Draft' ? { ...answers } : {},
      validatedBy: null,
      validatedAt: null,
      validationNotes: null,
      rejectionReason: null,
      supersedesRecordId: null,
      modifiedAt: new Date().toISOString(),
    };
  };

  const buildFormsSummary = (): FormsSummary => {
    const statuses: Record<string, FormStatusView> = {};

    for (const definition of FORM_DEFINITIONS) {
      const record = formResponses.get(definition.key) ?? null;
      statuses[definition.key] = {
        key: definition.key,
        name: definition.name,
        shortName: definition.shortName,
        description: definition.description,
        sensitive: definition.sensitive,
        version: definition.version,
        contentStatus: definition.contentStatus,
        provisioned: formsAvailable,
        status: formsAvailable
          ? record
            ? formStatusOf(record)
            : 'not_started'
          : 'not_provisioned',
        submittedAt: record?.submittedAt ?? null,
        validatedAt: record?.validatedAt ?? null,
        reviewFlags: record?.reviewFlags ?? [],
        recordId: record?.recordId ?? null,
      };
    }

    const healthComplete = HEALTH_FORM_KEYS.every((key) =>
      isCompleteStatus(statuses[key]?.status),
    );
    const acknowledgmentComplete = isCompleteStatus(
      statuses[ACKNOWLEDGMENT_FORM_KEY]?.status,
    );

    return {
      statuses,
      healthComplete,
      acknowledgmentComplete,
      allComplete: healthComplete && acknowledgmentComplete,
      provisionedCount: Object.values(statuses).filter((status) => status.provisioned).length,
      totalCount: FORM_DEFINITIONS.length,
    };
  };

  const day = (offset = 0): string => {
    const date = new Date();
    date.setUTCDate(date.getUTCDate() + offset);
    return date.toISOString().slice(0, 10);
  };

  const validFormAnswers = (definition: FormDefinition): FormAnswers => {
    const answers: FormAnswers = {};
    for (const field of definition.fields) {
      if (field.key === 'signatureName') {
        answers[field.key] = employee.fullName;
      } else if (field.key === 'signatureDate') {
        answers[field.key] = day();
      } else if (field.mustEqual) {
        answers[field.key] = field.mustEqual;
      } else if (field.type === 'yesno') {
        answers[field.key] = 'No';
      } else if (field.type === 'date') {
        answers[field.key] = day();
      } else if (field.type === 'choice') {
        if (definition.key === 'hep-b' && field.key === 'Q01_Status') {
          answers[field.key] = 'I am unsure and need to speak with Keystone Home Care';
        } else if (definition.key === 'tb-risk' && field.key === 'Q11_TestMethod') {
          answers[field.key] = 'No prior test known';
        } else if (definition.key === 'tb-screening' && field.key === 'Q12_TestStatus') {
          answers[field.key] = 'No TB test currently required';
        } else {
          answers[field.key] = field.options?.[0]?.value ?? '';
        }
      } else if (field.type === 'multichoice') {
        answers[field.key] = (field.options ?? []).map((option) => option.value);
      } else {
        answers[field.key] = field.required ? 'Test answer' : '';
      }
    }
    return answers;
  };

  const seedQuizAttempt = (overrides: Partial<QuizAttemptRecord> = {}): QuizAttemptRecord => {
    const index = nextQuizItem++;
    return {
      itemId: `quiz-item-${index}`,
      attemptId: `attempt-${index}`,
      employeeId: 'E001',
      trainingYear: YEAR,
      quizVersion: QUIZ_SETTINGS.version,
      attemptNumber: index,
      status: 'Submitted',
      startedAt: '2026-06-01T08:00:00.000Z',
      submittedAt: '2026-06-01T08:20:00.000Z',
      expiresAt: '2026-06-01T10:00:00.000Z',
      score: 70,
      totalPoints: 100,
      correctCount: 7,
      passingScore: QUIZ_SETTINGS.passMarkPercent,
      passed: false,
      durationSeconds: 1_200,
      draftAnswers: {},
      ipHash: '',
      userAgentHash: '',
      voidReason: null,
      ...overrides,
    };
  };

  const services = {
    roster: {
      findById: async (employeeId: string) =>
        employeeId.trim().toUpperCase() === employee.employeeId ? employee : null,
    },
    tracker: {
      find: async () => tracker,
      listRecords: async () => (tracker ? [tracker] : []),
    },
    videos: {
      listVideos: async () => videos,
      getVideoByKey: async (key: string) => {
        const video = videos.find((candidate) => candidate.key === key);
        if (!video) throw new NotFoundError(`Training video "${key}" was not found.`);
        return video;
      },
      getPlaybackGrant: async (key: string) => {
        const video = videos.find((candidate) => candidate.key === key);
        if (!video) throw new NotFoundError(`Training video "${key}" was not found.`);
        return {
          key: video.key,
          title: video.title,
          fileName: video.fileName,
          url: `https://example.invalid/${video.fileName}`,
          expiresAt: '2026-12-04T18:00:00.000Z',
          mimeType: video.mimeType,
        };
      },
    },
    videoProgress: {
      getMap: async () => {
        if (!progressAvailable) {
          throw new NotFoundError('SharePoint list "AT Video Progress" was not found.');
        }
        return { ...progressMap };
      },
      upsert: async (
        employeeId: string,
        year: number,
        videoKey: string,
        update: {
          positionSeconds: number;
          durationSeconds?: number;
          progressPercent?: number;
          completed?: boolean;
        },
      ) => {
        if (!progressWritable) {
          throw new NotFoundError('SharePoint list "AT Video Progress" was not found.');
        }
        upsertCalls.push({ employeeId, year, videoKey, update });
        const previous = progressMap[videoKey];
        const raw =
          update.durationSeconds && update.durationSeconds > 0
            ? (update.positionSeconds / update.durationSeconds) * 100
            : (update.progressPercent ?? 0);
        const percent = Math.round(raw);
        const completed = Boolean(previous?.completed) || update.completed === true || percent >= 90;
        const record = progressRecord(videoKey, completed ? Math.max(percent, 90) : percent, completed);
        progressMap[videoKey] = record;
        return { progress: record, newlyCompleted: completed && !previous?.completed };
      },
    },
    audit: {
      record: async (input: AuditRecordInput) => {
        auditEvents.push(input);
        return true;
      },
    },
    quizAttempts: {
      summary: async (employeeId: string, year: number) => {
        if (!quizAvailable) {
          throw new NotFoundError('SharePoint list "AT Quiz Attempts" was not found.');
        }
        const attempts = quizAttempts.filter(
          (attempt) =>
            attempt.employeeId === employeeId.trim().toUpperCase() &&
            attempt.trainingYear === year,
        );
        return { attempts, state: evaluateAttemptState(attempts) };
      },
      find: async (employeeId: string, year: number, attemptId: string) => {
        if (!quizAvailable) {
          throw new NotFoundError('SharePoint list "AT Quiz Attempts" was not found.');
        }
        return (
          quizAttempts.find(
            (attempt) =>
              attempt.employeeId === employeeId.trim().toUpperCase() &&
              attempt.trainingYear === year &&
              attempt.attemptId === attemptId,
          ) ?? null
        );
      },
      create: async (
        employeeId: string,
        year: number,
        attemptNumber: number,
        _options: { ip?: string; userAgent?: string },
      ) => {
        if (!quizAvailable) {
          throw new NotFoundError('SharePoint list "AT Quiz Attempts" was not found.');
        }
        const now = new Date();
        const attempt = seedQuizAttempt({
          attemptNumber,
          status: 'In Progress',
          employeeId: employeeId.trim().toUpperCase(),
          trainingYear: year,
          startedAt: now.toISOString(),
          submittedAt: null,
          expiresAt: new Date(
            now.getTime() + QUIZ_SETTINGS.attemptTtlHours * 3_600_000,
          ).toISOString(),
          score: null,
          totalPoints: null,
          correctCount: null,
          passed: false,
          durationSeconds: null,
          draftAnswers: {},
        });
        quizAttempts.push(attempt);
        return attempt;
      },
      saveDraft: async (attempt: QuizAttemptRecord, answers: Record<string, string>) => {
        attempt.draftAnswers = { ...answers };
      },
      markExpired: async (attempt: QuizAttemptRecord) => {
        attempt.status = 'Expired';
      },
      submit: async (
        attempt: QuizAttemptRecord,
        grade: ReturnType<typeof gradeAnswers>,
        options: { answers: Record<string, string> },
      ) => {
        if (attempt.status === 'Submitted') return attempt;
        attempt.status = 'Submitted';
        attempt.submittedAt = new Date().toISOString();
        attempt.score = grade.score;
        attempt.totalPoints = grade.totalPoints;
        attempt.correctCount = grade.correctCount;
        attempt.passingScore = QUIZ_SETTINGS.passMarkPercent;
        attempt.passed = grade.passed;
        attempt.draftAnswers = { ...options.answers };
        return attempt;
      },
      listAnswers: async () => [],
    },
    forms: {
      summary: async () => buildFormsSummary(),
      getDetail: async (definition: FormDefinition) => {
        const record = formResponses.get(definition.key) ?? null;
        return {
          form: definition,
          provisioned: formsAvailable,
          status: formsAvailable
            ? record
              ? formStatusOf(record)
              : 'not_started'
            : 'not_provisioned',
          record,
          answers: record
            ? record.status === 'Draft'
              ? record.draftAnswers
              : record.answers
            : {},
          readOnly: Boolean(
            record && ['Submitted', 'Validated', 'Superseded'].includes(record.status),
          ),
          submittedAt: record?.submittedAt ?? null,
          validatedAt: record?.validatedAt ?? null,
          reviewFlags: record?.reviewFlags ?? [],
          rejectionReason: record?.rejectionReason ?? null,
        };
      },
      saveDraft: async (
        definition: FormDefinition,
        _employeeId: string,
        _year: number,
        _employeeName: string,
        answers: FormAnswers,
      ) => {
        if (!formsAvailable) {
          throw new NotProvisionedError('The form response list has not been provisioned yet.');
        }
        const existing = formResponses.get(definition.key);
        if (existing && (existing.status === 'Submitted' || existing.status === 'Validated')) {
          throw new AppError(409, 'FORM_ALREADY_SUBMITTED', 'This form was already submitted.');
        }
        const record =
          existing && existing.status === 'Draft'
            ? {
                ...existing,
                draftAnswers: { ...answers },
                modifiedAt: new Date().toISOString(),
              }
            : makeFormRecord(definition.key, 'Draft', answers);
        formResponses.set(definition.key, record);
        return record;
      },
      submit: async (
        definition: FormDefinition,
        _employeeId: string,
        _year: number,
        _employeeName: string,
        answers: FormAnswers,
        context: { dueDate?: string | null },
      ) => {
        if (!formsAvailable) {
          throw new NotProvisionedError('The form response list has not been provisioned yet.');
        }
        const existing = formResponses.get(definition.key);
        if (existing && (existing.status === 'Submitted' || existing.status === 'Validated')) {
          return existing;
        }
        const validation = validateForm(definition, answers, {
          fullName: employee.fullName,
          employeeId: employee.employeeId,
          dueDate: context.dueDate,
          submittedAt: new Date(),
          isResubmission: existing?.status === 'Rejected',
        });
        if (!validation.ok) {
          throw new AppError(422, 'FORM_INVALID', 'Please correct the highlighted fields.', {
            fields: validation.errors,
            flags: validation.flags,
          });
        }
        const record = makeFormRecord(definition.key, 'Submitted', validation.answers);
        record.reviewFlags = validation.flags;
        formResponses.set(definition.key, record);
        return record;
      },
    },
  } as unknown as Services;

  const app = Fastify({ logger: false });
  await app.register(cookie);
  app.setErrorHandler((error: Error, _request, reply) => {
    if (error instanceof AppError) {
      reply.status(error.statusCode).send({
        error: { code: error.code, message: error.message, details: error.details },
      });
      return;
    }
    if (error instanceof ZodError || error.name === 'ZodError') {
      reply.status(400).send({
        error: { code: 'VALIDATION_FAILED', message: 'Please correct the highlighted fields.' },
      });
      return;
    }
    reply.status(500).send({ error: { code: 'INTERNAL_ERROR', message: error.message } });
  });
  await app.register(trainingRoutes(services), { prefix: '/api/v1' });

  const token = await createSessionToken({
    employeeId: employee.employeeId,
    fullName: employee.fullName,
    role: 'employee',
    year: YEAR,
  });
  const cookies = { [env.SESSION_COOKIE_NAME]: token };

  const get = async (url: string, withCookie = true) => {
    return app.inject({ method: 'GET', url, cookies: withCookie ? cookies : {} });
  };
  const post = async (url: string, payload: Record<string, unknown>) => {
    return app.inject({ method: 'POST', url, payload, cookies });
  };

  const reset = (options: {
    tracker?: TrackerRecord | null;
    progressAvailable?: boolean;
    progressWritable?: boolean;
    progressMap?: Record<string, VideoProgressRecord>;
    quizAvailable?: boolean;
    quiz?: QuizAttemptRecord[];
    formsAvailable?: boolean;
  }) => {
    tracker = options.tracker ?? null;
    progressAvailable = options.progressAvailable ?? true;
    progressWritable = options.progressWritable ?? true;
    progressMap = options.progressMap ?? {};
    quizAvailable = options.quizAvailable ?? true;
    quizAttempts = options.quiz ?? [];
    formsAvailable = options.formsAvailable ?? false;
    formResponses.clear();
    auditEvents.length = 0;
    upsertCalls.length = 0;
  };

  // Auth guard.
  const unauthorized = await get('/api/v1/videos', false);
  assert.equal(unauthorized.statusCode, 401, 'missing session is rejected');

  // Fresh employee, no tracker row, empty progress.
  reset({});
  const current = await get('/api/v1/training/current');
  assert.equal(current.statusCode, 200);
  const currentBody = current.json() as {
    assigned: boolean;
    nextAction: string;
    steps: Array<{ key: string; state: string; detail: string }>;
  };
  assert.equal(currentBody.assigned, false);
  assert.equal(currentBody.nextAction, 'videos');
  assert.equal(currentBody.steps.find((step) => step.key === 'videos')?.state, 'available');
  assert.equal(currentBody.steps.find((step) => step.key === 'quiz')?.state, 'locked');

  const library = await get('/api/v1/videos');
  assert.equal(library.statusCode, 200);
  const libraryBody = library.json() as {
    progressAvailable: boolean;
    completedCount: number;
    totalCount: number;
    videos: TrainingVideo[];
  };
  assert.equal(libraryBody.progressAvailable, true);
  assert.equal(libraryBody.completedCount, 0);
  assert.equal(libraryBody.totalCount, 6);
  assert.equal(libraryBody.videos.length, 6);

  // The Knowledge Check stays locked until every video is complete.
  const lockedQuiz = await get('/api/v1/quiz');
  assert.equal(lockedQuiz.statusCode, 200);
  const lockedQuizBody = lockedQuiz.json() as {
    available: boolean;
    canStart: boolean;
    reason: string;
    reasonCode: string;
    questionCount: number;
    scoredCount: number;
    contentStatus: string;
  };
  assert.equal(lockedQuizBody.available, true);
  assert.equal(lockedQuizBody.canStart, false);
  assert.equal(lockedQuizBody.reasonCode, 'videos');
  assert.match(lockedQuizBody.reason, /videos/i);
  assert.equal(lockedQuizBody.questionCount, 11);
  assert.equal(lockedQuizBody.scoredCount, 10);
  assert.equal(lockedQuizBody.contentStatus, 'approved');
  assert.equal(
    JSON.stringify(lockedQuizBody).includes('"correct"'),
    false,
    'the answer key is never exposed by GET /quiz',
  );

  const lockedStart = await post('/api/v1/quiz/attempts', {});
  assert.equal(lockedStart.statusCode, 409);
  assert.equal(
    (lockedStart.json() as { error: { code: string } }).error.code,
    'QUIZ_LOCKED',
  );

  // Save partial progress.
  const partial = await post('/api/v1/videos/module-1/progress', {
    positionSeconds: 5,
    durationSeconds: 100,
  });
  assert.equal(partial.statusCode, 200);
  const partialBody = partial.json() as {
    progress: VideoProgressRecord;
    newlyCompleted: boolean;
  };
  assert.equal(partialBody.progress.employeeId, 'E001');
  assert.equal(partialBody.progress.videoKey, 'module-1');
  assert.equal(partialBody.progress.progressPercent, 5);
  assert.equal(partialBody.newlyCompleted, false);
  assert.equal(upsertCalls.length, 1);
  assert.equal(upsertCalls[0]?.year, YEAR);

  const afterPartial = await get('/api/v1/videos');
  const afterPartialBody = afterPartial.json() as {
    progress: Record<string, VideoProgressRecord>;
  };
  assert.equal(afterPartialBody.progress['module-1']?.progressPercent, 5);

  // Validation and unknown video.
  const invalid = await post('/api/v1/videos/module-1/progress', { positionSeconds: -1 });
  assert.equal(invalid.statusCode, 400);
  assert.equal((invalid.json() as { error: { code: string } }).error.code, 'VALIDATION_FAILED');

  const unknown = await post('/api/v1/videos/module-9/progress', {
    positionSeconds: 1,
    durationSeconds: 10,
  });
  assert.equal(unknown.statusCode, 404);
  assert.equal((unknown.json() as { error: { code: string } }).error.code, 'NOT_FOUND');

  // Token route issues a grant and audits it.
  const tokenResponse = await get('/api/v1/videos/module-1/token');
  assert.equal(tokenResponse.statusCode, 200);
  assert.equal((tokenResponse.json() as { fileName: string }).fileName, 'Module-1.mp4');
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(auditEvents.at(-1)?.eventType, 'Video Token Issued');

  // All videos complete is derived from progress rows, not the tracker.
  reset({
    tracker: baseTracker({ videoCompleted: false }),
    progressMap: Object.fromEntries(
      videos.map((video) => [video.key, progressRecord(video.key, 100, true)]),
    ),
  });
  const videosDone = await get('/api/v1/training/current');
  const videosDoneBody = videosDone.json() as {
    steps: Array<{ key: string; state: string }>;
    nextAction: string;
  };
  assert.equal(videosDoneBody.steps.find((step) => step.key === 'videos')?.state, 'complete');
  assert.equal(videosDoneBody.steps.find((step) => step.key === 'quiz')?.state, 'available');
  assert.equal(videosDoneBody.nextAction, 'quiz');

  const certificateBlocked = await get('/api/v1/certificate');
  const certificateBlockedBody = certificateBlocked.json() as {
    eligible: boolean;
    gates: Array<{ key: string; met: boolean }>;
  };
  assert.equal(certificateBlockedBody.eligible, false);
  assert.equal(
    certificateBlockedBody.gates.find((gate) => gate.key === 'videos')?.met,
    true,
    'certificate derives video completion from progress',
  );

  // ---- Knowledge Check lifecycle ----
  reset({
    progressMap: Object.fromEntries(
      videos.map((video) => [video.key, progressRecord(video.key, 100, true)]),
    ),
  });

  const quizReady = await get('/api/v1/quiz');
  const quizReadyBody = quizReady.json() as {
    available: boolean;
    canStart: boolean;
    attemptsUsed: number;
    attemptsRemaining: number;
  };
  assert.equal(quizReadyBody.available, true);
  assert.equal(quizReadyBody.canStart, true);
  assert.equal(quizReadyBody.attemptsUsed, 0);
  assert.equal(quizReadyBody.attemptsRemaining, 3);

  const started = await post('/api/v1/quiz/attempts', {});
  assert.equal(started.statusCode, 200);
  const startedBody = started.json() as {
    attempt: { id: string; status: string; attemptNumber: number };
    questions: Array<{
      id: string;
      scored: boolean;
      choices: Array<{ key: string; text: string }>;
    }>;
    answers: Record<string, string>;
  };
  assert.equal(startedBody.attempt.status, 'In Progress');
  assert.equal(startedBody.attempt.attemptNumber, 1);
  assert.equal(startedBody.questions.length, 11);
  assert.equal(
    startedBody.questions.every(
      (question) => question.choices.length >= (question.scored ? 2 : 1),
    ),
    true,
  );
  assert.equal(
    JSON.stringify(startedBody).includes('"correct"'),
    false,
    'the answer key is never sent when an attempt starts',
  );
  assert.equal(JSON.stringify(startedBody).includes('"explanation"'), false);
  const attemptId = startedBody.attempt.id;

  const resumed = await post('/api/v1/quiz/attempts', {});
  assert.equal(resumed.statusCode, 200);
  assert.equal(
    (resumed.json() as { attempt: { id: string } }).attempt.id,
    attemptId,
    'starting again resumes the open attempt instead of creating a new one',
  );

  const correctAnswers = Object.fromEntries(
    QUIZ_QUESTIONS.map((question) => [question.id, question.correct]),
  );

  const autosave = await app.inject({
    method: 'PATCH',
    url: `/api/v1/quiz/attempts/${attemptId}`,
    payload: { answers: correctAnswers },
    cookies,
  });
  assert.equal(autosave.statusCode, 200);
  assert.equal((autosave.json() as { saved: boolean }).saved, true);

  const afterAutosave = await get('/api/v1/quiz');
  assert.equal(
    (afterAutosave.json() as { activeAttemptId: string }).activeAttemptId,
    attemptId,
  );

  const incomplete = await post(`/api/v1/quiz/attempts/${attemptId}/submit`, {
    answers: { Q3: correctAnswers.Q3 },
  });
  assert.equal(incomplete.statusCode, 422);
  const incompleteBody = incomplete.json() as {
    error: { code: string; details: { missing: string[] } };
  };
  assert.equal(incompleteBody.error.code, 'QUIZ_INCOMPLETE');
  assert.ok(incompleteBody.error.details.missing.length > 0);

  const submitted = await post(`/api/v1/quiz/attempts/${attemptId}/submit`, {
    answers: correctAnswers,
  });
  assert.equal(submitted.statusCode, 200);
  const result = submitted.json() as {
    attemptId: string;
    score: number;
    passed: boolean;
    correctCount: number;
    attemptsUsed: number;
    attemptsRemaining: number;
    cooldownUntil: string | null;
  };
  assert.equal(result.attemptId, attemptId);
  assert.equal(result.score, 100);
  assert.equal(result.passed, true);
  assert.equal(result.correctCount, 10);
  assert.equal(result.attemptsUsed, 1);
  assert.equal(result.attemptsRemaining, 2);
  assert.equal(result.cooldownUntil, null);

  const resubmitted = await post(`/api/v1/quiz/attempts/${attemptId}/submit`, {
    answers: correctAnswers,
  });
  assert.equal(resubmitted.statusCode, 200, 'submitting twice is idempotent');
  assert.equal((resubmitted.json() as { attemptId: string }).attemptId, attemptId);

  const detail = await get(`/api/v1/quiz/attempts/${attemptId}`);
  assert.equal(detail.statusCode, 200);
  const detailBody = detail.json() as {
    result: { passed: boolean; score: number } | null;
  };
  assert.equal(detailBody.result?.passed, true);
  assert.equal(detailBody.result?.score, 100);
  assert.equal(JSON.stringify(detailBody).includes('"explanation"'), false);

  const passedQuiz = await get('/api/v1/quiz');
  const passedQuizBody = passedQuiz.json() as {
    passed: boolean;
    canStart: boolean;
    reason: string;
    reasonCode: string;
    bestScore: number | null;
  };
  assert.equal(passedQuizBody.passed, true);
  assert.equal(passedQuizBody.canStart, false);
  assert.equal(passedQuizBody.reasonCode, 'passed');
  assert.match(passedQuizBody.reason, /already passed/i);
  assert.equal(passedQuizBody.bestScore, 100);

  const startAfterPass = await post('/api/v1/quiz/attempts', {});
  assert.equal(startAfterPass.statusCode, 409);
  assert.equal(
    (startAfterPass.json() as { error: { code: string } }).error.code,
    'QUIZ_ALREADY_PASSED',
  );

  const certificateAfterQuiz = await get('/api/v1/certificate');
  assert.equal(
    (certificateAfterQuiz.json() as { gates: Array<{ key: string; met: boolean }> }).gates.find(
      (gate) => gate.key === 'quiz',
    )?.met,
    true,
    'certificate derives quiz passage from attempts',
  );

  // A recent failure imposes a 24 hour cooldown.
  const recentFailure = new Date(Date.now() - 3_600_000).toISOString();
  reset({
    progressMap: Object.fromEntries(
      videos.map((video) => [video.key, progressRecord(video.key, 100, true)]),
    ),
    quiz: [seedQuizAttempt({ submittedAt: recentFailure, score: 70 })],
  });
  const coolingQuiz = await get('/api/v1/quiz');
  const coolingQuizBody = coolingQuiz.json() as {
    canStart: boolean;
    reason: string;
    reasonCode: string;
    cooldownUntil: string | null;
  };
  assert.equal(coolingQuizBody.canStart, false);
  assert.equal(coolingQuizBody.reasonCode, 'cooldown');
  assert.match(coolingQuizBody.reason, /retake/i);
  assert.ok(coolingQuizBody.cooldownUntil);
  const coolingStart = await post('/api/v1/quiz/attempts', {});
  assert.equal(coolingStart.statusCode, 429);
  assert.equal(
    (coolingStart.json() as { error: { code: string } }).error.code,
    'QUIZ_COOLDOWN',
  );

  // Three failed attempts, all older than the cooldown, exhaust the allowance.
  const oldFailure = new Date(Date.now() - 25 * 3_600_000).toISOString();
  reset({
    progressMap: Object.fromEntries(
      videos.map((video) => [video.key, progressRecord(video.key, 100, true)]),
    ),
    quiz: [1, 2, 3].map((number) =>
      seedQuizAttempt({
        attemptId: `max-attempt-${number}`,
        attemptNumber: number,
        submittedAt: oldFailure,
        score: 70,
      }),
    ),
  });
  const maxedQuiz = await get('/api/v1/quiz');
  const maxedQuizBody = maxedQuiz.json() as {
    canStart: boolean;
    reason: string;
    reasonCode: string;
  };
  assert.equal(maxedQuizBody.canStart, false);
  assert.equal(maxedQuizBody.reasonCode, 'max-attempts');
  assert.match(maxedQuizBody.reason, /all attempts/i);
  const maxedStart = await post('/api/v1/quiz/attempts', {});
  assert.equal(maxedStart.statusCode, 409);
  assert.equal(
    (maxedStart.json() as { error: { code: string } }).error.code,
    'QUIZ_MAX_ATTEMPTS',
  );

  // Missing quiz storage is reported without crashing the rest of training.
  reset({
    progressMap: Object.fromEntries(
      videos.map((video) => [video.key, progressRecord(video.key, 100, true)]),
    ),
    quizAvailable: false,
  });
  const missingQuiz = await get('/api/v1/quiz');
  assert.equal(missingQuiz.statusCode, 200);
  const missingQuizBody = missingQuiz.json() as {
    available: boolean;
    canStart: boolean;
    reason: string;
    reasonCode: string;
  };
  assert.equal(missingQuizBody.available, false);
  assert.equal(missingQuizBody.canStart, false);
  assert.equal(missingQuizBody.reasonCode, 'not-provisioned');
  assert.match(missingQuizBody.reason, /not been provisioned/i);
  const missingStart = await post('/api/v1/quiz/attempts', {});
  assert.equal(missingStart.statusCode, 409);
  assert.equal(
    (missingStart.json() as { error: { code: string } }).error.code,
    'NOT_PROVISIONED',
  );
  const trainingWithoutQuiz = await get('/api/v1/training/current');
  assert.equal(trainingWithoutQuiz.statusCode, 200, 'training view survives a missing quiz list');

  // Fully complete record.
  reset({
    tracker: baseTracker({
      videoCompleted: true,
      finalPassed: true,
      formsSigned: true,
      acknowledgementSigned: true,
      certificateIssued: true,
      tbScreeningCompleted: true,
      hepBFormCompleted: true,
      healthStatementCompleted: true,
      baselineTbRiskAssessmentComplete: true,
      latestCount: 90,
    }),
    progressMap: Object.fromEntries(
      videos.map((video) => [video.key, progressRecord(video.key, 100, true)]),
    ),
  });
  const complete = await get('/api/v1/training/current');
  const completeBody = complete.json() as {
    steps: Array<{ key: string; state: string }>;
    nextAction: string;
  };
  assert.equal(completeBody.steps.every((step) => step.state === 'complete'), true);
  assert.equal(completeBody.nextAction, 'complete');

  const certificate = await get('/api/v1/certificate');
  const certificateBody = certificate.json() as { eligible: boolean; issued: boolean };
  assert.equal(certificateBody.eligible, true);
  assert.equal(certificateBody.issued, true);

  // ---- Annual forms engine ----
  const passedAttempt = seedQuizAttempt({
    passed: true,
    score: 100,
    submittedAt: new Date().toISOString(),
  });
  reset({
    progressMap: Object.fromEntries(
      videos.map((video) => [video.key, progressRecord(video.key, 100, true)]),
    ),
    quiz: [passedAttempt],
    formsAvailable: true,
  });

  const formsList = await get('/api/v1/forms');
  assert.equal(formsList.statusCode, 200);
  const formsListBody = formsList.json() as {
    forms: Array<{ key: string; status: string; provisioned: boolean; fields: unknown[] }>;
    unlocked: boolean;
    quizPassed: boolean;
    allComplete: boolean;
    provisionedCount: number;
    totalCount: number;
  };
  assert.equal(formsListBody.forms.length, 5);
  assert.equal(formsListBody.unlocked, true);
  assert.equal(formsListBody.quizPassed, true);
  assert.equal(formsListBody.allComplete, false);
  assert.equal(formsListBody.provisionedCount, 5);
  assert.equal(formsListBody.totalCount, 5);
  assert.equal(
    formsListBody.forms.every((form) => form.status === 'not_started'),
    true,
  );
  assert.equal(formsListBody.forms.every((form) => form.provisioned), true);
  assert.ok(formsListBody.forms.every((form) => form.fields.length > 0));

  const tbForm = getFormDefinition('tb-screening')!;
  const tbDetail = await get('/api/v1/forms/tb-screening');
  assert.equal(tbDetail.statusCode, 200);
  const tbDetailBody = tbDetail.json() as {
    status: string;
    provisioned: boolean;
    unlocked: boolean;
    readOnly: boolean;
    answers: Record<string, unknown>;
  };
  assert.equal(tbDetailBody.status, 'not_started');
  assert.equal(tbDetailBody.provisioned, true);
  assert.equal(tbDetailBody.unlocked, true);
  assert.equal(tbDetailBody.readOnly, false);
  assert.deepEqual(tbDetailBody.answers, {});

  const draft = await app.inject({
    method: 'PATCH',
    url: '/api/v1/forms/tb-screening/draft',
    payload: { answers: { Q01_Cough3Weeks: 'No' } },
    cookies,
  });
  assert.equal(draft.statusCode, 200);
  assert.equal((draft.json() as { saved: boolean }).saved, true);

  const drafted = await get('/api/v1/forms/tb-screening');
  const draftedBody = drafted.json() as { status: string; answers: Record<string, unknown> };
  assert.equal(draftedBody.status, 'draft');
  assert.equal(draftedBody.answers.Q01_Cough3Weeks, 'No');

  const invalidForm = await post('/api/v1/forms/tb-screening/submit', {
    answers: { Q01_Cough3Weeks: 'No' },
  });
  assert.equal(invalidForm.statusCode, 422);
  const invalidFormBody = invalidForm.json() as {
    error: { code: string; details: { fields: Record<string, string> } };
  };
  assert.equal(invalidFormBody.error.code, 'FORM_INVALID');
  assert.ok(Object.keys(invalidFormBody.error.details.fields).length > 0);

  const submittedTb = await post('/api/v1/forms/tb-screening/submit', {
    answers: validFormAnswers(tbForm),
  });
  assert.equal(submittedTb.statusCode, 200);
  const submittedTbBody = submittedTb.json() as {
    record: { recordId: string; status: string };
    status: string;
    healthComplete: boolean;
    allComplete: boolean;
  };
  assert.equal(submittedTbBody.record.status, 'Submitted');
  assert.equal(submittedTbBody.status, 'submitted');
  assert.equal(submittedTbBody.healthComplete, false);
  assert.equal(submittedTbBody.allComplete, false);

  const afterTb = await get('/api/v1/forms');
  const afterTbBody = afterTb.json() as {
    forms: Array<{ key: string; status: string }>;
    healthComplete: boolean;
  };
  assert.equal(
    afterTbBody.forms.find((form) => form.key === 'tb-screening')?.status,
    'submitted',
  );
  assert.equal(afterTbBody.healthComplete, false);

  const earlyAck = await post('/api/v1/forms/acknowledgment/submit', {
    answers: validFormAnswers(getFormDefinition('acknowledgment')!),
  });
  assert.equal(earlyAck.statusCode, 409);
  assert.equal(
    (earlyAck.json() as { error: { code: string } }).error.code,
    'ACKNOWLEDGMENT_LOCKED',
  );

  for (const key of ['tb-risk', 'health-statement', 'hep-b']) {
    const definition = getFormDefinition(key)!;
    const response = await post(`/api/v1/forms/${key}/submit`, {
      answers: validFormAnswers(definition),
    });
    assert.equal(response.statusCode, 200, `${key} submits`);
  }

  const afterHealth = await get('/api/v1/forms');
  const afterHealthBody = afterHealth.json() as {
    healthComplete: boolean;
    acknowledgmentComplete: boolean;
    allComplete: boolean;
  };
  assert.equal(afterHealthBody.healthComplete, true);
  assert.equal(afterHealthBody.acknowledgmentComplete, false);
  assert.equal(afterHealthBody.allComplete, false);

  const submittedAck = await post('/api/v1/forms/acknowledgment/submit', {
    answers: validFormAnswers(getFormDefinition('acknowledgment')!),
  });
  assert.equal(submittedAck.statusCode, 200);
  const submittedAckBody = submittedAck.json() as {
    status: string;
    healthComplete: boolean;
    acknowledgmentComplete: boolean;
    allComplete: boolean;
  };
  assert.equal(submittedAckBody.status, 'submitted');
  assert.equal(submittedAckBody.healthComplete, true);
  assert.equal(submittedAckBody.acknowledgmentComplete, true);
  assert.equal(submittedAckBody.allComplete, true);

  const formsTraining = await get('/api/v1/training/current');
  const formsTrainingBody = formsTraining.json() as {
    steps: Array<{ key: string; state: string }>;
    formsComplete: boolean;
    acknowledgmentComplete: boolean;
  };
  assert.equal(formsTrainingBody.formsComplete, true);
  assert.equal(formsTrainingBody.acknowledgmentComplete, true);
  assert.equal(
    formsTrainingBody.steps.find((step) => step.key === 'forms')?.state,
    'complete',
  );
  assert.equal(
    formsTrainingBody.steps.find((step) => step.key === 'acknowledgment')?.state,
    'complete',
  );
  assert.equal(
    formsTrainingBody.steps.find((step) => step.key === 'certificate')?.state,
    'available',
  );

  const formsCertificate = await get('/api/v1/certificate');
  const formsCertificateBody = formsCertificate.json() as {
    eligible: boolean;
    issued: boolean;
    gates: Array<{ key: string; met: boolean }>;
  };
  assert.equal(formsCertificateBody.eligible, true);
  assert.equal(
    formsCertificateBody.issued,
    true,
    'an eligible employee can download the self-approved certificate',
  );
  for (const key of ['tb-screening', 'tb-risk', 'health-statement', 'hep-b', 'acknowledgment']) {
    assert.equal(
      formsCertificateBody.gates.find((gate) => gate.key === key)?.met,
      true,
      `${key} gate is met`,
    );
  }

  // Submitted forms are immutable and repeated submits are idempotent.
  const resubmittedTb = await post('/api/v1/forms/tb-screening/submit', {
    answers: validFormAnswers(tbForm),
  });
  assert.equal(resubmittedTb.statusCode, 200);
  assert.equal(
    (resubmittedTb.json() as { record: { recordId: string } }).record.recordId,
    submittedTbBody.record.recordId,
  );
  const submittedDraft = await app.inject({
    method: 'PATCH',
    url: '/api/v1/forms/tb-screening/draft',
    payload: { answers: validFormAnswers(tbForm) },
    cookies,
  });
  assert.equal(submittedDraft.statusCode, 409);
  assert.equal(
    (submittedDraft.json() as { error: { code: string } }).error.code,
    'FORM_ALREADY_SUBMITTED',
  );

  const missingForm = await get('/api/v1/forms/does-not-exist');
  assert.equal(missingForm.statusCode, 404);

  // Forms stay locked until the Knowledge Check is passed.
  reset({
    progressMap: Object.fromEntries(
      videos.map((video) => [video.key, progressRecord(video.key, 100, true)]),
    ),
    quiz: [],
    formsAvailable: true,
  });
  const lockedForms = await get('/api/v1/forms');
  assert.equal((lockedForms.json() as { unlocked: boolean }).unlocked, false);
  const lockedDraft = await app.inject({
    method: 'PATCH',
    url: '/api/v1/forms/tb-screening/draft',
    payload: { answers: { Q01_Cough3Weeks: 'No' } },
    cookies,
  });
  assert.equal(lockedDraft.statusCode, 409);
  assert.equal(
    (lockedDraft.json() as { error: { code: string } }).error.code,
    'FORMS_LOCKED',
  );

  // Missing form lists degrade to not_provisioned and never crash training.
  reset({
    progressMap: Object.fromEntries(
      videos.map((video) => [video.key, progressRecord(video.key, 100, true)]),
    ),
    quiz: [seedQuizAttempt({ passed: true, score: 100 })],
    formsAvailable: false,
  });
  const unprovisionedForms = await get('/api/v1/forms');
  assert.equal(unprovisionedForms.statusCode, 200);
  const unprovisionedBody = unprovisionedForms.json() as {
    forms: Array<{ status: string; provisioned: boolean }>;
    provisionedCount: number;
    note: string;
  };
  assert.equal(
    unprovisionedBody.forms.every((form) => form.status === 'not_provisioned'),
    true,
  );
  assert.equal(unprovisionedBody.forms.every((form) => !form.provisioned), true);
  assert.equal(unprovisionedBody.provisionedCount, 0);
  assert.match(unprovisionedBody.note, /not been created/i);
  const unprovisionedSubmit = await post('/api/v1/forms/tb-screening/submit', {
    answers: validFormAnswers(getFormDefinition('tb-screening')!),
  });
  assert.equal(unprovisionedSubmit.statusCode, 409);
  assert.equal(
    (unprovisionedSubmit.json() as { error: { code: string } }).error.code,
    'NOT_PROVISIONED',
  );

  // Graceful fallback when the two new lists are absent.
  reset({ progressAvailable: false, progressWritable: false });
  const fallbackLibrary = await get('/api/v1/videos');
  assert.equal(fallbackLibrary.statusCode, 200);
  const fallbackBody = fallbackLibrary.json() as {
    progressAvailable: boolean;
    progressNote: string;
    completedCount: number;
  };
  assert.equal(fallbackBody.progressAvailable, false);
  assert.equal(fallbackBody.completedCount, 0);
  assert.match(fallbackBody.progressNote, /not provisioned/i);

  const fallbackCurrent = await get('/api/v1/training/current');
  assert.equal(fallbackCurrent.statusCode, 200, 'training view survives a missing progress list');

  const blockedSave = await post('/api/v1/videos/module-1/progress', {
    positionSeconds: 3,
    durationSeconds: 10,
  });
  assert.equal(blockedSave.statusCode, 409, 'progress save reports a missing list without crashing');
  assert.equal(
    (blockedSave.json() as { error: { code: string } }).error.code,
    'NOT_PROVISIONED',
  );

  // Read-only placeholders still answer.
  for (const url of ['/api/v1/quiz', '/api/v1/forms', '/api/v1/help', '/api/v1/history']) {
    const response = await get(url);
    assert.equal(response.statusCode, 200, `${url} should answer`);
  }

  // The real app must map zod errors and unknown routes after route plugins load.
  const realApp = await buildApp({
    logger: false,
    services: {
      ...services,
      auth: {
        login: async () => {
          throw new Error('login should not run for an invalid body');
        },
      },
      graph: {},
      site: {},
    } as unknown as Services,
  });

  const badLogin = await realApp.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    payload: {},
  });
  assert.equal(badLogin.statusCode, 400, 'buildApp maps Zod errors to 400');
  assert.equal((badLogin.json() as { error: { code: string } }).error.code, 'VALIDATION_FAILED');

  const missingRoute = await realApp.inject({ method: 'GET', url: '/api/v1/does-not-exist' });
  assert.equal(missingRoute.statusCode, 404);
  assert.equal((missingRoute.json() as { error: { code: string } }).error.code, 'NOT_FOUND');
  await realApp.close();

  await app.close();
  console.log(
    'PASS API integration: auth, progress save, quiz lifecycle, derivation, certificate, missing-list fallback, and error mapping',
  );
}

main().catch((error) => {
  console.error('API verification failed.');
  console.error(error);
  process.exit(1);
});
