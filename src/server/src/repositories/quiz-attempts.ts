import { createHash, randomUUID } from 'node:crypto';
import { env } from '../config/env.js';
import {
  QUIZ_QUESTIONS,
  QUIZ_SETTINGS,
  evaluateAttemptState,
  type QuizAttemptState,
  type QuizGrade,
} from '../config/quiz.js';
import type { GraphClient } from '../graph/client.js';
import type { ListItem, SiteService } from '../graph/site.js';
import { asBoolean, asDateString, asNumber, asString } from './roster.js';
import type { AuditService } from './audit.js';

export type QuizAttemptStatus = 'In Progress' | 'Submitted' | 'Expired' | 'Voided';

export interface QuizAttemptRecord {
  itemId: string;
  attemptId: string;
  employeeId: string;
  trainingYear: number;
  quizVersion: string;
  attemptNumber: number;
  status: QuizAttemptStatus;
  startedAt: string;
  submittedAt: string | null;
  expiresAt: string;
  score: number | null;
  totalPoints: number | null;
  correctCount: number | null;
  passingScore: number;
  passed: boolean;
  durationSeconds: number | null;
  draftAnswers: Record<string, string>;
  ipHash: string;
  userAgentHash: string;
  voidReason: string | null;
}

export interface QuizAnswerRecord {
  itemId: string;
  attemptId: string;
  employeeId: string;
  trainingYear: number;
  questionId: string;
  topic: string;
  selectedOption: string | null;
  isCorrect: boolean;
  pointsAwarded: number;
}

interface AttemptFields {
  Title?: unknown;
  EmployeeID?: unknown;
  TrainingYear?: unknown;
  QuizVersion?: unknown;
  AttemptNumber?: unknown;
  Status?: unknown;
  StartedAt?: unknown;
  SubmittedAt?: unknown;
  ExpiresAt?: unknown;
  Score?: unknown;
  TotalPoints?: unknown;
  CorrectCount?: unknown;
  PassingScore?: unknown;
  Passed?: unknown;
  DurationSeconds?: unknown;
  DraftAnswersJSON?: unknown;
  IPHash?: unknown;
  UserAgentHash?: unknown;
  VoidReason?: unknown;
}

interface AnswerFields {
  Title?: unknown;
  AttemptID?: unknown;
  EmployeeID?: unknown;
  TrainingYear?: unknown;
  QuestionID?: unknown;
  Topic?: unknown;
  SelectedOption?: unknown;
  IsCorrect?: unknown;
  PointsAwarded?: unknown;
}

const QUESTION_TOPIC = new Map(QUIZ_QUESTIONS.map((question) => [question.id, question.topic]));

function parseAnswers(value: unknown): Record<string, string> {
  const text = asString(value);
  if (!text) return {};
  try {
    const parsed = JSON.parse(text) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const answers: Record<string, string> = {};
    for (const [key, entry] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof entry === 'string') answers[key] = entry;
    }
    return answers;
  } catch {
    return {};
  }
}

function mapAttempt(item: ListItem<AttemptFields>): QuizAttemptRecord {
  const fields = item.fields ?? {};
  return {
    itemId: item.id,
    attemptId: asString(fields.Title) || item.id,
    employeeId: asString(fields.EmployeeID).toUpperCase(),
    trainingYear: asNumber(fields.TrainingYear) ?? env.TRAINING_YEAR,
    quizVersion: asString(fields.QuizVersion) || QUIZ_SETTINGS.version,
    attemptNumber: asNumber(fields.AttemptNumber) ?? 1,
    status: (asString(fields.Status) as QuizAttemptStatus) || 'In Progress',
    startedAt: asDateString(fields.StartedAt) ?? new Date().toISOString(),
    submittedAt: asDateString(fields.SubmittedAt),
    expiresAt: asDateString(fields.ExpiresAt) ?? new Date().toISOString(),
    score: asNumber(fields.Score),
    totalPoints: asNumber(fields.TotalPoints),
    correctCount: asNumber(fields.CorrectCount),
    passingScore: asNumber(fields.PassingScore) ?? QUIZ_SETTINGS.passMarkPercent,
    passed: asBoolean(fields.Passed),
    durationSeconds: asNumber(fields.DurationSeconds),
    draftAnswers: parseAnswers(fields.DraftAnswersJSON),
    ipHash: asString(fields.IPHash),
    userAgentHash: asString(fields.UserAgentHash),
    voidReason: asString(fields.VoidReason) || null,
  };
}

function mapAnswer(item: ListItem<AnswerFields>): QuizAnswerRecord {
  const fields = item.fields ?? {};
  return {
    itemId: item.id,
    attemptId: asString(fields.AttemptID),
    employeeId: asString(fields.EmployeeID).toUpperCase(),
    trainingYear: asNumber(fields.TrainingYear) ?? env.TRAINING_YEAR,
    questionId: asString(fields.QuestionID),
    topic: asString(fields.Topic),
    selectedOption: asString(fields.SelectedOption) || null,
    isCorrect: asString(fields.IsCorrect).toLowerCase() === 'yes' || asBoolean(fields.IsCorrect),
    pointsAwarded: asNumber(fields.PointsAwarded) ?? 0,
  };
}

