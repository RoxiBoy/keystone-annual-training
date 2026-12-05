/**
 * Annual Training Knowledge Check.
 *
 * The question bank lives in server code so the answer key can never reach the
 * browser bundle. It is built from the approved 10-question key in
 * `ignore/forms wordings.txt` (Q3–Q12 scored, Q13 required but unscored).
 * The wording is approved; `contentStatus` is still exposed to the UI.
 *
 * Do not import this module from the web app.
 */

export type QuizChoiceKey = 'A' | 'B' | 'C' | 'D';

export interface QuizQuestionDefinition {
  id: string;
  sequence: number;
  topic: string;
  text: string;
  scored: boolean;
  choices: Array<{ key: QuizChoiceKey; text: string }>;
  correct: QuizChoiceKey;
  /** Required selection for an unscored attestation question. */
  requiredChoice?: QuizChoiceKey;
  explanation: string;
}

export interface QuizQuestionView {
  id: string;
  sequence: number;
  topic: string;
  text: string;
  scored: boolean;
  choices: Array<{ key: QuizChoiceKey; text: string }>;
}

export const QUIZ_SETTINGS = {
  version: 'annual-2026-v1',
  title: 'Keystone Home Care Annual Training Knowledge Check',
  /** Draft content pending management sign-off; surfaced to the UI. */
  contentStatus: 'approved' as 'draft-pending-approval' | 'approved',
  passMarkPercent: 80,
  maxAttempts: 3,
  cooldownHours: 24,
  attemptTtlHours: 2,
  pointsPerQuestion: 10,
  showAnswersAfterSubmission: false,
} as const;

