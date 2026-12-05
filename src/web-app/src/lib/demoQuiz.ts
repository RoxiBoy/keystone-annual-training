import type {
  QuizAnswers,
  QuizAttemptDetail,
  QuizAttemptSummary,
  QuizChoiceKey,
  QuizQuestionView,
  QuizResult,
  QuizStartResponse,
  QuizState,
} from './types';

/**
 * Preview-only sample quiz.
 *
 * These questions and answers are deliberately generic and are NOT the real
 * annual Knowledge Check. The production question bank and answer key live only
 * in the server bundle (`src/server/src/config/quiz.ts`) and must never be
 * imported here.
 */
export const DEMO_QUIZ_QUESTIONS: QuizQuestionView[] = [
  {
    id: 'D1',
    sequence: 1,
    topic: 'Preview storage',
    text: 'This is a preview. Where is your sample progress saved?',
    scored: true,
    choices: [
      { key: 'A', text: 'Only in this browser.' },
      { key: 'B', text: 'In your official SharePoint record.' },
      { key: 'C', text: 'In an email to the office.' },
      { key: 'D', text: 'Nowhere; it disappears immediately.' },
    ],
  },
  {
    id: 'D2',
    sequence: 2,
    topic: 'Getting help',
    text: 'What should you do if a preview page will not load?',
    scored: true,
    choices: [
      { key: 'A', text: 'Refresh the page, then contact the office if it still fails.' },
      { key: 'B', text: 'Skip annual training permanently.' },
      { key: 'C', text: 'Share your password with a coworker.' },
      { key: 'D', text: 'Ignore it and hope it fixes itself.' },
    ],
  },
  {
    id: 'D3',
    sequence: 3,
    topic: 'How grading works',
    text: 'Which statement about the real Knowledge Check is correct?',
    scored: true,
    choices: [
      { key: 'A', text: 'The answer key is downloaded by the browser.' },
      {
        key: 'B',
        text: 'Answers are graded on the server, and the answer key is never sent to the browser.',
      },
      { key: 'C', text: 'Every answer is accepted.' },
      { key: 'D', text: 'It can be taken an unlimited number of times.' },
    ],
  },
  {
    id: 'D4',
    sequence: 4,
    topic: 'Preview acknowledgment',
    text: 'I understand this is a preview and not my official training record.',
    scored: false,
    choices: [
      { key: 'A', text: 'I understand.' },
      { key: 'B', text: 'I do not understand.' },
    ],
  },
];

const DEMO_ANSWER_KEY: Record<string, QuizChoiceKey> = {
  D1: 'A',
  D2: 'A',
  D3: 'B',
  D4: 'A',
};

const DEMO_REQUIRED: Record<string, QuizChoiceKey> = { D4: 'A' };
const DEMO_PASS_MARK = 67;
const DEMO_MAX_ATTEMPTS = 3;
const DEMO_POINTS_PER_QUESTION = 10;
const DEMO_EVENT = 'keystone:progress';

interface DemoQuizStore {
  attemptId: string | null;
  attemptNumber: number;
  startedAt: string | null;
  expiresAt: string | null;
  answers: QuizAnswers;
  submitted: boolean;
  attemptsUsed: number;
  bestScore: number | null;
  passed: boolean;
  lastResult: QuizResult | null;
}

const STORAGE_KEY = 'keystone.demo.quiz';

function emptyStore(): DemoQuizStore {
  return {
    attemptId: null,
    attemptNumber: 0,
    startedAt: null,
    expiresAt: null,
    answers: {},
    submitted: false,
    attemptsUsed: 0,
    bestScore: null,
    passed: false,
    lastResult: null,
  };
}

