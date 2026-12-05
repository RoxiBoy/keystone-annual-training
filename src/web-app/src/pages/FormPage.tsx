import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { api, ApiError } from '../lib/api';
import {
  getDemoFormDetail,
  saveDemoFormDraft,
  submitDemoForm,
} from '../lib/demoForms';
import { formatDate, formatDateTime } from '../lib/format';
import {
  isFieldRequired,
  validateFormAnswers,
  visibleFields,
} from '../lib/formLogic';
import type {
  FormAnswers,
  FormDetailResponse,
  FormFieldDefinition,
} from '../lib/types';
import { ErrorBanner, PageHeader, Spinner, StatusPill } from '../components/ui';
import { AlertIcon, CheckIcon, FormsIcon, LockIcon, ShieldIcon } from '../components/icons';

type SaveState = 'idle' | 'saving' | 'saved' | 'error';

const STATUS_COPY: Record<
  FormDetailResponse['status'],
  { label: string; tone: 'neutral' | 'success' | 'warning' | 'danger' | 'info' }
> = {
  not_provisioned: { label: 'Not available yet', tone: 'neutral' },
  not_started: { label: 'Not started', tone: 'warning' },
  draft: { label: 'Draft saved', tone: 'info' },
  submitted: { label: 'Submitted', tone: 'success' },
  validated: { label: 'Validated', tone: 'success' },
  rejected: { label: 'Needs correction', tone: 'danger' },
  superseded: { label: 'Replaced', tone: 'neutral' },
};

function messageOf(caught: unknown, fallback: string): string {
  if (caught instanceof ApiError) return caught.message;
  if (caught instanceof Error && caught.message) return caught.message;
  return fallback;
}

function serverFieldErrors(caught: unknown): Record<string, string> {
  if (!(caught instanceof ApiError)) return {};
  const details = caught.details;
  if (!details || typeof details !== 'object') return {};
  const fields = (details as { fields?: unknown }).fields;
  if (!fields || typeof fields !== 'object') return {};
  const result: Record<string, string> = {};
  for (const [key, value] of Object.entries(fields as Record<string, unknown>)) {
    if (typeof value === 'string') result[key] = value;
  }
  return result;
}

function answerText(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value.length > 0 ? value.join(', ') : '—';
  return value && value.trim() ? value : '—';
}

