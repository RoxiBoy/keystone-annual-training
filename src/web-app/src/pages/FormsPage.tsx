import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { api, ApiError } from '../lib/api';
import { useTraining } from '../lib/useTraining';
import { buildDemoFormList, resetDemoForms } from '../lib/demoForms';
import { formatDateTime } from '../lib/format';
import type { FormDefinition, FormsResponse, FormStatus } from '../lib/types';
import { ErrorBanner, PageHeader, ProgressBar, Spinner, StatusPill } from '../components/ui';
import { AlertIcon, CheckIcon, FormsIcon, LockIcon, ShieldIcon } from '../components/icons';

const STATUS_COPY: Record<FormStatus, { label: string; tone: 'neutral' | 'success' | 'warning' | 'danger' | 'info' }> = {
  not_provisioned: { label: 'Not available yet', tone: 'neutral' },
  not_started: { label: 'Not started', tone: 'warning' },
  draft: { label: 'Draft saved', tone: 'info' },
  submitted: { label: 'Submitted', tone: 'success' },
  validated: { label: 'Validated', tone: 'success' },
  rejected: { label: 'Needs correction', tone: 'danger' },
  superseded: { label: 'Replaced', tone: 'neutral' },
};

function isComplete(status: FormStatus): boolean {
  return status === 'submitted' || status === 'validated';
}

function actionLabel(form: FormDefinition): string {
  if (!form.provisioned) return 'Not available yet';
  if (isComplete(form.status)) return 'View submission';
  if (form.status === 'draft') return 'Continue form';
  if (form.status === 'rejected') return 'Correct and resubmit';
  return 'Open form';
}

