import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { api, ApiError } from '../lib/api';
import { useTraining } from '../lib/useTraining';
import type { FormDefinition } from '../lib/types';
import { ErrorBanner, PageHeader, Spinner, StatusPill } from '../components/ui';
import { FormsIcon, LockIcon, ShieldIcon } from '../components/icons';

const demoForms: FormDefinition[] = [
  {
    key: 'tb-screening',
    name: 'Annual TB Screening & Symptoms Evaluation',
    shortName: 'TB Screening',
    description: 'Symptom and exposure screening required each year.',
    sensitive: true,
    status: 'not_provisioned',
  },
  {
    key: 'tb-risk',
    name: 'Baseline TB Risk Assessment',
    shortName: 'TB Risk Assessment',
    description: 'Baseline risk questions reviewed annually.',
    sensitive: true,
    status: 'not_provisioned',
  },
  {
    key: 'health-statement',
    name: 'Employee Health Statement',
    shortName: 'Health Statement',
    description: 'Confirms fitness for safe duty and any work restrictions.',
    sensitive: true,
    status: 'not_provisioned',
  },
  {
    key: 'hep-b',
    name: 'Hepatitis B Vaccine Acknowledgment',
    shortName: 'Hepatitis B',
    description: 'Vaccination status, documentation, or decline acknowledgment.',
    sensitive: true,
    status: 'not_provisioned',
  },
  {
    key: 'acknowledgment',
    name: 'Annual Training Acknowledgment and Signature',
    shortName: 'Annual Acknowledgment',
    description: 'Confirms the six training topics and records your signature.',
    sensitive: false,
    status: 'not_provisioned',
  },
];

export function FormsPage() {
  const { isDemo } = useAuth();
  const { data, loading: trainingLoading } = useTraining();
  const [forms, setForms] = useState<FormDefinition[]>([]);
  const [note, setNote] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (isDemo) {
      setForms(demoForms);
      setNote(
        'Preview mode: form submission is disabled because the five SharePoint response lists have not been provisioned.',
      );
      setLoading(false);
      return () => {
        cancelled = true;
      };
    }

    api
      .forms()
      .then((result) => {
        if (cancelled) return;
        setForms(result.forms);
        setNote(result.note);
      })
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
  }, [isDemo]);

  if (trainingLoading || loading) return <Spinner label="Loading your forms checklist…" />;
  if (error) return <ErrorBanner message={error} />;

  const quizStep = data?.steps.find((step) => step.key === 'quiz');
  const unlocked = quizStep?.state === 'complete';

  return (
    <div className="stack-lg">
      <PageHeader
        eyebrow="Step 3 · Annual forms"
        title="Annual forms"
        description="Four health forms plus the annual training acknowledgment and signature."
      />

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
          <StatusPill tone="warning">Provisioning pending</StatusPill>
        </div>
        <p className="muted">{note}</p>
      </section>

      <div className="form-grid">
        {forms.map((form, index) => (
          <article key={form.key} className="form-card">
            <div className="form-card-top">
              <span className="form-number">{String(index + 1).padStart(2, '0')}</span>
              <FormsIcon />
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
              <StatusPill tone="neutral">Not available yet</StatusPill>
            </div>
            <button type="button" className="btn btn-secondary btn-block" disabled>
              Open form
            </button>
          </article>
        ))}
      </div>

      <section className="card card-soft">
        <h2>What happens when a form is submitted</h2>
        <p className="muted">
          The server validates every required and conditional field, stores the answers in the
          form&apos;s own typed SharePoint list, generates a PDF replica, saves it to your employee
          folder, and writes an audit event. A submitted response is immutable; a correction creates
          a new version.
        </p>
      </section>
    </div>
  );
}
