import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { api, ApiError } from '../lib/api';
import { useTraining } from '../lib/useTraining';
import {
  demoQuizState,
  loadDemoAttempt,
  resetDemoQuiz,
  saveDemoAnswers,
  startDemoQuiz,
  submitDemoQuiz,
} from '../lib/demoQuiz';
import { formatDateTime } from '../lib/format';
import type {
  QuizAnswers,
  QuizAttemptSummary,
  QuizQuestionView,
  QuizResult,
  QuizState,
} from '../lib/types';
import { ErrorBanner, PageHeader, ProgressBar, Spinner, StatusPill } from '../components/ui';
import { AlertIcon, CheckIcon, LockIcon, QuizIcon, ShieldIcon } from '../components/icons';

type View = 'intro' | 'taking' | 'result';
type SaveState = 'idle' | 'saving' | 'saved' | 'error';

function messageOf(caught: unknown, fallback: string): string {
  if (caught instanceof ApiError) return caught.message;
  if (caught instanceof Error && caught.message) return caught.message;
  return fallback;
}

export function QuizPage() {
  const { isDemo } = useAuth();
  const { data, loading: trainingLoading } = useTraining();

  const [quiz, setQuiz] = useState<QuizState | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [view, setView] = useState<View>('intro');
  const [attempt, setAttempt] = useState<QuizAttemptSummary | null>(null);
  const [questions, setQuestions] = useState<QuizQuestionView[]>([]);
  const [answers, setAnswers] = useState<QuizAnswers>({});
  const [currentIndex, setCurrentIndex] = useState(0);
  const [result, setResult] = useState<QuizResult | null>(null);

  const [starting, setStarting] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<SaveState>('idle');

  const saveTimer = useRef<number | undefined>(undefined);
  const lastSaved = useRef<string>('');

  const loadQuiz = useCallback(async () => {
    if (isDemo) {
      const state = demoQuizState();
      setQuiz(state);
      if (state.activeAttemptId) {
        const detail = loadDemoAttempt(state.activeAttemptId);
        setAttempt(detail.attempt);
        setQuestions(detail.questions);
        setAnswers(detail.answers);
        setResult(detail.result);
        lastSaved.current = JSON.stringify(detail.answers);
        setView(detail.result ? 'result' : 'taking');
      }
      return;
    }

    const state = await api.quiz();
    setQuiz(state);
    if (state.activeAttemptId) {
      const detail = await api.quizAttempt(state.activeAttemptId);
      setAttempt(detail.attempt);
      setQuestions(detail.questions);
      setAnswers(detail.answers);
      setResult(detail.result);
      lastSaved.current = JSON.stringify(detail.answers);
      setView(detail.result ? 'result' : 'taking');
    }
  }, [isDemo]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    loadQuiz()
      .catch((caught) => {
        if (!cancelled) setError(messageOf(caught, 'Unable to load the Knowledge Check.'));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [loadQuiz]);

  // Debounced autosave while the attempt is open.
  useEffect(() => {
    if (view !== 'taking' || !attempt || questions.length === 0) return;
    const serialized = JSON.stringify(answers);
    if (serialized === lastSaved.current) return;

    window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => {
      setSaveState('saving');
      const save = isDemo
        ? Promise.resolve(saveDemoAnswers(attempt.id, answers))
        : api.saveQuizAnswers(attempt.id, answers);
      save
        .then(() => {
          lastSaved.current = serialized;
          setSaveState('saved');
        })
        .catch(() => setSaveState('error'));
    }, 700);

    return () => window.clearTimeout(saveTimer.current);
  }, [answers, attempt, questions.length, view, isDemo]);

  const videosComplete = data?.steps.find((step) => step.key === 'videos')?.state === 'complete';
  const question = questions[currentIndex];
  const answeredCount = useMemo(
    () => questions.filter((item) => Boolean(answers[item.id])).length,
    [answers, questions],
  );

  const beginAttempt = async () => {
    setStarting(true);
    setError(null);
    setSubmitError(null);
    try {
      const started = isDemo ? startDemoQuiz() : await api.startQuiz();
      setAttempt(started.attempt);
      setQuestions(started.questions);
      setAnswers(started.answers);
      setResult(null);
      setCurrentIndex(0);
      lastSaved.current = JSON.stringify(started.answers);
      setSaveState('idle');
      setView('taking');
    } catch (caught) {
      setError(messageOf(caught, 'The Knowledge Check could not be started.'));
    } finally {
      setStarting(false);
    }
  };

  const choose = (questionId: string, key: string) => {
    setAnswers((previous) => ({ ...previous, [questionId]: key }));
    setSubmitError(null);
  };

  const submit = async () => {
    if (!attempt) return;
    const unanswered = questions.filter((item) => !answers[item.id]);
    if (unanswered.length > 0) {
      const index = questions.findIndex((item) => item.id === unanswered[0]?.id);
      if (index >= 0) setCurrentIndex(index);
      setSubmitError(
        `Answer all ${questions.length} questions before submitting. ${unanswered.length} still ${
          unanswered.length === 1 ? 'needs' : 'need'
        } an answer.`,
      );
      return;
    }

    setSubmitting(true);
    setSubmitError(null);
    window.clearTimeout(saveTimer.current);
    try {
      const graded = isDemo
        ? submitDemoQuiz(attempt.id, answers)
        : await api.submitQuiz(attempt.id, answers);
      setResult(graded);
      setView('result');
      setSaveState('idle');
      await loadQuiz();
    } catch (caught) {
      setSubmitError(messageOf(caught, 'The Knowledge Check could not be submitted.'));
    } finally {
      setSubmitting(false);
    }
  };

  const restartDemo = () => {
    resetDemoQuiz();
    setAttempt(null);
    setQuestions([]);
    setAnswers({});
    setResult(null);
    setCurrentIndex(0);
    setSubmitError(null);
    setView('intro');
    setLoading(true);
    loadQuiz()
      .catch(() => setError('Unable to reload the preview.'))
      .finally(() => setLoading(false));
  };

  if (trainingLoading || loading) return <Spinner label="Checking your Knowledge Check…" />;
  if (error && !quiz) return <ErrorBanner message={error} onRetry={() => void loadQuiz()} />;
  if (!quiz) return <ErrorBanner message="The Knowledge Check is unavailable." />;

  const passed = quiz.passed || Boolean(result?.passed);
  const draftNotice = quiz.contentStatus === 'draft-pending-approval';

  return (
    <div className="stack-lg">
      <PageHeader
        eyebrow="Step 2 · Knowledge Check"
        title="Knowledge Check"
        description={`${quiz.scoredCount} scored questions covering the six annual training topics. Pass mark ${quiz.passMarkPercent}%.`}
        actions={
          passed ? (
            <StatusPill tone="success">Passed</StatusPill>
          ) : (
            <StatusPill tone="info">
              Attempt {Math.min(quiz.attemptsUsed + 1, quiz.maxAttempts)} of {quiz.maxAttempts}
            </StatusPill>
          )
        }
      />

      {isDemo ? (
        <div className="banner banner-demo">
          <div>
            <strong>Preview mode</strong>
            <p>
              This is a short sample Knowledge Check. Nothing here is saved to SharePoint or to your
              official training record.
            </p>
          </div>
        </div>
      ) : null}

      {draftNotice ? (
        <div className="banner banner-warning">
          <div>
            <strong>Content pending approval</strong>
            <p>
              The question wording is a draft that management must approve before the live pilot. The
              grading, attempt limits, and answer-key protection are active.
            </p>
          </div>
        </div>
      ) : null}

      {error ? <ErrorBanner message={error} /> : null}

      {!videosComplete && !passed ? (
        <section className="card locked-card">
          <span className="locked-icon">
            <LockIcon />
          </span>
          <div>
            <h2>Finish the required videos first</h2>
            <p className="muted">
              The Knowledge Check unlocks after all {quiz.videoTotalCount || 6} required modules are
              complete. {quiz.videoCompletedCount} of {quiz.videoTotalCount || 6} are done.
            </p>
            <Link className="btn btn-primary" to="/videos">
              Go to training videos
            </Link>
          </div>
        </section>
      ) : null}

      {view === 'taking' && question ? (
        <section className="card quiz-card">
          <div className="quiz-progress-head">
            <div>
              <p className="eyebrow">Question {currentIndex + 1} of {questions.length}</p>
              <h2>{question.topic}</h2>
            </div>
            <span className={`quiz-save quiz-save-${saveState}`}>
              {saveState === 'saving'
                ? 'Saving…'
                : saveState === 'saved'
                  ? 'Saved'
                  : saveState === 'error'
                    ? 'Not saved'
                    : 'Autosave on'}
            </span>
          </div>

          <ProgressBar
            value={(answeredCount / questions.length) * 100}
            label={`${answeredCount} of ${questions.length} answered`}
          />

          <fieldset className="quiz-question">
            <legend>
              <span className="quiz-question-text">{question.text}</span>
              {!question.scored ? (
                <span className="quiz-required">Required · not scored</span>
              ) : null}
            </legend>
            <div className="quiz-choices">
              {question.choices.map((choice) => {
                const selected = answers[question.id] === choice.key;
                return (
                  <label
                    key={choice.key}
                    className={`quiz-choice ${selected ? 'is-selected' : ''}`}
                  >
                    <input
                      type="radio"
                      name={`quiz-${question.id}`}
                      value={choice.key}
                      checked={selected}
                      onChange={() => choose(question.id, choice.key)}
                    />
                    <span className="quiz-choice-key">{choice.key}</span>
                    <span className="quiz-choice-text">{choice.text}</span>
                  </label>
                );
              })}
            </div>
          </fieldset>

          {submitError ? (
            <div className="banner banner-danger" role="alert">
              <div>
                <strong>Check your answers</strong>
                <p>{submitError}</p>
              </div>
            </div>
          ) : null}

          <div className="quiz-nav">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setCurrentIndex((index) => Math.max(0, index - 1))}
              disabled={currentIndex === 0}
            >
              Back
            </button>
            <div className="quiz-dots" aria-label="Question progress">
              {questions.map((item, index) => (
                <button
                  key={item.id}
                  type="button"
                  className={`quiz-dot ${answers[item.id] ? 'is-answered' : ''} ${
                    index === currentIndex ? 'is-current' : ''
                  }`}
                  onClick={() => setCurrentIndex(index)}
                  aria-label={`Question ${index + 1}${answers[item.id] ? ', answered' : ', unanswered'}`}
                >
                  {index + 1}
                </button>
              ))}
            </div>
            {currentIndex < questions.length - 1 ? (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => setCurrentIndex((index) => Math.min(questions.length - 1, index + 1))}
              >
                Next
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => void submit()}
                disabled={submitting}
              >
                {submitting ? 'Submitting…' : 'Submit Knowledge Check'}
              </button>
            )}
          </div>
        </section>
      ) : null}

      {view === 'result' ? (
        <section className={`card quiz-result ${passed ? 'is-passed' : 'is-failed'}`}>
          <div className="quiz-result-head">
            <span className="quiz-result-icon">{passed ? <CheckIcon /> : <AlertIcon />}</span>
            <div>
              <p className="eyebrow">{passed ? 'Knowledge Check passed' : 'Not passed yet'}</p>
              <h2>
                {result ? `${result.score}%` : quiz.bestScore !== null ? `${quiz.bestScore}%` : 'Result saved'}
              </h2>
              <p className="muted">
                Pass mark {quiz.passMarkPercent}%.
                {result
                  ? ` ${result.correctCount} of ${result.totalScored} scored questions correct.`
                  : quiz.lastResult
                    ? ` Last attempt scored ${quiz.lastResult.score}%.`
                    : ''}
              </p>
            </div>
          </div>

          {result && result.topics.length > 0 ? (
            <ul className="quiz-topic-list">
              {result.topics.map((topic) => (
                <li key={topic.topic}>
                  <span>{topic.topic}</span>
                  <span className={topic.correct === topic.total ? 'is-correct' : 'is-missed'}>
                    {topic.correct}/{topic.total}
                  </span>
                </li>
              ))}
            </ul>
          ) : null}

          {passed ? (
            <div className="quiz-result-actions">
              <Link className="btn btn-primary" to="/forms">
                Continue to annual forms
              </Link>
              <Link className="btn btn-secondary" to="/">
                Back to dashboard
              </Link>
            </div>
          ) : (
            <div className="quiz-result-actions">
              {quiz.canStart ? (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => void beginAttempt()}
                  disabled={starting}
                >
                  {starting ? 'Starting…' : 'Try again'}
                </button>
              ) : (
                <p className="muted">
                  {quiz.cooldownUntil
                    ? `You can retake the Knowledge Check after ${formatDateTime(quiz.cooldownUntil)}.`
                    : quiz.reasonCode === 'max-attempts'
                      ? 'You have used all attempts. Please contact the Keystone office for help.'
                      : quiz.reason ?? 'A retake is not available right now.'}
                </p>
              )}
              <Link className="btn btn-secondary" to="/videos">
                Review the videos
              </Link>
              {isDemo ? (
                <button type="button" className="btn btn-ghost" onClick={restartDemo}>
                  Reset preview
                </button>
              ) : null}
            </div>
          )}
        </section>
      ) : null}

      {view === 'intro' && !passed ? (
        <div className="dashboard-grid">
          <section className="card">
            <div className="icon-heading">
              <QuizIcon />
              <h2>{quiz.canStart ? 'Ready when you are' : 'Before you start'}</h2>
            </div>
            <ul className="check-list">
              <li>{quiz.scoredCount} scored questions, 10 points each</li>
              <li>Pass mark: {quiz.passMarkPercent}% ({Math.ceil((quiz.scoredCount * quiz.passMarkPercent) / 100)} of {quiz.scoredCount})</li>
              <li>The compliance acknowledgment is required but not scored</li>
              <li>Answers are graded on the server; the answer key never reaches the browser</li>
              <li>You have {quiz.maxAttempts} attempts this year{quiz.attemptsUsed > 0 ? `; ${quiz.attemptsUsed} used` : ''}</li>
              <li>A failed attempt has a 24-hour cooldown before a retake</li>
            </ul>

            {quiz.canStart ? (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => void beginAttempt()}
                disabled={starting}
              >
                {starting ? 'Starting…' : 'Start Knowledge Check'}
              </button>
            ) : quiz.reasonCode === 'in-progress' ? (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => void beginAttempt()}
                disabled={starting}
              >
                {starting ? 'Resuming…' : 'Resume Knowledge Check'}
              </button>
            ) : (
              <p className="muted">{quiz.reason ?? 'The Knowledge Check is not available right now.'}</p>
            )}
          </section>

          <aside className="stack">
            <section className="card card-soft">
              <div className="icon-heading">
                <ShieldIcon />
                <h2>Your answers stay private</h2>
              </div>
              <p className="muted">
                Only the server sees the answer key. Your selections are saved as you go so you can
                pause and resume, and the result is stored against your annual training record.
              </p>
            </section>
            <section className="card card-soft">
              <h2>Attempts</h2>
              <p className="muted">
                {quiz.attemptsUsed} of {quiz.maxAttempts} attempts used
                {quiz.bestScore !== null ? ` · best score ${quiz.bestScore}%` : ''}.
              </p>
              {isDemo ? (
                <button type="button" className="btn btn-ghost btn-sm" onClick={restartDemo}>
                  Reset preview
                </button>
              ) : null}
            </section>
          </aside>
        </div>
      ) : null}

      {view === 'intro' && passed ? (
        <section className="card quiz-result is-passed">
          <div className="quiz-result-head">
            <span className="quiz-result-icon">
              <CheckIcon />
            </span>
            <div>
              <p className="eyebrow">Already complete</p>
              <h2>
                {quiz.bestScore !== null ? `${quiz.bestScore}%` : 'Knowledge Check passed'}
              </h2>
              <p className="muted">
                You passed this year&apos;s Knowledge Check. Continue with the annual health forms.
              </p>
            </div>
          </div>
          <div className="quiz-result-actions">
            <Link className="btn btn-primary" to="/forms">
              Continue to annual forms
            </Link>
            <Link className="btn btn-secondary" to="/">
              Back to dashboard
            </Link>
          </div>
        </section>
      ) : null}
    </div>
  );
}