export function FormPage() {
  const { key = '' } = useParams<{ key: string }>();
  const { isDemo } = useAuth();

  const [detail, setDetail] = useState<FormDetailResponse | null>(null);
  const [answers, setAnswers] = useState<FormAnswers>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [justSubmitted, setJustSubmitted] = useState(false);

  const saveTimer = useRef<number | undefined>(undefined);
  const lastSaved = useRef<string>('');
  const formTop = useRef<HTMLDivElement | null>(null);

  const load = useCallback(async () => {
    if (!key) throw new Error('No form was selected.');
    const result = isDemo ? getDemoFormDetail(key) : await api.form(key);
    setDetail(result);
    setAnswers(result.answers);
    lastSaved.current = JSON.stringify(result.answers);
    setErrors({});
    setSaveState('idle');
  }, [isDemo, key]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setJustSubmitted(false);
    load()
      .catch((caught) => {
        if (!cancelled) setError(messageOf(caught, 'That annual form could not be loaded.'));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
      window.clearTimeout(saveTimer.current);
    };
  }, [load]);

  const editable = Boolean(detail && detail.unlocked && detail.provisioned && !detail.readOnly);
  const visible = useMemo(
    () => (detail ? visibleFields(detail.form.fields, answers) : []),
    [detail, answers],
  );

  // Debounced draft autosave. The server still validates on submit.
  useEffect(() => {
    if (!detail || !editable || submitting) return;
    if (Object.keys(answers).length === 0) return;
    const serialized = JSON.stringify(answers);
    if (serialized === lastSaved.current) return;

    window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => {
      setSaveState('saving');
      const save = isDemo
        ? Promise.resolve(saveDemoFormDraft(key, answers))
        : api.saveFormDraft(key, answers);
      save
        .then(() => {
          lastSaved.current = serialized;
          setSaveState('saved');
        })
        .catch(() => setSaveState('error'));
    }, 900);

    return () => window.clearTimeout(saveTimer.current);
  }, [answers, detail, editable, isDemo, key, submitting]);

  const setAnswer = (fieldKey: string, value: string | string[]) => {
    setAnswers((previous) => ({ ...previous, [fieldKey]: value }));
    setErrors((previous) => {
      if (!previous[fieldKey]) return previous;
      const next = { ...previous };
      delete next[fieldKey];
      return next;
    });
    setSubmitError(null);
  };

  const toggleMulti = (fieldKey: string, value: string, checked: boolean) => {
    const current = answers[fieldKey];
    const list = Array.isArray(current) ? [...current] : [];
    const next = checked ? [...list.filter((entry) => entry !== value), value] : list.filter((entry) => entry !== value);
    setAnswer(fieldKey, next);
  };

  const submit = async () => {
    if (!detail) return;
    const clientErrors = validateFormAnswers(detail.form.fields, answers);
    if (Object.keys(clientErrors).length > 0) {
      setErrors(clientErrors);
      setSubmitError(
        `Please complete ${Object.keys(clientErrors).length} highlighted ${
          Object.keys(clientErrors).length === 1 ? 'field' : 'fields'
        } before submitting.`,
      );
      formTop.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }

    setSubmitting(true);
    setSubmitError(null);
    window.clearTimeout(saveTimer.current);

    try {
      if (isDemo) {
        submitDemoForm(key, answers);
      } else {
        await api.submitForm(key, answers);
      }
      setJustSubmitted(true);
      await load();
    } catch (caught) {
      const fields = serverFieldErrors(caught);
      if (Object.keys(fields).length > 0) setErrors(fields);
      setSubmitError(messageOf(caught, 'This form could not be submitted. Please try again.'));
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) return <Spinner label="Opening your annual form…" />;
  if (error) return <ErrorBanner message={error} onRetry={() => void load()} />;
  if (!detail) return <ErrorBanner message="That annual form could not be found." />;

  const { form } = detail;
  const status = STATUS_COPY[detail.status];
  const today = new Date().toISOString().slice(0, 10);

  const renderControl = (field: FormFieldDefinition) => {
    const value = answers[field.key];
    const disabled = !editable;
    const describedBy = errors[field.key] ? `${field.key}-error` : undefined;

    if (field.type === 'yesno') {
      return (
        <div className="form-yesno" role="radiogroup" aria-label={field.label}>
          {['Yes', 'No'].map((option) => {
            const selected = value === option;
            return (
              <label
                key={option}
                className={`form-yesno-option${selected ? ' is-selected' : ''}`}
              >
                <input
                  type="radio"
                  name={field.key}
                  value={option}
                  checked={selected}
                  disabled={disabled}
                  onChange={() => setAnswer(field.key, option)}
                />
                <span>{option}</span>
              </label>
            );
          })}
        </div>
      );
    }

    if (field.type === 'multichoice') {
      const selected = Array.isArray(value) ? value : [];
      return (
        <div className="form-checkboxes" role="group" aria-label={field.label}>
          {field.options.map((option) => (
            <label key={option.value} className="form-checkbox">
              <input
                type="checkbox"
                value={option.value}
                checked={selected.includes(option.value)}
                disabled={disabled}
                onChange={(event) => toggleMulti(field.key, option.value, event.target.checked)}
              />
              <span>{option.label}</span>
            </label>
          ))}
        </div>
      );
    }

    if (field.type === 'choice') {
      return (
        <select
          id={field.key}
          className={`input${errors[field.key] ? ' input-error' : ''}`}
          value={typeof value === 'string' ? value : ''}
          disabled={disabled}
          aria-describedby={describedBy}
          onChange={(event) => setAnswer(field.key, event.target.value)}
        >
          <option value="">Select an answer…</option>
          {field.options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      );
    }

    if (field.type === 'textarea') {
      return (
        <textarea
          id={field.key}
          className={`input form-textarea${errors[field.key] ? ' input-error' : ''}`}
          value={typeof value === 'string' ? value : ''}
          disabled={disabled}
          maxLength={field.maxLength ?? 2000}
          rows={4}
          aria-describedby={describedBy}
          onChange={(event) => setAnswer(field.key, event.target.value)}
        />
      );
    }

    return (
      <input
        id={field.key}
        type={field.type === 'date' ? 'date' : 'text'}
        className={`input${field.type === 'signature' ? ' form-signature-input' : ''}${
          errors[field.key] ? ' input-error' : ''
        }`}
        value={typeof value === 'string' ? value : ''}
        disabled={disabled}
        max={field.type === 'date' ? today : undefined}
        maxLength={field.type === 'date' ? undefined : field.maxLength ?? 200}
        aria-describedby={describedBy}
        autoComplete={field.type === 'signature' ? 'name' : 'off'}
        onChange={(event) => setAnswer(field.key, event.target.value)}
      />
    );
  };

  return (
    <div className="stack-lg" ref={formTop}>
      <PageHeader
        eyebrow={form.sensitive ? 'Sensitive health information' : 'Annual attestation'}
        title={form.name}
        description={form.description}
        actions={<StatusPill tone={status.tone}>{status.label}</StatusPill>}
      />

      <div className="form-page-actions">
        <Link className="text-link" to="/forms">
          ← Back to forms
        </Link>
        {form.sensitive ? (
          <span className="sensitive-badge">
            <ShieldIcon /> Keep this information private
          </span>
        ) : null}
      </div>

      {isDemo ? (
        <div className="banner banner-demo">
          <div>
            <strong>Preview mode</strong>
            <p>This sample form stays in your browser and never touches SharePoint.</p>
          </div>
        </div>
      ) : null}

      {form.contentStatus === 'draft-pending-approval' ? (
        <div className="banner banner-warning">
          <div>
            <strong>Content pending approval</strong>
            <p>
              The wording below is a draft pending management approval. Answers are recorded against
              this form version.
            </p>
          </div>
        </div>
      ) : null}

      {!detail.provisioned ? (
        <section className="card locked-card">
          <span className="locked-icon">
            <LockIcon />
          </span>
          <div>
            <h2>This form is not available yet</h2>
            <p className="muted">{detail.note ?? 'Please contact the Keystone office.'}</p>
          </div>
        </section>
      ) : null}

      {detail.provisioned && !detail.unlocked && !detail.readOnly ? (
        <section className="card locked-card">
          <span className="locked-icon">
            <LockIcon />
          </span>
          <div>
            <h2>
              {detail.quizPassed
                ? 'Complete the four health forms first'
                : 'Forms unlock after the Knowledge Check'}
            </h2>
            <p className="muted">
              {detail.quizPassed
                ? 'The annual acknowledgment is the final step. Submit the four health forms, then sign here.'
                : 'Pass the Knowledge Check before completing the annual forms.'}
            </p>
            <Link className="btn btn-secondary" to={detail.quizPassed ? '/forms' : '/quiz'}>
              {detail.quizPassed ? 'Back to forms' : 'Go to Knowledge Check'}
            </Link>
          </div>
        </section>
      ) : null}

      {justSubmitted ? (
        <div className="banner banner-success">
          <div>
            <strong>Form submitted</strong>
            <p>
              Your response was recorded. Submitted forms are locked; contact the Keystone office if a
              correction is needed.
            </p>
          </div>
          <Link className="btn btn-secondary btn-sm" to="/forms">
            Back to forms
          </Link>
        </div>
      ) : null}

      {detail.reviewFlags.length > 0 ? (
        <div className="banner banner-warning">
          <div>
            <strong>Office review needed</strong>
            <p>
              This submission was flagged for review: {detail.reviewFlags.join(', ')}. You do not need
              to resubmit unless the office asks you to.
            </p>
          </div>
        </div>
      ) : null}

      {detail.rejectionReason ? (
        <div className="banner banner-danger">
          <div>
            <strong>Correction requested</strong>
            <p>{detail.rejectionReason}</p>
          </div>
        </div>
      ) : null}

      {submitError ? (
        <div className="banner banner-danger" role="alert">
          <div>
            <strong>Check your answers</strong>
            <p>{submitError}</p>
          </div>
        </div>
      ) : null}

      {detail.readOnly ? (
        <section className="card">
          <div className="card-heading">
            <div>
              <p className="eyebrow">Submitted</p>
              <h2>Your recorded answers</h2>
            </div>
            {detail.record ? (
              <StatusPill tone="success">
                {detail.record.submittedAt ? formatDateTime(detail.record.submittedAt) : 'Submitted'}
              </StatusPill>
            ) : null}
          </div>

          <dl className="form-readonly-list">
            {visible
              .filter((field) => field.key !== 'signatureName' && field.key !== 'signatureDate')
              .map((field) => (
                <div key={field.key}>
                  <dt>{field.label}</dt>
                  <dd>
                    {field.type === 'date'
                      ? formatDate(
                          typeof answers[field.key] === 'string'
                            ? (answers[field.key] as string)
                            : null,
                        )
                      : answerText(answers[field.key])}
                  </dd>
                </div>
              ))}
          </dl>

          {detail.record ? (
            <div className="form-signature-block">
              <div>
                <span className="eyebrow">Signature</span>
                <strong>{detail.record.signatureName ?? '—'}</strong>
              </div>
              <div>
                <span className="eyebrow">Date</span>
                <strong>{formatDate(detail.record.signatureDate)}</strong>
              </div>
            </div>
          ) : null}
        </section>
      ) : detail.provisioned ? (
        <section className="card form-paper">
          <div className="form-paper-head">
            <span className="form-paper-icon">
              <FormsIcon />
            </span>
            <div>
              <h2>{form.shortName}</h2>
              <p className="muted">
                Version {form.version}. Fields marked with an asterisk are required.
              </p>
            </div>
            <span className={`quiz-save quiz-save-${saveState}`}>
              {saveState === 'saving'
                ? 'Saving…'
                : saveState === 'saved'
                  ? 'Draft saved'
                  : saveState === 'error'
                    ? 'Not saved'
                    : 'Autosave on'}
            </span>
          </div>

          <div className="form-fields">
            {visible.map((field) => {
              const required = isFieldRequired(field, answers);
              return (
                <div
                  key={field.key}
                  className={`form-field${field.type === 'textarea' ? ' form-field-wide' : ''}`}
                >
                  <label
                    className="label"
                    htmlFor={
                      field.type === 'yesno' || field.type === 'multichoice'
                        ? undefined
                        : field.key
                    }
                  >
                    {field.label}
                    {required ? <span className="form-required"> *</span> : null}
                  </label>
                  {field.help ? <p className="form-help">{field.help}</p> : null}
                  {renderControl(field)}
                  {field.mustEqual === 'Yes' && field.type === 'yesno' ? (
                    <p className="form-help">This topic must be acknowledged with Yes.</p>
                  ) : null}
                  {errors[field.key] ? (
                    <p className="form-error" id={`${field.key}-error`}>
                      <AlertIcon /> {errors[field.key]}
                    </p>
                  ) : null}
                </div>
              );
            })}
          </div>

          <div className="form-submit">
            <div>
              <p className="muted">
                Submitting locks this form. Check your answers before you continue.
              </p>
            </div>
            <div className="form-submit-actions">
              <Link className="btn btn-secondary" to="/forms">
                Cancel
              </Link>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => void submit()}
                disabled={submitting || !editable}
              >
                {submitting ? 'Submitting…' : 'Submit form'}
              </button>
            </div>
          </div>
        </section>
      ) : null}

      {detail.readOnly ? (
        <div className="form-page-actions">
          <Link className="btn btn-secondary" to="/forms">
            Back to forms
          </Link>
          {detail.healthComplete && detail.acknowledgmentComplete ? (
            <Link className="btn btn-primary" to="/certificate">
              Check certificate eligibility
            </Link>
          ) : null}
        </div>
      ) : null}

      {detail.readOnly && detail.record?.contentHash ? (
        <p className="form-hash">
          <CheckIcon /> Record fingerprint {detail.record.contentHash.slice(0, 12)}…
        </p>
      ) : null}
    </div>
  );
}
