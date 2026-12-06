import { useEffect, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ApiError, getRenewalContext, submitRenewal } from '../lib/api';
import type { RenewalContextResponse } from '../lib/types';

type RenewalType = 'employee' | 'consumer';

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('The file could not be read.'));
    reader.onload = () => {
      const result = String(reader.result || '');
      const base64 = result.includes(',') ? result.split(',').pop() || '' : result;
      resolve(base64);
    };
    reader.readAsDataURL(file);
  });
}

export function RenewalPage() {
  const [searchParams] = useSearchParams();
  const initialType = (searchParams.get('type') === 'consumer' ? 'consumer' : 'employee') as RenewalType;
  const initialId = (searchParams.get('id') || '').trim();
  const initialDoc = (searchParams.get('documentType') || '').trim();
  const initialRowId = (searchParams.get('rowId') || '').trim();
  const initialToken = (searchParams.get('token') || '').trim();

  const [type, setType] = useState<RenewalType>(initialType);
  const [id, setId] = useState(initialId);
  const [documentType, setDocumentType] = useState(initialDoc);
  const [rowId, setRowId] = useState(initialRowId);
  const [token] = useState(initialToken);

  const [lookupBusy, setLookupBusy] = useState(false);
  const [submitBusy, setSubmitBusy] = useState(false);
  const [context, setContext] = useState<RenewalContextResponse | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [submittedByName, setSubmittedByName] = useState('');
  const [submittedByEmail, setSubmittedByEmail] = useState('');
  const [issueDate, setIssueDate] = useState('');
  const [expirationDate, setExpirationDate] = useState('');
  const [notes, setNotes] = useState('');
  const [file, setFile] = useState<File | null>(null);

  const canLookup = id.trim().length > 0;

  async function doLookup(next?: { type?: RenewalType; id?: string; documentType?: string; rowId?: string }) {
    const lookupType = next?.type ?? type;
    const lookupId = (next?.id ?? id).trim();
    if (!lookupId) return;
    setLookupBusy(true);
    setLookupError(null);
    setSubmitError(null);
    setSuccess(null);
    try {
      const result = await getRenewalContext({
        type: lookupType,
        id: lookupId,
        documentType: (next?.documentType ?? documentType).trim() || undefined,
        rowId: (next?.rowId ?? rowId).trim() || undefined,
        token: token || undefined,
      });
      setContext(result);
      if (result.documentType) setDocumentType(result.documentType);
      if (result.context.rowId) setRowId(result.context.rowId);
      if (result.context.issueDate) setIssueDate(result.context.issueDate.slice(0, 10));
      if (result.context.expirationDate) setExpirationDate(result.context.expirationDate.slice(0, 10));
      // Pre-fill name/email for convenience (employee flow).
      if (lookupType === 'employee' && result.context.name && !submittedByName) setSubmittedByName(result.context.name);
      if (lookupType === 'employee' && result.context.email && !submittedByEmail) setSubmittedByEmail(result.context.email);
    } catch (caught) {
      setContext(null);
      setLookupError(caught instanceof ApiError ? caught.message : 'Could not find that record.');
    } finally {
      setLookupBusy(false);
    }
  }

  useEffect(() => {
    if (initialId) {
      void doLookup({ type: initialType, id: initialId, documentType: initialDoc, rowId: initialRowId });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!context) {
      setSubmitError('Look up the employee or consumer record first.');
      return;
    }
    if (!file) {
      setSubmitError('Please choose the renewed document file to upload.');
      return;
    }
    if (!submittedByName.trim()) {
      setSubmitError('Please enter your name.');
      return;
    }
    if (!documentType.trim()) {
      setSubmitError('Please select or enter the document type.');
      return;
    }

    setSubmitBusy(true);
    setSubmitError(null);
    setSuccess(null);
    try {
      const fileBase64 = await readFileAsBase64(file);
      const result = await submitRenewal({
        type,
        id: id.trim(),
        documentType: documentType.trim(),
        rowId: rowId.trim() || undefined,
        token: token || undefined,
        submittedByName: submittedByName.trim(),
        submittedByEmail: submittedByEmail.trim() || undefined,
        issueDate: issueDate || undefined,
        expirationDate: expirationDate || undefined,
        notes: notes.trim() || undefined,
        fileName: file.name,
        contentType: file.type || 'application/octet-stream',
        fileBase64,
      });
      setSuccess(result.message);
      setFile(null);
    } catch (caught) {
      setSubmitError(caught instanceof ApiError ? caught.message : 'The document could not be submitted.');
    } finally {
      setSubmitBusy(false);
    }
  }

  return (
    <div className="login-page">
      <section className="login-brand" aria-label="Document renewal">
        <div className="login-brand-top">
          <Link to="/renew" className="brand brand-inverse">
            <span className="brand-mark">K</span>
            <span className="brand-copy">
              <strong>Keystone</strong>
              <small>Home Care</small>
            </span>
          </Link>
          <p className="eyebrow eyebrow-inverse">Document Renewal</p>
          <h1>Renew an employee or consumer document.</h1>
          <p className="login-lede">
            Use this page when Keystone sends you a renewal link for an expiring document. Confirm the record,
            upload the renewed document, and provide the updated dates so the office can keep compliance records current.
          </p>
        </div>

        <div className="login-topics">
          <p className="login-topics-title">What you will need</p>
          <ol>
            <li>The employee or consumer ID from your renewal message.</li>
            <li>The renewed document file (PDF, JPG, PNG, HEIC, or HEIF).</li>
            <li>The new issue/completion date and expiration date, if available.</li>
          </ol>
        </div>

        <div className="login-trust">
          <p>
            Documents are saved to Keystone's SharePoint record for the selected employee or consumer. Do not upload unrelated personal files.
          </p>
        </div>
      </section>

      <section className="login-panel">
        <div className="login-card">
          <p className="eyebrow">Renewal submission</p>
          <h2>Find the record</h2>
          <p className="muted">Choose who the document belongs to, then look up the record before uploading.</p>

          {lookupError ? (
            <div className="banner banner-warning" role="status">
              <div><strong>Record not found</strong><p>{lookupError}</p></div>
            </div>
          ) : null}
          {submitError ? (
            <div className="banner banner-warning" role="status">
              <div><strong>Could not submit</strong><p>{submitError}</p></div>
            </div>
          ) : null}
          {success ? (
            <div className="banner banner-success" role="status">
              <div><strong>Submitted</strong><p>{success}</p></div>
            </div>
          ) : null}

          <div className="login-form" style={{ marginBottom: 16 }}>
            <label className="field">
              <span className="label">Record type</span>
              <select className="input" value={type} onChange={(e) => { setType(e.target.value as RenewalType); setContext(null); }}>
                <option value="employee">Employee</option>
                <option value="consumer">Consumer</option>
              </select>
            </label>

            <label className="field">
              <span className="label">{type === 'employee' ? 'Employee ID' : 'Consumer ID'}</span>
              <input className="input" value={id} onChange={(e) => setId(e.target.value)} placeholder={type === 'employee' ? 'E001' : 'Consumer ID'} />
            </label>

            <label className="field">
              <span className="label">Document type (optional for lookup)</span>
              <input className="input" value={documentType} onChange={(e) => setDocumentType(e.target.value)} placeholder="e.g. PA Child Abuse Clearance" />
            </label>

            <button type="button" className="button button-primary" disabled={!canLookup || lookupBusy} onClick={() => void doLookup()}>
              {lookupBusy ? 'Looking up...' : 'Look up record'}
            </button>
          </div>

          {context ? (
            <form onSubmit={handleSubmit} className="login-form">
              <div className="banner" role="status" style={{ marginBottom: 8 }}>
                <div>
                  <strong>{context.context.name || context.context.id}</strong>
                  <p>
                    {type === 'employee' ? 'Employee' : 'Consumer'} ID: {context.context.id}
                    {context.context.status ? ` • Status: ${context.context.status}` : ''}
                    {context.context.documentStatus ? ` • Document status: ${context.context.documentStatus}` : ''}
                  </p>
                  <p className="muted" style={{ marginTop: 6 }}>{context.saveLocation.note}</p>
                </div>
              </div>

              {context.matches && context.matches.length > 1 ? (
                <label className="field">
                  <span className="label">Matching compliance record</span>
                  <select className="input" value={rowId} onChange={(e) => {
                    const next = e.target.value;
                    setRowId(next);
                    const match = context.matches?.find((m) => m.rowId === next);
                    if (match?.documentType) setDocumentType(match.documentType);
                    if (match?.issueDate) setIssueDate(match.issueDate.slice(0, 10));
                    if (match?.expirationDate) setExpirationDate(match.expirationDate.slice(0, 10));
                  }}>
                    {context.matches.map((m) => (
                      <option key={m.rowId || m.documentType} value={m.rowId || ''}>
                        {m.documentType || 'Document'}{m.expirationDate ? ` (expires ${m.expirationDate.slice(0, 10)})` : ''}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}

              <label className="field">
                <span className="label">Document type</span>
                {type === 'employee' && context.documentTypes?.length ? (
                  <select className="input" value={documentType} onChange={(e) => setDocumentType(e.target.value)} required>
                    <option value="">Select a document type</option>
                    {context.documentTypes.map((dt) => <option key={dt} value={dt}>{dt}</option>)}
                  </select>
                ) : (
                  <input className="input" value={documentType} onChange={(e) => setDocumentType(e.target.value)} placeholder="Document type" required />
                )}
              </label>

              <label className="field">
                <span className="label">Your name</span>
                <input className="input" value={submittedByName} onChange={(e) => setSubmittedByName(e.target.value)} placeholder="Full name" required />
              </label>

              <label className="field">
                <span className="label">Your email (optional)</span>
                <input className="input" type="email" value={submittedByEmail} onChange={(e) => setSubmittedByEmail(e.target.value)} placeholder="name@example.com" />
              </label>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <label className="field">
                  <span className="label">Issue / completion date</span>
                  <input className="input" type="date" value={issueDate} onChange={(e) => setIssueDate(e.target.value)} />
                </label>
                <label className="field">
                  <span className="label">New expiration date</span>
                  <input className="input" type="date" value={expirationDate} onChange={(e) => setExpirationDate(e.target.value)} />
                </label>
              </div>

              <label className="field">
                <span className="label">Renewed document file</span>
                <input className="input" type="file" accept=".pdf,.jpg,.jpeg,.png,.heic,.heif,application/pdf,image/jpeg,image/png,image/heic,image/heif" onChange={(e) => setFile(e.target.files?.[0] || null)} required />
                <span className="muted">Accepted: PDF, JPG, PNG, HEIC, HEIF. Max 10 MB.</span>
              </label>

              <label className="field">
                <span className="label">Notes (optional)</span>
                <textarea className="input" value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} placeholder="Any details the office should know" />
              </label>

              <button type="submit" className="button button-primary" disabled={submitBusy}>
                {submitBusy ? 'Uploading...' : 'Submit renewed document'}
              </button>
            </form>
          ) : null}

          <p className="muted" style={{ marginTop: 16 }}>
            Need the annual training portal instead? <Link to="/login">Go to employee sign in</Link>.
          </p>
        </div>
      </section>
    </div>
  );
}
