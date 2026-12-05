import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useTraining } from '../lib/useTraining';
import { daysUntil, formatDate, stepPath } from '../lib/format';
import { ErrorBanner, Spinner, StatusPill, StepList } from '../components/ui';
import { ArrowRightIcon, CheckIcon, ShieldIcon } from '../components/icons';

const statusTone = (status: string) => {
  const normalized = status.toLowerCase();
  if (normalized === 'complete') return 'success' as const;
  if (normalized.includes('fail') || normalized.includes('retake')) return 'danger' as const;
  if (normalized.includes('progress') || normalized.includes('pending')) return 'warning' as const;
  return 'info' as const;
};

export function DashboardPage() {
  const { employee, year, isDemo } = useAuth();
  const { data, loading, error, reload } = useTraining();

  if (loading && !data) return <Spinner label="Loading your training record…" />;
  if (error && !data) return <ErrorBanner message={error} onRetry={() => void reload()} />;
  if (!data) return null;

  const completed = data.steps.filter((step) => step.state === 'complete').length;
  const percent = Math.round((completed / data.steps.length) * 100);
  const nextStep = data.steps.find((step) => step.state !== 'complete');
  const dueIn = daysUntil(data.dueDate);
  // The roster stores names as "Last First", so greet with the full stored name
  // rather than guessing which token is the first name.
  const displayName = employee?.fullName ?? data.employee.fullName;

  return (
    <div className="stack-lg">
      <section className="hero-card">
        <div className="hero-copy">
          <p className="eyebrow">Annual training {year}</p>
          <h1>Welcome back, {displayName}.</h1>
          <p className="hero-lede">
            {data.assigned
              ? 'Your training plan is ready. Complete each step in order — your progress is saved as you go.'
              : 'Your training record has not been created for this year yet. The Keystone office can assign it when the year opens.'}
          </p>

          <div className="hero-actions">
            {nextStep ? (
              <Link className="btn btn-primary" to={stepPath(nextStep.key)}>
                {nextStep.state === 'in_progress' ? 'Continue training' : 'Start next step'}
                <ArrowRightIcon />
              </Link>
            ) : (
              <span className="pill pill-success">
                <CheckIcon /> All steps complete
              </span>
            )}
            <Link className="btn btn-secondary" to="/videos">
              Browse videos
            </Link>
          </div>

          <div className="hero-meta">
            <StatusPill tone={statusTone(data.status)}>{data.status}</StatusPill>
            {data.dueDate ? (
              <span className="hero-meta-item">
                Due {formatDate(data.dueDate)}
                {dueIn !== null ? ` · ${dueIn >= 0 ? `${dueIn} days left` : `${Math.abs(dueIn)} days overdue`}` : ''}
              </span>
            ) : (
              <span className="hero-meta-item">Due date not assigned yet</span>
            )}
          </div>
        </div>

        <div className="hero-progress" aria-label={`${percent}% of steps complete`}>
          <div
            className="progress-ring"
            style={{ background: `conic-gradient(var(--brand) ${percent * 3.6}deg, var(--brand-soft) 0deg)` }}
          >
            <span>{percent}%</span>
          </div>
          <p>
            <strong>
              {completed} of {data.steps.length}
            </strong>
            <span>steps complete</span>
          </p>
        </div>
      </section>

      <div className="dashboard-grid">
        <section className="card">
          <div className="card-heading">
            <div>
              <p className="eyebrow">Your path</p>
              <h2>Training steps</h2>
            </div>
            {data.quizScore !== null ? <StatusPill tone="info">Quiz {data.quizScore}%</StatusPill> : null}
          </div>
          <StepList steps={data.steps} />
        </section>

        <aside className="stack">
          <section className="card">
            <div className="card-heading">
              <div>
                <p className="eyebrow">At a glance</p>
                <h2>Assignment</h2>
              </div>
            </div>
            <dl className="detail-list">
              <div>
                <dt>Employee</dt>
                <dd>{data.employee.fullName}</dd>
              </div>
              <div>
                <dt>Employee ID</dt>
                <dd>{data.employee.employeeId}</dd>
              </div>
              <div>
                <dt>Status</dt>
                <dd>{data.status}</dd>
              </div>
              <div>
                <dt>Assigned</dt>
                <dd>{formatDate(data.assignedDate)}</dd>
              </div>
              <div>
                <dt>Due</dt>
                <dd>{formatDate(data.dueDate)}</dd>
              </div>
            </dl>
          </section>

          <section className="card card-soft">
            <div className="icon-heading">
              <ShieldIcon />
              <h2>Need help?</h2>
            </div>
            <p className="muted">
              If you lost your access code, cannot play a video, or need more time, contact the
              Keystone office. Office staff can read your current code and help you resume.
            </p>
            <Link className="text-link" to="/help">
              Read the employee help page <ArrowRightIcon />
            </Link>
          </section>

          {isDemo ? (
            <section className="card card-soft">
              <h2>Preview tip</h2>
              <p className="muted">
                Open <Link to="/videos">Training videos</Link> and watch a sample module. At 90%
                watched, the module is marked complete in this browser and the dashboard updates.
              </p>
            </section>
          ) : null}
        </aside>
      </div>
    </div>
  );
}