function readStore(): DemoQuizStore {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return emptyStore();
    const parsed = JSON.parse(raw) as Partial<DemoQuizStore> | null;
    if (!parsed || typeof parsed !== 'object') return emptyStore();
    const answers: QuizAnswers = {};
    if (parsed.answers && typeof parsed.answers === 'object') {
      for (const [key, value] of Object.entries(parsed.answers)) {
        if (typeof value === 'string') answers[key] = value;
      }
    }
    return {
      attemptId: typeof parsed.attemptId === 'string' ? parsed.attemptId : null,
      attemptNumber:
        typeof parsed.attemptNumber === 'number' && Number.isFinite(parsed.attemptNumber)
          ? parsed.attemptNumber
          : 0,
      startedAt: typeof parsed.startedAt === 'string' ? parsed.startedAt : null,
      expiresAt: typeof parsed.expiresAt === 'string' ? parsed.expiresAt : null,
      answers,
      submitted: parsed.submitted === true,
      attemptsUsed:
        typeof parsed.attemptsUsed === 'number' && Number.isFinite(parsed.attemptsUsed)
          ? Math.max(0, Math.floor(parsed.attemptsUsed))
          : 0,
      bestScore:
        typeof parsed.bestScore === 'number' && Number.isFinite(parsed.bestScore)
          ? parsed.bestScore
          : null,
      passed: parsed.passed === true,
      lastResult: parsed.lastResult ?? null,
    };
  } catch {
    return emptyStore();
  }
}

function writeStore(store: DemoQuizStore): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  window.dispatchEvent(new CustomEvent(DEMO_EVENT));
}

function hasActiveAttempt(store: DemoQuizStore): boolean {
  if (!store.attemptId || store.submitted) return false;
  if (!store.expiresAt) return true;
  return new Date(store.expiresAt).getTime() > Date.now();
}

function attemptSummary(store: DemoQuizStore): QuizAttemptSummary {
  return {
    id: store.attemptId ?? '',
    attemptNumber: store.attemptNumber,
    status: store.submitted ? 'Submitted' : 'In Progress',
    quizVersion: 'preview-sample',
    startedAt: store.startedAt ?? new Date().toISOString(),
    expiresAt: store.expiresAt ?? new Date().toISOString(),
    submittedAt: store.submitted ? store.lastResult?.submittedAt ?? null : null,
    score: store.lastResult?.score ?? null,
    passed: store.passed,
  };
}

function gradeDemo(answers: QuizAnswers): QuizResult {
  const missing: string[] = [];
  let correctCount = 0;
  let totalScored = 0;
  let earnedPoints = 0;
  const topics = new Map<string, { topic: string; correct: number; total: number }>();

  for (const question of DEMO_QUIZ_QUESTIONS) {
    const selected = answers[question.id] ?? '';
    if (!selected) missing.push(question.id);
    if (DEMO_REQUIRED[question.id] && selected !== DEMO_REQUIRED[question.id]) {
      missing.push(question.id);
    }
    if (!question.scored) continue;

    totalScored += 1;
    const isCorrect = selected === DEMO_ANSWER_KEY[question.id];
    if (isCorrect) {
      correctCount += 1;
      earnedPoints += DEMO_POINTS_PER_QUESTION;
    }
    const topic = topics.get(question.topic) ?? { topic: question.topic, correct: 0, total: 0 };
    topic.total += 1;
    if (isCorrect) topic.correct += 1;
    topics.set(question.topic, topic);
  }

  const totalPoints = totalScored * DEMO_POINTS_PER_QUESTION;
  const score = totalPoints > 0 ? Math.round((earnedPoints / totalPoints) * 100) : 0;
  const store = readStore();
  const attemptsUsed = store.attemptsUsed + 1;

  return {
    attemptId: store.attemptId ?? '',
    score,
    passed: missing.length === 0 && score >= DEMO_PASS_MARK,
    correctCount,
    totalScored,
    earnedPoints,
    totalPoints,
    passMarkPercent: DEMO_PASS_MARK,
    attemptsUsed,
    attemptsRemaining: Math.max(0, DEMO_MAX_ATTEMPTS - attemptsUsed),
    cooldownUntil: null,
    submittedAt: new Date().toISOString(),
    topics: Array.from(topics.values()),
  };
}

