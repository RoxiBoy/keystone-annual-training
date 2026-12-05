import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { stepPath } from '../lib/format';
import type { StepState, TrainingStep } from '../lib/types';
import { ArrowRightIcon, CheckIcon, LockIcon } from './icons';

export function StatusPill({
  tone = 'neutral',
  children,
}: {
  tone?: 'neutral' | 'success' | 'warning' | 'danger' | 'info';
  children: ReactNode;
}) {
  return <span className={`pill pill-${tone}`}>{children}</span>;
}

export function ProgressBar({ value, label }: { value: number; label?: string }) {
  const clamped = Math.max(0, Math.min(100, Math.round(value)));
  return (
    <div className="progress-block">
      {label ? (
        <div className="progress-label">
          <span>{label}</span>
          <span>{clamped}%</span>
        </div>
      ) : null}
      <div className="progress" role="progressbar" aria-valuenow={clamped} aria-valuemin={0} aria-valuemax={100}>
        <div className="progress-bar" style={{ width: `${clamped}%` }} />
      </div>
    </div>
  );
}

export function Spinner({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="spinner-wrap" role="status">
      <span className="spinner" />
      <span>{label}</span>
    </div>
  );
}

export function ErrorBanner({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="banner banner-danger" role="alert">
      <div>
        <strong>Something needs attention</strong>
        <p>{message}</p>
      </div>
      {onRetry ? (
        <button type="button" className="btn btn-secondary btn-sm" onClick={onRetry}>
          Try again
        </button>
      ) : null}
    </div>
  );
}

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <header className="page-header">
      <div>
        {eyebrow ? <p className="eyebrow">{eyebrow}</p> : null}
        <h1>{title}</h1>
        {description ? <p className="page-description">{description}</p> : null}
      </div>
      {actions ? <div className="page-actions">{actions}</div> : null}
    </header>
  );
}

export function StatCard({
  label,
  value,
  hint,
  tone = 'neutral',
}: {
  label: string;
  value: ReactNode;
  hint?: string;
  tone?: 'neutral' | 'success' | 'warning' | 'danger' | 'info';
}) {
  return (
    <div className={`stat-card stat-${tone}`}>
      <span className="stat-label">{label}</span>
      <strong className="stat-value">{value}</strong>
      {hint ? <span className="stat-hint">{hint}</span> : null}
    </div>
  );
}

const stateLabel: Record<StepState, string> = {
  complete: 'Complete',
  in_progress: 'In progress',
  available: 'Ready',
  locked: 'Locked',
  not_started: 'Not started',
};

const stateTone: Record<StepState, 'success' | 'info' | 'warning' | 'neutral'> = {
  complete: 'success',
  in_progress: 'info',
  available: 'warning',
  locked: 'neutral',
  not_started: 'neutral',
};

export function StepList({ steps }: { steps: TrainingStep[] }) {
  return (
    <ol className="steps">
      {steps.map((step, index) => {
        const isLink = step.state !== 'locked';
        const content = (
          <>
            <span className={`step-marker step-${step.state}`}>
              {step.state === 'complete' ? <CheckIcon /> : step.state === 'locked' ? <LockIcon /> : index + 1}
            </span>
            <span className="step-copy">
              <span className="step-title">{step.label}</span>
              <span className="step-detail">{step.detail}</span>
            </span>
            <span className="step-side">
              <StatusPill tone={stateTone[step.state]}>{stateLabel[step.state]}</StatusPill>
              {isLink ? <ArrowRightIcon className="step-arrow" /> : null}
            </span>
          </>
        );

        return (
          <li key={step.key} className={`step-row ${step.state === 'locked' ? 'is-locked' : ''}`}>
            {isLink ? (
              <Link to={stepPath(step.key)} className="step-link">
                {content}
              </Link>
            ) : (
              <div className="step-link">{content}</div>
            )}
          </li>
        );
      })}
    </ol>
  );
}

export function EmptyState({
  title,
  children,
  action,
}: {
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="empty-state">
      <h2>{title}</h2>
      {children ? <p>{children}</p> : null}
      {action}
    </div>
  );
}