function hashValue(value: string | null | undefined): string {
  if (!value) return '';
  return createHash('sha256').update(`${value}:${env.SESSION_SECRET}`).digest('hex').slice(0, 32);
}

export interface QuizSummary {
  attempts: QuizAttemptRecord[];
  state: QuizAttemptState;
}

export class QuizAttemptService {
  /** Serializes start/submit per employee within this process. */
  private readonly locks = new Map<string, Promise<unknown>>();

  constructor(
    private readonly graph: GraphClient,
    private readonly site: SiteService,
    private readonly audit: AuditService,
  ) {}

  async listForEmployee(
    employeeId: string,
    year: number = env.TRAINING_YEAR,
  ): Promise<QuizAttemptRecord[]> {
    const normalized = employeeId.trim().toUpperCase();
    const list = await this.site.getListByName(env.QUIZ_ATTEMPTS_LIST_NAME);
    const attempts: QuizAttemptRecord[] = [];

    for await (const item of this.graph.paginate<ListItem<AttemptFields>>(
      `/sites/${env.SITE_ID}/lists/${list.id}/items`,
      { $expand: 'fields', $top: 999 },
    )) {
      const fields = item.fields ?? {};
      if (
        asString(fields.EmployeeID).toUpperCase() === normalized &&
        (asNumber(fields.TrainingYear) ?? env.TRAINING_YEAR) === year
      ) {
        attempts.push(mapAttempt(item));
      }
    }

    return attempts.sort((a, b) => a.attemptNumber - b.attemptNumber);
  }

  async find(
    employeeId: string,
    year: number,
    attemptId: string,
  ): Promise<QuizAttemptRecord | null> {
    const attempts = await this.listForEmployee(employeeId, year);
    return attempts.find((attempt) => attempt.attemptId === attemptId) ?? null;
  }

  async summary(employeeId: string, year: number = env.TRAINING_YEAR): Promise<QuizSummary> {
    const attempts = await this.listForEmployee(employeeId, year);
    return { attempts, state: evaluateAttemptState(attempts) };
  }

  async create(
    employeeId: string,
    year: number,
    attemptNumber: number,
    options: { ip?: string; userAgent?: string } = {},
  ): Promise<QuizAttemptRecord> {
    const normalized = employeeId.trim().toUpperCase();
    return this.withLock(`${normalized}:${year}`, async () => {
      const list = await this.site.getListByName(env.QUIZ_ATTEMPTS_LIST_NAME);
      const now = new Date();
      const expiresAt = new Date(now.getTime() + QUIZ_SETTINGS.attemptTtlHours * 3_600_000);
      const attemptId = randomUUID();

      const fields: AttemptFields = {
        Title: attemptId,
        EmployeeID: normalized,
        TrainingYear: year,
        QuizVersion: QUIZ_SETTINGS.version,
        AttemptNumber: attemptNumber,
        Status: 'In Progress',
        StartedAt: now.toISOString(),
        ExpiresAt: expiresAt.toISOString(),
        PassingScore: QUIZ_SETTINGS.passMarkPercent,
        DraftAnswersJSON: '{}',
        IPHash: hashValue(options.ip),
        UserAgentHash: hashValue(options.userAgent),
      };

      const created = await this.site.createListItem<AttemptFields>(list.id, fields);
      return mapAttempt({ id: created.id, fields });
    });
  }

  async saveDraft(attempt: QuizAttemptRecord, answers: Record<string, string>): Promise<void> {
    const list = await this.site.getListByName(env.QUIZ_ATTEMPTS_LIST_NAME);
    await this.site.updateListItemFields(list.id, attempt.itemId, {
      DraftAnswersJSON: JSON.stringify(answers),
    });
    attempt.draftAnswers = answers;
  }

  async markExpired(attempt: QuizAttemptRecord): Promise<void> {
    const list = await this.site.getListByName(env.QUIZ_ATTEMPTS_LIST_NAME);
    await this.site.updateListItemFields(list.id, attempt.itemId, { Status: 'Expired' });
    attempt.status = 'Expired';
  }