export function demoQuizState(): QuizState {
  const store = readStore();
  const active = hasActiveAttempt(store);
  let canStart = true;
  let reason: string | null = null;
  let reasonCode: string | null = 'ready';
  if (store.passed) {
    canStart = false;
    reason = 'passed';
    reasonCode = 'passed';
  } else if (active) {
    canStart = false;
    reason = 'in-progress';
    reasonCode = 'in-progress';
  } else if (store.attemptsUsed >= DEMO_MAX_ATTEMPTS) {
    canStart = false;
    reason = 'max-attempts';
    reasonCode = 'max-attempts';
  }

  return {
    available: true,
    canStart,
    reason,
    reasonCode,
    passMarkPercent: DEMO_PASS_MARK,
    maxAttempts: DEMO_MAX_ATTEMPTS,
    attemptsUsed: store.attemptsUsed,
    attemptsRemaining: Math.max(0, DEMO_MAX_ATTEMPTS - store.attemptsUsed),
    cooldownUntil: null,
    activeAttemptId: active ? store.attemptId : null,
    lastResult: store.lastResult
      ? {
          score: store.lastResult.score,
          passed: store.lastResult.passed,
          submittedAt: store.lastResult.submittedAt ?? new Date().toISOString(),
        }
      : null,
    bestScore: store.bestScore,
    passed: store.passed,
    questionCount: DEMO_QUIZ_QUESTIONS.length,
    scoredCount: DEMO_QUIZ_QUESTIONS.filter((question) => question.scored).length,
    version: 'preview-sample',
    contentStatus: 'draft-pending-approval',
    videoCompletedCount: 0,
    videoTotalCount: 0,
  };
}

export function startDemoQuiz(): QuizStartResponse {
  const store = readStore();
  if (store.passed) {
    throw new Error('The sample Knowledge Check is already passed. Reset the preview to try again.');
  }
  if (store.attemptsUsed >= DEMO_MAX_ATTEMPTS) {
    throw new Error('The sample Knowledge Check has used all attempts. Reset the preview to try again.');
  }

  if (hasActiveAttempt(store)) {
    return {
      attempt: attemptSummary(store),
      questions: DEMO_QUIZ_QUESTIONS,
      answers: store.answers,
    };
  }

  const now = new Date();
  const next: DemoQuizStore = {
    ...store,
    attemptId: `demo-attempt-${now.getTime()}`,
    attemptNumber: store.attemptsUsed + 1,
    startedAt: now.toISOString(),
    expiresAt: new Date(now.getTime() + 2 * 3_600_000).toISOString(),
    answers: {},
    submitted: false,
  };
  writeStore(next);
  return { attempt: attemptSummary(next), questions: DEMO_QUIZ_QUESTIONS, answers: {} };
}

export function loadDemoAttempt(id: string): QuizAttemptDetail {
  const store = readStore();
  if (!store.attemptId || store.attemptId !== id) {
    throw new Error('That sample attempt was not found. Start the preview again.');
  }
  return {
    attempt: attemptSummary(store),
    questions: DEMO_QUIZ_QUESTIONS,
    answers: store.answers,
    result: store.submitted ? store.lastResult : null,
  };
}

export function saveDemoAnswers(id: string, answers: QuizAnswers): { saved: boolean; savedAt: string } {
  const store = readStore();
  if (store.attemptId !== id || store.submitted) {
    throw new Error('That sample attempt is no longer open.');
  }
  writeStore({ ...store, answers });
  return { saved: true, savedAt: new Date().toISOString() };
}

export function submitDemoQuiz(id: string, answers: QuizAnswers): QuizResult {
  const store = readStore();
  if (store.attemptId !== id) {
    throw new Error('That sample attempt was not found.');
  }
  if (store.submitted && store.lastResult) return store.lastResult;

  const result = gradeDemo(answers);
  const passed = result.passed;
  const next: DemoQuizStore = {
    ...store,
    answers,
    submitted: true,
    attemptsUsed: result.attemptsUsed,
    bestScore: Math.max(store.bestScore ?? 0, result.score),
    passed: passed || store.passed,
    lastResult: { ...result, attemptId: id },
  };
  writeStore(next);
  return { ...result, attemptId: id };
}

export function resetDemoQuiz(): void {
  localStorage.removeItem(STORAGE_KEY);
  window.dispatchEvent(new CustomEvent(DEMO_EVENT));
}

export function demoQuizPassed(): boolean {
  return readStore().passed;
}

export function demoQuizScore(): number | null {
  return readStore().bestScore;
}
