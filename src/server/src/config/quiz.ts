/**
 * Annual Training Knowledge Check.
 *
 * The question bank lives in server code so the answer key can never reach the
 * browser bundle. It is built from the approved 10-question key in
 * `plans/plan.md` §5.2 (Q3–Q12 scored, Q13 required but unscored). The wording
 * is a draft that management must sign off before the pilot; the API reports
 * `contentStatus` so the UI can show that notice.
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
  contentStatus: 'draft-pending-approval' as 'draft-pending-approval' | 'approved',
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
    text: 'You realize you forgot to clock in at the start of a visit. What is the correct action?',
    scored: true,
    choices: [
      { key: 'A', text: 'Wait until the end of the week and correct all missed punches together.' },
      { key: 'B', text: 'Submit the required EVV correction within 24 hours with an explanation.' },
      { key: 'C', text: 'Ask the participant to confirm the time in writing instead.' },
      { key: 'D', text: 'Do nothing; the visit will bill automatically.' },
    ],
    correct: 'B',
    explanation:
      'Missed EVV clock-in or clock-out events must be corrected within 24 hours with an explanation.',
  },
  {
    id: 'Q4',
    sequence: 2,
    topic: 'Minimum EVV compliance',
    text: 'What is the minimum EVV compliance rate Keystone expects for visits?',
    scored: true,
    choices: [
      { key: 'A', text: '80%' },
      { key: 'B', text: '90%' },
      { key: 'C', text: '95%' },
      { key: 'D', text: '100%' },
    ],
    correct: 'D',
    explanation: 'Keystone expects 100% EVV compliance for visits.',
  },
  {
    id: 'Q5',
    sequence: 3,
    topic: 'Out-of-state visit approval',
    text: 'Who must approve a visit that takes place out of state?',
    scored: true,
    choices: [
      { key: 'A', text: "The caregiver's supervisor only." },
      { key: 'B', text: "The participant's family." },
      { key: 'C', text: "Keystone's billing department." },
      { key: 'D', text: "The participant's MCO and respective coordinator." },
    ],
    correct: 'D',
    explanation:
      "An out-of-state visit requires approval from the participant's MCO and the respective coordinator.",
  },
  {
    id: 'Q6',
    sequence: 4,
    topic: 'Serious incident notification',
    text: 'How soon must a serious incident be reported to the appropriate party?',
    scored: true,
    choices: [
      { key: 'A', text: 'Within 24 hours.' },
      { key: 'B', text: 'Within 48 hours.' },
      { key: 'C', text: 'Within 12 hours.' },
      { key: 'D', text: 'By the end of the pay period.' },
    ],
    correct: 'C',
    explanation: 'A serious incident must be reported within 12 hours.',
  },
  {
    id: 'Q7',
    sequence: 5,
    topic: 'Fall with serious injury',
    text: 'A participant falls and appears seriously injured. What should you do first?',
    scored: true,
    choices: [
      { key: 'A', text: 'Help the participant stand up right away.' },
      { key: 'B', text: 'Document the fall and continue the visit.' },
      { key: 'C', text: 'Call 911 for emergency assistance.' },
      { key: 'D', text: 'Call the office before doing anything else.' },
    ],
    correct: 'C',
    explanation: 'Call 911 for emergency assistance when a fall causes serious injury.',
  },
  {
    id: 'Q8',
    sequence: 6,
    topic: 'Possible abuse or exploitation',
    text: 'You suspect a participant is being abused or exploited. What should you do?',
    scored: true,
    choices: [
      { key: 'A', text: 'Wait until you have proof before saying anything.' },
      { key: 'B', text: 'Discuss it with other caregivers first.' },
      { key: 'C', text: 'Confront the person you suspect.' },
      { key: 'D', text: "Promptly report the concern according to Keystone's reporting procedures." },
    ],
    correct: 'D',
    explanation:
      "Report any suspected abuse or exploitation promptly using Keystone's reporting procedures.",
  },
  {
    id: 'Q9',
    sequence: 7,
    topic: 'Complaint about services',
    text: 'A participant complains about the services they are receiving. What is the best response?',
    scored: true,
    choices: [
      { key: 'A', text: 'Explain that complaints must be submitted in writing.' },
      { key: 'B', text: 'Tell the participant the schedule cannot be changed.' },
      { key: 'C', text: 'Handle it yourself without telling anyone.' },
      { key: 'D', text: 'Listen respectfully and promptly report the complaint through the appropriate process.' },
    ],
    correct: 'D',
    explanation:
      'Listen respectfully and promptly report the complaint through the appropriate process.',
  },
  {
    id: 'Q10',
    sequence: 8,
    topic: 'Fraud and financial abuse',
    text: 'Which of these is an example of fraud or financial abuse?',
    scored: true,
    choices: [
      { key: 'A', text: 'Submitting a timesheet on the same day as the visit.' },
      { key: 'B', text: 'Reporting a missed visit to the office.' },
      { key: 'C', text: 'Recording time or services that were not actually provided.' },
      { key: 'D', text: 'Documenting a service exactly as it was delivered.' },
    ],
    correct: 'C',
    explanation: 'Recording time or services that were not actually provided is fraud.',
  },
  {
    id: 'Q11',
    sequence: 9,
    topic: 'Quality Management Program',
    text: "Which three outcomes describe Keystone's Quality Management Program?",
    scored: true,
    choices: [
      { key: 'A', text: 'Faster billing, fewer visits, lower staffing.' },
      { key: 'B', text: 'Marketing growth, new clients, higher revenue.' },
      { key: 'C', text: 'Safe services, accurate documentation, prompt reporting.' },
      { key: 'D', text: 'Flexible scheduling, unpaid training, informal records.' },
    ],
    correct: 'C',
    explanation:
      'The Quality Management Program focuses on safe services, accurate documentation, and prompt reporting.',
  },
  {
    id: 'Q12',
    sequence: 10,
    topic: 'EVV review and payment',
    text: 'How do EVV reviews relate to payment for a visit?',
    scored: true,
    choices: [
      { key: 'A', text: 'Once Keystone accepts a visit, payment is guaranteed.' },
      { key: 'B', text: 'Only the MCO reviews visits, never Keystone.' },
      { key: 'C', text: 'Payment is automatic as soon as the caregiver clocks out.' },
      {
        key: 'D',
        text: 'Keystone reviews and attests for billing; the MCO or coordinator may also review, and acceptance does not guarantee payment.',
      },
    ],
    correct: 'D',
    explanation:
      'Keystone reviews and attests for billing, and the MCO or coordinator may also review. Acceptance does not guarantee payment.',
  },
  {
    id: 'Q13',
    sequence: 11,
    topic: 'Compliance supplement acknowledgment',
    text: 'Acknowledge the 2026 Compliance Supplement.',
    scored: false,
    choices: [
      { key: 'A', text: 'I acknowledge and agree.' },
      { key: 'B', text: 'I do not acknowledge.' },
      { key: 'C', text: 'I have questions and will contact the office.' },
      { key: 'D', text: 'Prefer not to answer.' },
    ],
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
