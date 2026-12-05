import assert from 'node:assert/strict';
import {
  QUIZ_QUESTIONS,
  QUIZ_SCORED_QUESTION_COUNT,
  QUIZ_SETTINGS,
  evaluateAttemptState,
  gradeAnswers,
  listQuizQuestions,
  type QuizAttemptSummaryInput,
  type QuizChoiceKey,
  type QuizQuestionDefinition,
} from '../config/quiz.js';

function correctAnswers(): Record<string, string> {
  return Object.fromEntries(QUIZ_QUESTIONS.map((question) => [question.id, question.correct]));
}

function wrongKey(question: QuizQuestionDefinition): QuizChoiceKey {
  const candidate = question.choices.find((choice) => choice.key !== question.correct);
  if (!candidate) throw new Error(`Question ${question.id} has no wrong option`);
  return candidate.key;
}

function attempt(overrides: Partial<QuizAttemptSummaryInput> = {}): QuizAttemptSummaryInput {
  return {
    attemptId: 'attempt-1',
    status: 'Submitted',
    passed: false,
    startedAt: '2026-06-01T08:00:00.000Z',
    submittedAt: '2026-06-01T08:20:00.000Z',
    expiresAt: '2026-06-01T10:00:00.000Z',
    score: 70,
    ...overrides,
  };
}