const QUESTIONS: QuizQuestionDefinition[] = [
  {
    id: 'Q3',
    sequence: 1,
    topic: 'Missed EVV clock-in/out',
    text: 'A caregiver realizes after a visit that they missed an HHAeXchange+ clock-in or clock-out. What should they do?',
    scored: true,
    choices: [
      { key: 'A', text: 'Wait until the end of the pay period' },
      { key: 'B', text: 'Submit the required EVV correction within 24 hours with an explanation' },
      { key: 'C', text: 'Ask another caregiver to correct the visit' },
      { key: 'D', text: 'Ignore it if the participant confirms the hours' },
    ],
    correct: 'B',
    explanation:
      'Missed EVV clock-in or clock-out events must be corrected within 24 hours with an explanation.',
  },
  {
    id: 'Q4',
    sequence: 2,
    topic: 'Minimum EVV compliance',
    text: "What is Keystone Home Care's minimum EVV compliance expectation?",
    scored: true,
    choices: [
      { key: 'A', text: '50%' },
      { key: 'B', text: '70%' },
      { key: 'C', text: '85%' },
      { key: 'D', text: '100%' },
    ],
    correct: 'D',
    explanation: 'Keystone Home Care expects 100% EVV compliance.',
  },
  {
    id: 'Q5',
    sequence: 3,
    topic: 'Out-of-state visit approval',
    text: 'Who has authority to approve an out-of-state service visit?',
    scored: true,
    choices: [
      { key: 'A', text: 'The caregiver' },
      { key: 'B', text: 'Keystone Home Care' },
      { key: 'C', text: 'The participant alone' },
      { key: 'D', text: "The participant's MCO and respective coordinator" },
    ],
    correct: 'D',
    explanation:
      "An out-of-state service visit requires approval from the participant's MCO and respective coordinator.",
  },
  {
    id: 'Q6',
    sequence: 4,
    topic: 'Serious incident notification',
    text: "If a serious incident occurs during a participant's care, when should the caregiver notify the Keystone office?",
    scored: true,
    choices: [
      { key: 'A', text: 'Within 72 hours' },
      { key: 'B', text: 'By the end of the month' },
      { key: 'C', text: 'Within 12 hours' },
      { key: 'D', text: 'Only if the participant asks' },
    ],
    correct: 'C',
    explanation: 'A serious incident must be reported to the Keystone office within 12 hours.',
  },
  {
    id: 'Q7',
    sequence: 5,
    topic: 'Fall with serious injury',
    text: 'A participant falls during a visit and appears seriously injured. What should the caregiver do first?',
    scored: true,
    // The source document repeats option A and omits B; the unique options are
    // kept here so the question still has three clear choices.
    choices: [
      { key: 'A', text: 'Finish the scheduled visit before reporting it' },
      { key: 'C', text: 'Call 911 for emergency assistance' },
      { key: 'D', text: 'Enter an EVV note and leave' },
    ],
    correct: 'C',
    explanation: 'Call 911 for emergency assistance when a fall causes serious injury.',
  },
  {
    id: 'Q8',
    sequence: 6,
    topic: 'Possible abuse or exploitation',
    text: 'A caregiver notices possible abuse or exploitation of a participant. What should the caregiver do?',
    scored: true,
    choices: [
      { key: 'A', text: 'Ignore it unless the participant complains' },
      { key: 'B', text: 'Investigate the situation personally before telling anyone' },
      { key: 'C', text: 'Discuss it with other caregivers first' },
      {
        key: 'D',
        text: "Promptly report the concern according to Keystone Home Care's reporting procedures",
      },
    ],
    correct: 'D',
    explanation:
      "Report any suspected abuse or exploitation promptly using Keystone Home Care's reporting procedures.",
  },
  {
    id: 'Q9',
    sequence: 7,
    topic: 'Complaint about services',
    text: 'A participant tells a caregiver that they are unhappy with the services they are receiving. What should the caregiver do?',
    scored: true,
    choices: [
      { key: 'A', text: 'Tell the participant there is nothing the caregiver can do' },
      { key: 'B', text: 'Discourage the participant from making a complaint' },
      { key: 'C', text: 'Promise that Keystone will resolve the complaint exactly as requested' },
      {
        key: 'D',
        text: 'Listen respectfully and promptly report the complaint to the Keystone office through the appropriate process',
      },
    ],
    correct: 'D',
    explanation:
      'Listen respectfully and promptly report the complaint to the Keystone office through the appropriate process.',
  },
  {
    id: 'Q10',
    sequence: 8,
    topic: 'Fraud and financial abuse',
    text: 'Which of the following is an example of fraud or financial abuse that must not occur?',
    scored: true,
    choices: [
      { key: 'A', text: 'Accurately documenting the services actually provided' },
      { key: 'B', text: 'Reporting a concern to the Keystone office' },
      { key: 'C', text: 'Recording time or services that were not actually provided' },
      { key: 'D', text: "Following the participant's authorized service plan" },
    ],
    correct: 'C',
    explanation: 'Recording time or services that were not actually provided is fraud.',
  },
  {
    id: 'Q11',
    sequence: 9,
    topic: 'Quality Management Program',
    text: "Which action best supports Keystone Home Care's Quality Management Program?",
    scored: true,
    choices: [
      { key: 'A', text: "Changing the participant's service plan without authorization" },
      { key: 'B', text: 'Waiting until payroll day to report service problems' },
      {
        key: 'C',
        text: 'Providing safe services, documenting accurately, and promptly reporting concerns or service problems',
      },
      { key: 'D', text: 'Allowing another caregiver to complete your EVV documentation' },
    ],
    correct: 'C',
    explanation:
      'The Quality Management Program is supported by safe services, accurate documentation, and prompt reporting of concerns or service problems.',
  },
  {
    id: 'Q12',
    sequence: 10,
    topic: 'EVV review and payment',
    text: 'Which statement about EVV review and payment is correct?',
    scored: true,
    choices: [
      { key: 'A', text: 'Once Keystone accepts an EVV correction, payment is guaranteed' },
      { key: 'B', text: 'Only Keystone reviews EVV records' },
      { key: 'C', text: 'The caregiver decides whether a corrected visit will be paid' },
      {
        key: 'D',
        text: "Keystone reviews and attests EVV information for billing, but the MCO and appropriate coordinator may also review it, and Keystone's acceptance does not guarantee payment",
      },
    ],
    correct: 'D',
    explanation:
      "Keystone reviews and attests EVV information for billing, and the MCO or coordinator may also review it. Keystone's acceptance does not guarantee payment.",
  },
  {
    id: 'Q13',
    sequence: 11,
    topic: 'Compliance supplement acknowledgment',
    text: 'I acknowledge that I reviewed and completed the 2026 Keystone Home Care Annual Training Compliance Supplement covering participant complaint resolution, quality management, and fraud/financial-abuse prevention.',
    scored: false,
    choices: [{ key: 'A', text: 'I acknowledge and agree' }],
    correct: 'A',
    requiredChoice: 'A',
    explanation:
      'This acknowledgment is required to finish the Knowledge Check. It is not scored.',
  },
];

export const QUIZ_QUESTIONS: ReadonlyArray<QuizQuestionDefinition> = QUESTIONS;
export const QUIZ_SCORED_QUESTION_COUNT = QUESTIONS.filter((question) => question.scored).length;

export function sanitizeQuestion(question: QuizQuestionDefinition): QuizQuestionView {
  return {
    id: question.id,
    sequence: question.sequence,
    topic: question.topic,
    text: question.text,
    scored: question.scored,
    choices: question.choices.map((choice) => ({ key: choice.key, text: choice.text })),
  };
}

export function listQuizQuestions(): QuizQuestionView[] {
  return QUESTIONS.map(sanitizeQuestion);
}

export type QuizAnswerMap = Record<string, string>;

export interface QuizTopicResult {
  topic: string;
  correct: number;
  total: number;
}

export interface QuizQuestionResult {
  questionId: string;
  selected: string | null;
  correct: boolean;
  scored: boolean;
  points: number;
}

export interface QuizGrade {
  /** True when every question is answered and every required choice is valid. */
  ok: boolean;
  missing: string[];
  invalid: string[];
  score: number;
  correctCount: number;
  totalScored: number;
  earnedPoints: number;
  totalPoints: number;
  passed: boolean;
  topics: QuizTopicResult[];
  perQuestion: QuizQuestionResult[];
}