  /**
   * Persists a graded attempt and its typed answer rows. Idempotent: a second
   * call for an already-submitted attempt returns the stored record untouched.
   */
  async submit(
    attempt: QuizAttemptRecord,
    grade: QuizGrade,
    options: {
      answers: Record<string, string>;
      ip?: string;
      userAgent?: string;
      correlationId?: string;
    },
  ): Promise<QuizAttemptRecord> {
    const normalized = attempt.employeeId;
    return this.withLock(`${normalized}:${attempt.trainingYear}`, async () => {
      if (attempt.status === 'Submitted') return attempt;

      const list = await this.site.getListByName(env.QUIZ_ATTEMPTS_LIST_NAME);
      const now = new Date();
      const submittedAt = now.toISOString();
      const durationSeconds = Math.max(
        0,
        Math.round((now.getTime() - new Date(attempt.startedAt).getTime()) / 1000),
      );

      const fields: AttemptFields = {
        Status: 'Submitted',
        SubmittedAt: submittedAt,
        Score: grade.score,
        TotalPoints: grade.totalPoints,
        CorrectCount: grade.correctCount,
        PassingScore: QUIZ_SETTINGS.passMarkPercent,
        Passed: grade.passed,
        DurationSeconds: durationSeconds,
        DraftAnswersJSON: JSON.stringify(options.answers),
      };

      await this.site.updateListItemFields(list.id, attempt.itemId, fields as Record<string, unknown>);

      await this.writeAnswerRows(attempt, grade, options.answers);

      attempt.status = 'Submitted';
      attempt.submittedAt = submittedAt;
      attempt.score = grade.score;
      attempt.totalPoints = grade.totalPoints;
      attempt.correctCount = grade.correctCount;
      attempt.passingScore = QUIZ_SETTINGS.passMarkPercent;
      attempt.passed = grade.passed;
      attempt.durationSeconds = durationSeconds;
      attempt.draftAnswers = options.answers;

      await this.audit.record({
        eventType: 'Quiz Submitted',
        actorType: 'Employee',
        actorId: normalized,
        targetEmployeeId: normalized,
        trainingYear: attempt.trainingYear,
        ip: options.ip,
        userAgent: options.userAgent,
        correlationId: options.correlationId,
        details: {
          attemptId: attempt.attemptId,
          attemptNumber: attempt.attemptNumber,
          score: grade.score,
          correctCount: grade.correctCount,
        },
      });
      await this.audit.record({
        eventType: grade.passed ? 'Quiz Passed' : 'Quiz Failed',
        actorType: 'Employee',
        actorId: normalized,
        targetEmployeeId: normalized,
        trainingYear: attempt.trainingYear,
        ip: options.ip,
        userAgent: options.userAgent,
        correlationId: options.correlationId,
        details: {
          attemptId: attempt.attemptId,
          score: grade.score,
        },
      });

      return attempt;
    });
  }

  async listAnswers(attemptId: string): Promise<QuizAnswerRecord[]> {
    const list = await this.site.getListByName(env.QUIZ_ANSWERS_LIST_NAME);
    const answers: QuizAnswerRecord[] = [];
    for await (const item of this.graph.paginate<ListItem<AnswerFields>>(
      `/sites/${env.SITE_ID}/lists/${list.id}/items`,
      { $expand: 'fields', $top: 999 },
    )) {
      const fields = item.fields ?? {};
      if (asString(fields.AttemptID) === attemptId) answers.push(mapAnswer(item));
    }
    return answers;
  }

  private async writeAnswerRows(
    attempt: QuizAttemptRecord,
    grade: QuizGrade,
    answers: Record<string, string>,
  ): Promise<void> {
    const list = await this.site.getListByName(env.QUIZ_ANSWERS_LIST_NAME);
    const existing = new Map<string, string>();
    for await (const item of this.graph.paginate<ListItem<AnswerFields>>(
      `/sites/${env.SITE_ID}/lists/${list.id}/items`,
      { $expand: 'fields', $top: 999 },
    )) {
      const fields = item.fields ?? {};
      if (asString(fields.AttemptID) === attempt.attemptId) {
        existing.set(asString(fields.QuestionID), item.id);
      }
    }

    for (const result of grade.perQuestion) {
      const fields: AnswerFields = {
        Title: `${attempt.attemptId}-${result.questionId}`,
        AttemptID: attempt.attemptId,
        EmployeeID: attempt.employeeId,
        TrainingYear: attempt.trainingYear,
        QuestionID: result.questionId,
        Topic: QUESTION_TOPIC.get(result.questionId) ?? '',
        SelectedOption: answers[result.questionId] ?? '',
        IsCorrect: result.correct ? 'Yes' : 'No',
        PointsAwarded: result.points,
      };
      const itemId = existing.get(result.questionId);
      if (itemId) {
        await this.site.updateListItemFields(list.id, itemId, fields as Record<string, unknown>);
      } else {
        await this.site.createListItem<AnswerFields>(list.id, fields);
      }
    }
  }

  private async withLock<T>(key: string, work: () => Promise<T>): Promise<T> {
    const previous = this.locks.get(key) ?? Promise.resolve();
    const next = previous.catch(() => undefined).then(work);
    this.locks.set(key, next);
    try {
      return await next;
    } finally {
      if (this.locks.get(key) === next) this.locks.delete(key);
    }
  }
}