export function FormsPage() {
  const { isDemo } = useAuth();
  const { data, loading: trainingLoading } = useTraining();
  const [forms, setForms] = useState<FormsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (isDemo) {
      setForms(buildDemoFormList());
      return;
    }
    setForms(await api.forms());
  }, [isDemo]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    load()
      .catch((caught) => {
        if (!cancelled) {
          setError(caught instanceof ApiError ? caught.message : 'Unable to load the forms checklist.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [load]);

  useEffect(() => {
    if (!isDemo) return;
    const refresh = () => setForms(buildDemoFormList());
    window.addEventListener('keystone:progress', refresh);
    return () => window.removeEventListener('keystone:progress', refresh);
  }, [isDemo]);

  const healthForms = useMemo(
    () => forms?.forms.filter((form) => form.key !== 'acknowledgment') ?? [],
    [forms],
  );
  const acknowledgment = forms?.forms.find((form) => form.key === 'acknowledgment') ?? null;

  if (trainingLoading || loading) return <Spinner label="Loading your forms checklist…" />;
  if (error) return <ErrorBanner message={error} onRetry={() => void load()} />;
  if (!forms) return <ErrorBanner message="The forms checklist is unavailable." />;

  const quizStep = data?.steps.find((step) => step.key === 'quiz');
  const unlocked = forms.unlocked || quizStep?.state === 'complete';
  const healthSubmitted = healthForms.filter((form) => isComplete(form.status)).length;
  const acknowledgmentUnlocked = unlocked && forms.healthComplete;

  const renderCard = (form: FormDefinition, index: number) => {
    const copy = STATUS_COPY[form.status];
    const complete = isComplete(form.status);
    const gated = form.key === 'acknowledgment' ? !acknowledgmentUnlocked : !unlocked;
    const openable = unlocked && form.provisioned && (!gated || complete);

    return (
      <article key={form.key} className={`form-card${complete ? ' is-complete' : ''}`}>
        <div className="form-card-top">
          <span className="form-number">{String(index + 1).padStart(2, '0')}</span>
          {complete ? <CheckIcon /> : <FormsIcon />}
        </div>
        <h2>{form.shortName}</h2>
        <p className="muted">{form.description}</p>
        <div className="form-card-meta">
          {form.sensitive ? (
            <span className="sensitive-badge">
              <ShieldIcon /> Sensitive health data
            </span>
          ) : (
            <span className="pill pill-neutral">Attestation</span>
          )}
          <StatusPill tone={copy.tone}>{copy.label}</StatusPill>
        </div>
        {form.status === 'submitted' && form.submittedAt ? (
          <p className="form-card-note">Submitted {formatDateTime(form.submittedAt)}</p>
        ) : null}
        {form.reviewFlags.length > 0 ? (
          <p className="form-card-note form-card-flag">
            <AlertIcon /> Flagged for office review: {form.reviewFlags.join(', ')}
          </p>
        ) : null}
        {openable ? (
          <Link className="btn btn-secondary btn-block" to={`/forms/${form.key}`}>
            {actionLabel(form)}
          </Link>
        ) : (
          <button type="button" className="btn btn-secondary btn-block" disabled>
            {!form.provisioned
              ? 'Not available yet'
              : form.key === 'acknowledgment' && !acknowledgmentUnlocked
                ? 'Unlocks after the four health forms'
                : 'Unlocks after the Knowledge Check'}
          </button>
        )}
      </article>
    );
  };

  return (
    <div className="stack-lg">
      <PageHeader
        eyebrow="Step 3 · Annual forms"
        title="Annual forms"
        description="Four health forms plus the annual training acknowledgment and signature."
        actions={
          forms.allComplete ? (
            <StatusPill tone="success">All forms complete</StatusPill>
          ) : (
            <StatusPill tone="info">
              {healthSubmitted} of {healthForms.length} health forms
            </StatusPill>
          )
        }
      />

      {isDemo ? (
        <div className="banner banner-demo">
          <div>
            <strong>Preview mode</strong>
            <p>
              These sample forms never touch SharePoint. Answers are kept in this browser so you can
              try the full flow. Use “Reset preview” to clear them.
            </p>
          </div>
          <button type="button" className="btn btn-secondary btn-sm" onClick={resetDemoForms}>
            Reset preview
          </button>
        </div>
      ) : null}

      {forms.contentStatus === 'draft-pending-approval' ? (
        <div className="banner banner-warning">
          <div>
            <strong>Content pending approval</strong>
            <p>
              The form wording is a draft that management must approve before the live pilot. Answers
              are still validated and stored against this form version.
            </p>
          </div>
        </div>
      ) : null}

      {!unlocked ? (
        <section className="card locked-card">
          <span className="locked-icon">
            <LockIcon />
          </span>
          <div>
            <h2>Forms unlock after the Knowledge Check</h2>
            <p className="muted">
              Pass the Knowledge Check first. Then complete each form, sign the acknowledgment, and
              your certificate becomes available.
            </p>
            <Link className="btn btn-secondary" to="/quiz">
              Go to Knowledge Check
            </Link>
          </div>
        </section>
      ) : null}

      <section className="card">
        <div className="card-heading">
          <div>
            <p className="eyebrow">Packet</p>
            <h2>Required submissions</h2>
          </div>
          <StatusPill tone={forms.allComplete ? 'success' : forms.healthComplete ? 'info' : 'warning'}>
            {forms.allComplete
              ? 'Complete'
              : forms.healthComplete
                ? 'Acknowledgment remaining'
                : `${forms.provisionedCount} of ${forms.totalCount} available`}
          </StatusPill>
        </div>
        <ProgressBar
          value={(healthSubmitted / Math.max(1, healthForms.length)) * 100}
          label={`${healthSubmitted} of ${healthForms.length} health forms submitted`}
        />
        <p className="muted form-packet-note">{forms.note}</p>
      </section>

      <div className="form-grid">{healthForms.map((form, index) => renderCard(form, index))}</div>

      {acknowledgment ? (
        <section className="form-acknowledgment">
          <div className="form-acknowledgment-head">
            <div>
              <p className="eyebrow">Final step</p>
              <h2>{acknowledgment.name}</h2>
              <p className="muted">{acknowledgment.description}</p>
            </div>
            <StatusPill tone={STATUS_COPY[acknowledgment.status].tone}>
              {STATUS_COPY[acknowledgment.status].label}
            </StatusPill>
          </div>
          {isComplete(acknowledgment.status) && acknowledgment.submittedAt ? (
            <p className="muted">Signed {formatDateTime(acknowledgment.submittedAt)}</p>
          ) : null}
          {acknowledgmentUnlocked || isComplete(acknowledgment.status) ? (
            <Link className="btn btn-primary" to={`/forms/${acknowledgment.key}`}>
              {actionLabel(acknowledgment)}
            </Link>
          ) : (
            <button type="button" className="btn btn-primary" disabled>
              {unlocked
                ? 'Unlocks after the four health forms'
                : 'Unlocks after the Knowledge Check'}
            </button>
          )}
        </section>
      ) : null}

      <section className="card card-soft">
        <h2>What happens when a form is submitted</h2>
        <p className="muted">
          The server validates every required and conditional field, stores the answers in the
          form&apos;s own typed SharePoint list, and writes an audit event. A submitted response is
          immutable; a correction creates a new version. PDF replicas are added once the template is
          approved.
        </p>
      </section>
    </div>
  );
}