/**
 * Grades an answer map server-side. The caller never sees the correct option
 * unless `QUIZ_SETTINGS.showAnswersAfterSubmission` is enabled elsewhere.
 */
export function gradeAnswers(answers: QuizAnswerMap): QuizGrade {
  const missing: string[] = [];
  const invalid: string[] = [];
  const topics = new Map<string, QuizTopicResult>();
  const perQuestion: QuizQuestionResult[] = [];

  let earnedPoints = 0;
  let totalPoints = 0;
  let correctCount = 0;
  let totalScored = 0;

  for (const question of QUESTIONS) {
    const selected = answers[question.id] ?? null;
    const validKeys = question.choices.map((choice) => choice.key);

    if (!selected) {
      missing.push(question.id);
    } else if (!validKeys.includes(selected as QuizChoiceKey)) {
      invalid.push(question.id);
    } else if (question.requiredChoice && selected !== question.requiredChoice) {
      invalid.push(question.id);
    }

    const isCorrect = selected === question.correct;
    const points = question.scored && isCorrect ? QUIZ_SETTINGS.pointsPerQuestion : 0;

    if (question.scored) {
      totalScored += 1;
      totalPoints += QUIZ_SETTINGS.pointsPerQuestion;
      if (isCorrect) {
        earnedPoints += QUIZ_SETTINGS.pointsPerQuestion;
        correctCount += 1;
      }

      const topic = topics.get(question.topic) ?? { topic: question.topic, correct: 0, total: 0 };
      topic.total += 1;
      if (isCorrect) topic.correct += 1;
      topics.set(question.topic, topic);
    }

    perQuestion.push({
      questionId: question.id,
      selected,
      correct: isCorrect,
      scored: question.scored,
      points,
    });
  }

  const score = totalPoints > 0 ? Math.round((earnedPoints / totalPoints) * 100) : 0;
  const ok = missing.length === 0 && invalid.length === 0;

  return {
    ok,
    missing,
    invalid,
    score,
    correctCount,
    totalScored,
    earnedPoints,
    totalPoints,
    passed: ok && score >= QUIZ_SETTINGS.passMarkPercent,
    topics: Array.from(topics.values()),
    perQuestion,
  };
}

export interface QuizAttemptSummaryInput {
  attemptId?: string;
  status: string;
  passed: boolean;
  startedAt: string;
  submittedAt: string | null;
  expiresAt: string;
  score: number | null;
}

export interface QuizAttemptState {
  attemptsUsed: number;
  attemptsRemaining: number;
  activeAttemptId: string | null;
  cooldownUntil: string | null;
  canStart: boolean;
  reason: string | null;
  passed: boolean;
  bestScore: number | null;
  lastResult: { score: number; passed: boolean; submittedAt: string } | null;
}

/**
 * Pure attempt-state calculation used by both the API and the tests.
 * `attempts` must already be scoped to one employee and training year.
 */
export function evaluateAttemptState(
  attempts: QuizAttemptSummaryInput[],
  now: Date = new Date(),
): QuizAttemptState {
  const submitted = attempts
    .filter((attempt) => attempt.status === 'Submitted')
    .sort((a, b) => (a.submittedAt ?? '').localeCompare(b.submittedAt ?? ''));
  const attemptsUsed = submitted.length;
  const attemptsRemaining = Math.max(0, QUIZ_SETTINGS.maxAttempts - attemptsUsed);
  const passedAttempt = submitted.find((attempt) => attempt.passed) ?? null;
  const lastSubmitted = submitted[submitted.length - 1] ?? null;
  const active = attempts.find(
    (attempt) => attempt.status === 'In Progress' && new Date(attempt.expiresAt).getTime() > now.getTime(),
  );

  const scores = submitted
    .map((attempt) => attempt.score)
    .filter((score): score is number => typeof score === 'number');
  const bestScore = scores.length ? Math.max(...scores) : null;

  let cooldownUntil: string | null = null;
  if (lastSubmitted && !lastSubmitted.passed && lastSubmitted.submittedAt) {
    const until = new Date(
      new Date(lastSubmitted.submittedAt).getTime() + QUIZ_SETTINGS.cooldownHours * 3_600_000,
    );
    if (until.getTime() > now.getTime()) cooldownUntil = until.toISOString();
  }

  let canStart = true;
  let reason: string | null = null;

  if (passedAttempt) {
    canStart = false;
    reason = 'passed';
  } else if (active) {
    canStart = false;
    reason = 'in-progress';
  } else if (attemptsRemaining === 0) {
    canStart = false;
    reason = 'max-attempts';
  } else if (cooldownUntil) {
    canStart = false;
    reason = 'cooldown';
  }

  return {
    attemptsUsed,
    attemptsRemaining,
    activeAttemptId: active?.attemptId ?? null,
    cooldownUntil,
    canStart,
    reason,
    passed: Boolean(passedAttempt),
    bestScore,
    lastResult: lastSubmitted
      ? {
          score: lastSubmitted.score ?? 0,
          passed: lastSubmitted.passed,
          submittedAt: lastSubmitted.submittedAt ?? now.toISOString(),
        }
      : null,
  };
}