function main(): void {
  // ---- Question bank shape and answer-key secrecy ----
  assert.equal(QUIZ_QUESTIONS.length, 11, '10 scored questions plus 1 acknowledgment');
  assert.equal(QUIZ_SCORED_QUESTION_COUNT, 10);
  assert.equal(
    QUIZ_QUESTIONS.filter((question) => !question.scored).length,
    1,
    'exactly one unscored acknowledgment',
  );
  assert.equal(QUIZ_SETTINGS.passMarkPercent, 80);
  assert.equal(QUIZ_SETTINGS.maxAttempts, 3);
  assert.equal(QUIZ_SETTINGS.contentStatus, 'approved');

  const view = listQuizQuestions();
  assert.equal(view.length, 11);
  const serialized = JSON.stringify(view);
  assert.equal(serialized.includes('"correct"'), false, 'correct option is never serialized');
  assert.equal(serialized.includes('"explanation"'), false, 'explanation is never serialized');
  assert.equal(serialized.includes('requiredChoice'), false, 'required choice is never serialized');
  for (const question of view) {
    assert.equal(typeof question.text, 'string');
    assert.ok(
      question.choices.length >= (question.scored ? 2 : 1),
      `${question.id} has choices`,
    );
  }

  // ---- Grading: full marks ----
  const perfect = gradeAnswers(correctAnswers());
  assert.equal(perfect.ok, true);
  assert.equal(perfect.score, 100);
  assert.equal(perfect.correctCount, 10);
  assert.equal(perfect.totalScored, 10);
  assert.equal(perfect.earnedPoints, 100);
  assert.equal(perfect.totalPoints, 100);
  assert.equal(perfect.passed, true);
  assert.equal(perfect.missing.length, 0);
  assert.equal(perfect.invalid.length, 0);
  assert.equal(perfect.topics.length, 10, 'one topic per scored question');

  // ---- Grading: pass boundary at 80% ----
  const scored = QUIZ_QUESTIONS.filter((question) => question.scored);
  const eightCorrect = correctAnswers();
  for (const question of scored.slice(8)) eightCorrect[question.id] = wrongKey(question);
  const boundary = gradeAnswers(eightCorrect);
  assert.equal(boundary.score, 80);
  assert.equal(boundary.passed, true, '80% passes');
  assert.equal(boundary.correctCount, 8);

  const sevenCorrect = correctAnswers();
  for (const question of scored.slice(7)) sevenCorrect[question.id] = wrongKey(question);
  const below = gradeAnswers(sevenCorrect);
  assert.equal(below.score, 70);
  assert.equal(below.passed, false, '70% fails');
  assert.equal(below.correctCount, 7);

  // ---- Grading: incomplete and invalid answers ----
  const missingAnswers = correctAnswers();
  delete missingAnswers['Q5'];
  const missing = gradeAnswers(missingAnswers);
  assert.equal(missing.ok, false);
  assert.deepEqual(missing.missing, ['Q5']);
  assert.equal(missing.passed, false, 'an unanswered question cannot pass');

  const invalidAnswers = { ...correctAnswers(), Q5: 'Z' };
  const invalid = gradeAnswers(invalidAnswers);
  assert.equal(invalid.ok, false);
  assert.deepEqual(invalid.invalid, ['Q5']);

  // The acknowledgment must be the required option, even though it is unscored.
  const noAck = { ...correctAnswers(), Q13: 'B' };
  const noAckGrade = gradeAnswers(noAck);
  assert.equal(noAckGrade.ok, false);
  assert.deepEqual(noAckGrade.invalid, ['Q13']);
  assert.equal(noAckGrade.passed, false);
  assert.equal(noAckGrade.score, 100, 'the acknowledgment does not change the score');

  // Extra keys from a stale client are ignored.
  const extra = { ...correctAnswers(), LEGACY: 'A' };
  assert.equal(gradeAnswers(extra).score, 100);

  // ---- Attempt state ----
  const now = new Date('2026-06-01T12:00:00.000Z');

  const fresh = evaluateAttemptState([], now);
  assert.equal(fresh.canStart, true);
  assert.equal(fresh.attemptsUsed, 0);
  assert.equal(fresh.attemptsRemaining, 3);
  assert.equal(fresh.reason, null);
  assert.equal(fresh.activeAttemptId, null);

  const inProgress = evaluateAttemptState(
    [attempt({ status: 'In Progress', submittedAt: null, expiresAt: '2026-06-01T14:00:00.000Z' })],
    now,
  );
  assert.equal(inProgress.canStart, false);
  assert.equal(inProgress.reason, 'in-progress');
  assert.equal(inProgress.activeAttemptId, 'attempt-1');
  assert.equal(inProgress.attemptsUsed, 0);

  const expired = evaluateAttemptState(
    [attempt({ status: 'In Progress', submittedAt: null, expiresAt: '2026-06-01T11:00:00.000Z' })],
    now,
  );
  assert.equal(expired.canStart, true, 'an expired attempt does not block a new one');
  assert.equal(expired.activeAttemptId, null);

  const passed = evaluateAttemptState([attempt({ passed: true, score: 90 })], now);
  assert.equal(passed.canStart, false);
  assert.equal(passed.reason, 'passed');
  assert.equal(passed.passed, true);
  assert.equal(passed.bestScore, 90);

  const cooling = evaluateAttemptState(
    [attempt({ submittedAt: '2026-06-01T11:00:00.000Z', score: 70 })],
    now,
  );
  assert.equal(cooling.canStart, false);
  assert.equal(cooling.reason, 'cooldown');
  assert.equal(cooling.cooldownUntil, '2026-06-02T11:00:00.000Z');
  assert.equal(cooling.lastResult?.score, 70);

  const cooled = evaluateAttemptState(
    [attempt({ submittedAt: '2026-05-31T10:00:00.000Z', score: 70 })],
    now,
  );
  assert.equal(cooled.canStart, true, 'cooldown expires after 24 hours');
  assert.equal(cooled.cooldownUntil, null);

  const maxed = evaluateAttemptState(
    [
      attempt({ attemptId: 'a1', submittedAt: '2026-05-30T10:00:00.000Z', score: 60 }),
      attempt({ attemptId: 'a2', submittedAt: '2026-05-30T11:00:00.000Z', score: 70 }),
      attempt({ attemptId: 'a3', submittedAt: '2026-05-30T12:00:00.000Z', score: 75 }),
    ],
    now,
  );
  assert.equal(maxed.canStart, false);
  assert.equal(maxed.reason, 'max-attempts');
  assert.equal(maxed.attemptsRemaining, 0);
  assert.equal(maxed.bestScore, 75);

  // A passed attempt wins over an old failure and the attempt cap.
  const passedLater = evaluateAttemptState(
    [
      attempt({ attemptId: 'a1', submittedAt: '2026-05-30T10:00:00.000Z', score: 60 }),
      attempt({ attemptId: 'a2', submittedAt: '2026-05-30T11:00:00.000Z', score: 70 }),
      attempt({ attemptId: 'a3', submittedAt: '2026-05-30T12:00:00.000Z', score: 85, passed: true }),
    ],
    now,
  );
  assert.equal(passedLater.passed, true);
  assert.equal(passedLater.reason, 'passed');
  assert.equal(passedLater.bestScore, 85);

  console.log('PASS quiz logic: grading, pass boundary, acknowledgment, cooldown, and attempt caps');
}

main();
