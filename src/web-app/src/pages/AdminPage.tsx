import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { api, ApiError } from '../lib/api';
import type {
  AccessCodeRecord,
  AdminAccount,
  AdminDashboard,
  AdminEmployee,
  AdminFormRecord,
  AdminRole,
  AdminSessionUser,
  QuizQuestion,
  ReadinessReport,
  TrackerRecord,
  TrainingVideo,
} from '../lib/types';
import { formatBytes, formatDate } from '../lib/format';
import { ErrorBanner, PageHeader, Spinner, StatCard, StatusPill } from '../components/ui';

type Tab =
  | 'overview'
  | 'employees'
  | 'codes'
  | 'forms'
  | 'email'
  | 'videos'
  | 'tracker'
  | 'readiness'
  | 'quiz'
  | 'admins';

const BASE_TABS: Array<{ id: Tab; label: string }> = [
  { id: 'overview', label: 'Overview' },
  { id: 'employees', label: 'Employees' },
  { id: 'codes', label: 'Access codes' },
  { id: 'forms', label: 'Forms' },
  { id: 'email', label: 'Email' },
  { id: 'videos', label: 'Videos' },
  { id: 'tracker', label: 'Tracker' },
  { id: 'readiness', label: 'Readiness' },
  { id: 'quiz', label: 'Quiz bank' },
];

const ROLE_OPTIONS: AdminRole[] = ['Training Admin', 'Supervisor', 'IT Admin'];

function errorText(caught: unknown): string {
  if (caught instanceof ApiError) return caught.message;
  return caught instanceof Error ? caught.message : 'Request failed.';
}

function toneForStatus(status: string) {
  const normalized = status.toLowerCase();
  if (normalized === 'validated' || normalized === 'active' || normalized === 'used') return 'success';
  if (normalized === 'rejected' || normalized === 'revoked') return 'danger';
  if (normalized === 'submitted' || normalized === 'draft') return 'warning';
  return 'neutral';
}

export function AdminPage() {
  const { isDemo } = useAuth();
  const [session, setSession] = useState<AdminSessionUser | null>(null);
  const [authLoading, setAuthLoading] = useState(!isDemo);
  const [authError, setAuthError] = useState<string | null>(null);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loginBusy, setLoginBusy] = useState(false);

  const [tab, setTab] = useState<Tab>('overview');
  const [dashboard, setDashboard] = useState<AdminDashboard | null>(null);
  const [employees, setEmployees] = useState<AdminEmployee[]>([]);
  const [videos, setVideos] = useState<TrainingVideo[]>([]);
  const [tracker, setTracker] = useState<TrackerRecord[]>([]);
  const [readiness, setReadiness] = useState<ReadinessReport | null>(null);
  const [questions, setQuestions] = useState<QuizQuestion[]>([]);
  const [quizVersion, setQuizVersion] = useState<string | null>(null);
  const [forms, setForms] = useState<AdminFormRecord[]>([]);
  const [codes, setCodes] = useState<AccessCodeRecord[]>([]);
  const [admins, setAdmins] = useState<AdminAccount[]>([]);
  const [adminsProvisioned, setAdminsProvisioned] = useState(true);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [testEmail, setTestEmail] = useState('');

  const [newAdmin, setNewAdmin] = useState({
    username: '',
    password: '',
    displayName: '',
    email: '',
    role: 'Training Admin' as AdminRole,
  });

  const tabs = useMemo(
    () =>
      session?.role === 'IT Admin'
        ? [...BASE_TABS, { id: 'admins' as Tab, label: 'Administrators' }]
        : BASE_TABS,
    [session?.role],
  );

  useEffect(() => {
    if (isDemo) {
      setAuthLoading(false);
      return;
    }
    let cancelled = false;
    api
      .adminMe()
      .then((result) => {
        if (!cancelled) setSession(result.admin);
      })
      .catch((caught: unknown) => {
        if (cancelled) return;
        if (!(caught instanceof ApiError) || caught.status !== 401) {
          setAuthError(errorText(caught));
        }
      })
      .finally(() => {
        if (!cancelled) setAuthLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isDemo]);

  const load = useCallback(async () => {
    if (isDemo || !session) return;
    setLoading(true);
    setError(null);

    const requests: Array<Promise<unknown>> = [
      api.adminDashboard(),
      api.adminEmployees(),
      api.adminVideos(),
      api.adminReadiness(),
      api.adminTracker(),
      api.adminQuiz(),
      api.adminForms(),
      api.adminAccessCodes(),
    ];
    if (session.role === 'IT Admin') requests.push(api.adminAdmins());

    const results = await Promise.allSettled(requests);
    const [
      dashboardResult,
      employeesResult,
      videosResult,
      readinessResult,
      trackerResult,
      quizResult,
      formsResult,
      codesResult,
      adminsResult,
    ] = results;

    if (dashboardResult?.status === 'fulfilled') setDashboard(dashboardResult.value as AdminDashboard);
    if (employeesResult?.status === 'fulfilled') {
      setEmployees((employeesResult.value as { employees: AdminEmployee[] }).employees);
    }
    if (videosResult?.status === 'fulfilled') {
      setVideos((videosResult.value as { videos: TrainingVideo[] }).videos);
    }
    if (readinessResult?.status === 'fulfilled') {
      setReadiness(readinessResult.value as ReadinessReport);
    }
    if (trackerResult?.status === 'fulfilled') {
      setTracker((trackerResult.value as { records: TrackerRecord[] }).records);
    }
    if (quizResult?.status === 'fulfilled') {
      const value = quizResult.value as { questions: QuizQuestion[]; version: string | null };
      setQuestions(value.questions);
      setQuizVersion(value.version);
    }
    if (formsResult?.status === 'fulfilled') {
      setForms((formsResult.value as { records: AdminFormRecord[] }).records);
    }
    if (codesResult?.status === 'fulfilled') {
      setCodes((codesResult.value as { codes: AccessCodeRecord[] }).codes);
    }
    if (adminsResult?.status === 'fulfilled') {
      const value = adminsResult.value as {
        admins: AdminAccount[];
        provisioned: boolean;
        note?: string;
      };
      setAdmins(value.admins);
      setAdminsProvisioned(value.provisioned);
    } else if (adminsResult?.status === 'rejected') {
      setAdminsProvisioned(false);
    }

    const failures = results.filter((result) => result.status === 'rejected');
    if (failures.length === results.length) {
      setError('The admin API could not be reached. Start the server and try again.');
    } else if (failures.length > 0) {
      const first = failures[0];
      setError(
        first && first.status === 'rejected'
          ? `Some admin data could not be loaded: ${errorText(first.reason)}`
          : 'Some admin data could not be loaded.',
      );
    }

    setLoading(false);
  }, [isDemo, session]);

  useEffect(() => {
    if (session && !isDemo) void load();
  }, [session, isDemo, load]);

  async function signIn(event: React.FormEvent) {
    event.preventDefault();
    setLoginBusy(true);
    setAuthError(null);
    try {
      const result = await api.adminLogin(username, password);
      setSession(result.admin);
      setPassword('');
    } catch (caught) {
      setAuthError(errorText(caught));
    } finally {
      setLoginBusy(false);
    }
  }

  async function signOut() {
    try {
      await api.adminLogout();
    } catch {
      // The local session is cleared even if the server call fails.
    }
    setSession(null);
    setDashboard(null);
    setEmployees([]);
    setForms([]);
    setCodes([]);
    setAdmins([]);
    setTab('overview');
  }

  async function runAction(key: string, action: () => Promise<string>) {
    setBusy(key);
    setError(null);
    setNotice(null);
    try {
      const message = await action();
      setNotice(message);
    } catch (caught) {
      setError(errorText(caught));
    } finally {
      setBusy(null);
    }
  }

  function summaryMessage(result: {
    sent: number;
    skipped: number;
    failed: number;
    total: number;
  }): string {
    return `Sent ${result.sent} of ${result.total}. Skipped ${result.skipped}; failed ${result.failed}.`;
  }

  const filteredEmployees = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return employees;
    return employees.filter(
      (employee) =>
        employee.fullName.toLowerCase().includes(term) ||
        employee.employeeId.toLowerCase().includes(term) ||
        (employee.email ?? '').toLowerCase().includes(term),
    );
  }, [employees, search]);

  const codeMap = useMemo(() => new Map(codes.map((code) => [code.employeeId, code])), [codes]);
  const pendingForms = forms.filter((record) => record.status === 'Submitted');

  if (isDemo) {
    return (
      <div className="admin-page">
        <header className="admin-header">
          <Link to="/" className="brand">
            <span className="brand-mark">K</span>
            <span className="brand-copy">
              <strong>Keystone</strong>
              <small>Annual Training</small>
            </span>
          </Link>
          <div className="admin-header-actions">
            <span className="pill pill-neutral">Preview</span>
            <Link to="/" className="btn btn-secondary btn-sm">
              Back to training
            </Link>
          </div>
        </header>
        <main className="admin-content">
          <div className="banner banner-demo" role="status">
            <div>
              <strong>Preview mode is active</strong>
              <p>
                The administration panel uses a separate sign-in and live SharePoint data. Exit
                preview and open <code>/admin</code> to sign in as an administrator.
              </p>
            </div>
          </div>
        </main>
      </div>
    );
  }

  if (authLoading) return <Spinner label="Checking administrator session…" />;

  if (!session) {
    return (
      <div className="login-page">
        <section className="card login-card">
          <div className="login-brand">
            <span className="brand-mark">K</span>
            <div>
              <strong>Keystone Home Care</strong>
              <p className="muted">Annual Training administration</p>
            </div>
          </div>
          <h1>Administrator sign in</h1>
          <p className="muted">
            This panel manages access codes, form reviews, certificates, and email. It is separate
            from the employee sign-in.
          </p>
          {authError ? <ErrorBanner message={authError} /> : null}
          <form className="stack" onSubmit={(event) => void signIn(event)}>
            <label className="field">
              <span>Username</span>
              <input
                className="input"
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                autoComplete="username"
                required
              />
            </label>
            <label className="field">
              <span>Password</span>
              <input
                className="input"
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete="current-password"
                required
              />
            </label>
            <button type="submit" className="btn btn-primary" disabled={loginBusy}>
              {loginBusy ? 'Signing in…' : 'Sign in'}
            </button>
          </form>
          <p className="muted small">
            No administrator account yet? Set <code>ADMIN_BOOTSTRAP_USERNAME</code> and{' '}
            <code>ADMIN_BOOTSTRAP_PASSWORD</code> in the server environment, or create the{' '}
            <code>AT Admins</code> list.
          </p>
          <Link to="/login" className="text-link">
            Employee sign in
          </Link>
        </section>
      </div>
    );
  }

  return (
    <div className="admin-page">
      <header className="admin-header">
        <Link to="/login" className="brand">
          <span className="brand-mark">K</span>
          <span className="brand-copy">
            <strong>Keystone</strong>
            <small>Annual Training</small>
          </span>
        </Link>
        <div className="admin-header-actions">
          <span className="pill pill-info">{session.role}</span>
          <span className="muted small">{session.displayName}</span>
          <Link to="/login" className="btn btn-secondary btn-sm">
            Employee sign in
          </Link>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => void signOut()}>
            Sign out
          </button>
        </div>
      </header>

      <main className="admin-content">
        <PageHeader
          eyebrow="Office view"
          title="Training administration"
          description="Manage access codes, form reviews, certificates, and email. Writes stay inside the annual-training lists."
          actions={
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => void load()}>
              Refresh
            </button>
          }
        />

        {session.bootstrap ? (
          <div className="banner banner-info" role="status">
            <div>
              <strong>Bootstrap administrator</strong>
              <p>
                This session uses the environment bootstrap account. Create an <code>AT Admins</code>{' '}
                row and remove the bootstrap values once the list exists.
              </p>
            </div>
          </div>
        ) : null}

        {notice ? (
          <div className="banner banner-success" role="status">
            <div>
              <strong>Done</strong>
              <p>{notice}</p>
            </div>
          </div>
        ) : null}

        {error ? <ErrorBanner message={error} onRetry={() => void load()} /> : null}

        {loading ? (
          <Spinner label="Reading the Keystone site…" />
        ) : (
          <>
            <div className="tabs" role="tablist" aria-label="Admin sections">
              {tabs.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={tab === item.id}
                  className={`tab${tab === item.id ? ' is-active' : ''}`}
                  onClick={() => setTab(item.id)}
                >
                  {item.label}
                </button>
              ))}
            </div>

            {tab === 'overview' ? (
              <section className="stack-lg">
                <div className="stats-grid">
                  <StatCard
                    label="Roster"
                    value={dashboard?.rosterCount ?? '—'}
                    hint={`${dashboard?.activeCount ?? 0} active`}
                    tone="info"
                  />
                  <StatCard
                    label="Employee folders"
                    value={dashboard?.folderCount ?? '—'}
                    hint={`${dashboard?.matchedFolderCount ?? 0} matched to roster`}
                  />
                  <StatCard
                    label="Access codes"
                    value={dashboard?.accessCodeCount ?? codes.length}
                    hint={`${dashboard?.missingAccessCodeCount ?? 0} active employees missing`}
                    tone={(dashboard?.missingAccessCodeCount ?? 0) > 0 ? 'warning' : 'success'}
                  />
                  <StatCard
                    label="Form reviews"
                    value={dashboard?.pendingFormReviewCount ?? pendingForms.length}
                    hint={`${dashboard?.formResponseCount ?? forms.length} responses`}
                    tone={(dashboard?.pendingFormReviewCount ?? 0) > 0 ? 'warning' : 'success'}
                  />
                  <StatCard
                    label="Tracker rows"
                    value={dashboard?.trackerCount ?? '—'}
                    hint={`${dashboard?.completeCount ?? 0} complete`}
                    tone="success"
                  />
                  <StatCard
                    label="Overdue"
                    value={dashboard?.overdueCount ?? '—'}
                    hint="Derived from due date"
                    tone={dashboard?.overdueCount ? 'danger' : 'neutral'}
                  />
                  <StatCard label="Videos" value={dashboard?.videoCount ?? '—'} hint="Annual Training Videos" />
                  <StatCard
                    label="Quiz questions"
                    value={dashboard?.quizQuestionCount ?? '—'}
                    hint={quizVersion ?? 'No version'}
                    tone="warning"
                  />
                </div>

                <div className="dashboard-grid">
                  <section className="card">
                    <div className="card-heading">
                      <div>
                        <p className="eyebrow">Data quality</p>
                        <h2>What needs attention</h2>
                      </div>
                    </div>
                    <ul className="check-list">
                      <li>{dashboard?.missingEmailCount ?? 0} roster rows are missing an email address.</li>
                      <li>
                        {dashboard?.missingAccessCodeCount ?? 0} active employees do not have an access
                        code yet.
                      </li>
                      <li>
                        {dashboard?.unmatchedFolderCount ?? 0} employee folders do not match a roster
                        Employee ID.
                      </li>
                      <li>
                        {pendingForms.length} submitted form responses are waiting for review.
                      </li>
                    </ul>
                  </section>

                  <section className="card card-soft">
                    <h2>System status</h2>
                    <ul className="check-list">
                      <li>
                        Access-code list:{' '}
                        {dashboard?.accessCodesProvisioned ?? codes.length > 0 ? 'ready' : 'not provisioned'}
                      </li>
                      <li>Form lists: {dashboard?.formsProvisioned ? 'ready' : 'not provisioned'}</li>
                      <li>Email: {dashboard?.emailConfigured ? 'Brevo configured' : 'not configured'}</li>
                      <li>Writes: training-project lists only</li>
                    </ul>
                  </section>
                </div>
              </section>
            ) : null}

            {tab === 'employees' ? (
              <section className="card">
                <div className="card-heading">
                  <div>
                    <p className="eyebrow">Keystone Employee Compliance Tracker</p>
                    <h2>{employees.length} employees</h2>
                  </div>
                  <input
                    className="input search-input"
                    placeholder="Search name, ID, or email"
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    aria-label="Search employees"
                  />
                </div>
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Employee</th>
                        <th>ID</th>
                        <th>Status</th>
                        <th>Email</th>
                        <th>Access code</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredEmployees.map((employee) => {
                        const code = codeMap.get(employee.employeeId);
                        return (
                          <tr key={employee.employeeId}>
                            <td>{employee.fullName}</td>
                            <td className="mono">{employee.employeeId}</td>
                            <td>
                              <StatusPill
                                tone={employee.status.toLowerCase() === 'active' ? 'success' : 'neutral'}
                              >
                                {employee.status}
                              </StatusPill>
                            </td>
                            <td>{employee.email ?? <span className="muted">Missing</span>}</td>
                            <td>
                              {code ? (
                                <span className="stack-inline">
                                  <StatusPill tone={toneForStatus(code.status)}>{code.status}</StatusPill>
                                  <code>{code.code}</code>
                                </span>
                              ) : (
                                <StatusPill tone="warning">Not issued</StatusPill>
                              )}
                            </td>
                            <td>
                              <div className="row-actions">
                                <button
                                  type="button"
                                  className="btn btn-secondary btn-sm"
                                  disabled={Boolean(busy)}
                                  onClick={() =>
                                    void runAction(`issue-${employee.employeeId}`, async () => {
                                      const result = await api.adminGenerateAccessCodes([
                                        employee.employeeId,
                                      ]);
                                      await load();
                                      return `Access code issued for ${employee.fullName}. Created ${result.created}; updated ${result.updated}.`;
                                    })
                                  }
                                >
                                  {code ? 'Regenerate' : 'Issue code'}
                                </button>
                                {code ? (
                                  <>
                                    <button
                                      type="button"
                                      className="btn btn-secondary btn-sm"
                                      disabled={Boolean(busy) || !employee.email}
                                      onClick={() =>
                                        void runAction(`email-${employee.employeeId}`, async () => {
                                          const result = await api.adminEmailAccessCodes([
                                            employee.employeeId,
                                          ]);
                                          await load();
                                          return summaryMessage(result);
                                        })
                                      }
                                    >
                                      Email code
                                    </button>
                                    <button
                                      type="button"
                                      className="btn btn-secondary btn-sm"
                                      disabled={Boolean(busy) || code.status === 'Revoked'}
                                      onClick={() =>
                                        void runAction(`revoke-${employee.employeeId}`, async () => {
                                          await api.adminRevokeAccessCode(employee.employeeId);
                                          await load();
                                          return `Access code revoked for ${employee.fullName}.`;
                                        })
                                      }
                                    >
                                      Revoke
                                    </button>
                                  </>
                                ) : null}
                                <button
                                  type="button"
                                  className="btn btn-secondary btn-sm"
                                  disabled={Boolean(busy)}
                                  onClick={() =>
                                    void runAction(`cert-${employee.employeeId}`, async () => {
                                      await api.adminDownloadCertificate(employee.employeeId);
                                      return `Certificate downloaded for ${employee.fullName}.`;
                                    })
                                  }
                                >
                                  Certificate
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>
            ) : null}

            {tab === 'codes' ? (
              <section className="stack-lg">
                <div className="card">
                  <div className="card-heading">
                    <div>
                      <p className="eyebrow">AT Access Codes</p>
                      <h2>{codes.length} codes for {dashboard?.year ?? 'the training year'}</h2>
                    </div>
                    <div className="row-actions">
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={Boolean(busy)}
                        onClick={() =>
                          void runAction('generate-all', async () => {
                            const result = await api.adminGenerateAccessCodes();
                            await load();
                            return `Created ${result.created}; updated ${result.updated}; skipped ${result.skipped}.`;
                          })
                        }
                      >
                        Generate missing codes
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        disabled={Boolean(busy)}
                        onClick={() =>
                          void runAction('email-all', async () => {
                            const result = await api.adminEmailAccessCodes();
                            await load();
                            return summaryMessage(result);
                          })
                        }
                      >
                        Email all codes
                      </button>
                    </div>
                  </div>
                  <div className="banner banner-info">
                    <div>
                      <strong>How login works</strong>
                      <p>
                        The app reads the active code from this list and compares it to the code the
                        employee enters. Power Automate can read the same list to send codes, or you
                        can use the Email tab here.
                      </p>
                    </div>
                  </div>
                  <div className="table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>Employee</th>
                          <th>ID</th>
                          <th>Email</th>
                          <th>Code</th>
                          <th>Status</th>
                          <th>Issued</th>
                          <th>Email sent</th>
                          <th>Last used</th>
                        </tr>
                      </thead>
                      <tbody>
                        {codes.map((code) => (
                          <tr key={code.itemId}>
                            <td>{code.employeeName || '—'}</td>
                            <td className="mono">{code.employeeId}</td>
                            <td>{code.email ?? <span className="muted">Missing</span>}</td>
                            <td className="mono">{code.code}</td>
                            <td>
                              <StatusPill tone={toneForStatus(code.status)}>{code.status}</StatusPill>
                            </td>
                            <td>{formatDate(code.issuedAt)}</td>
                            <td>{formatDate(code.emailSentAt)}</td>
                            <td>{formatDate(code.lastUsedAt)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </section>
            ) : null}

            {tab === 'forms' ? (
              <section className="card">
                <div className="card-heading">
                  <div>
                    <p className="eyebrow">Annual form responses</p>
                    <h2>{forms.length} responses</h2>
                  </div>
                  <StatusPill tone={pendingForms.length ? 'warning' : 'success'}>
                    {pendingForms.length} waiting for review
                  </StatusPill>
                </div>
                <div className="banner banner-info">
                  <div>
                    <strong>Health answers stay private</strong>
                    <p>
                      This view shows status and review flags only. Open the employee record in
                      SharePoint when a flagged response needs a closer look.
                    </p>
                  </div>
                </div>
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Employee</th>
                        <th>ID</th>
                        <th>Form</th>
                        <th>Status</th>
                        <th>Flags</th>
                        <th>Submitted</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {forms.map((record) => (
                        <tr key={record.itemId}>
                          <td>{record.employeeName || '—'}</td>
                          <td className="mono">{record.employeeId}</td>
                          <td>{record.formName}</td>
                          <td>
                            <StatusPill tone={toneForStatus(record.status)}>{record.status}</StatusPill>
                          </td>
                          <td>{record.reviewFlags.length ? record.reviewFlags.join(', ') : '—'}</td>
                          <td>{formatDate(record.submittedAt)}</td>
                          <td>
                            {record.status === 'Submitted' ? (
                              <div className="row-actions">
                                <button
                                  type="button"
                                  className="btn btn-secondary btn-sm"
                                  disabled={Boolean(busy)}
                                  onClick={() =>
                                    void runAction(`validate-${record.itemId}`, async () => {
                                      await api.adminReviewForm(
                                        record.employeeId,
                                        record.formKey,
                                        'validate',
                                      );
                                      await load();
                                      return `${record.formName} validated for ${record.employeeName}.`;
                                    })
                                  }
                                >
                                  Validate
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-secondary btn-sm"
                                  disabled={Boolean(busy)}
                                  onClick={() =>
                                    void runAction(`reject-${record.itemId}`, async () => {
                                      const notes = window.prompt(
                                        'What should the employee correct?',
                                        record.rejectionReason ?? '',
                                      );
                                      if (!notes) return 'No changes were made.';
                                      await api.adminReviewForm(
                                        record.employeeId,
                                        record.formKey,
                                        'reject',
                                        notes,
                                      );
                                      await load();
                                      return `${record.formName} returned to ${record.employeeName}.`;
                                    })
                                  }
                                >
                                  Request correction
                                </button>
                              </div>
                            ) : (
                              <span className="muted">{record.rejectionReason ?? '—'}</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            ) : null}

            {tab === 'email' ? (
              <section className="stack-lg">
                <div className="dashboard-grid">
                  <section className="card">
                    <h2>Test Brevo</h2>
                    <p className="muted">
                      Sends one test message. Email must be configured with{' '}
                      <code>BREVO_API_KEY</code> and <code>EMAIL_FROM_ADDRESS</code>.
                    </p>
                    <label className="field">
                      <span>Recipient</span>
                      <input
                        className="input"
                        type="email"
                        value={testEmail}
                        onChange={(event) => setTestEmail(event.target.value)}
                        placeholder="you@keystonehomecarellc.com"
                      />
                    </label>
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={Boolean(busy) || !testEmail}
                      onClick={() =>
                        void runAction('test-email', async () => {
                          const result = await api.adminTestEmail(testEmail);
                          return result.sent
                            ? `Test email sent to ${result.to}.`
                            : 'The email service did not accept the message.';
                        })
                      }
                    >
                      Send test email
                    </button>
                  </section>

                  <section className="card">
                    <h2>Assignment email</h2>
                    <p className="muted">
                      Sends each active employee their assignment and access code. Employees without
                      an email are skipped.
                    </p>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      disabled={Boolean(busy)}
                      onClick={() =>
                        void runAction('assignments', async () =>
                          summaryMessage(await api.adminSendAssignments()),
                        )
                      }
                    >
                      Email all active employees
                    </button>
                  </section>

                  <section className="card">
                    <h2>Reminder email</h2>
                    <p className="muted">
                      Sends a reminder to active employees whose tracker status is not complete.
                    </p>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      disabled={Boolean(busy)}
                      onClick={() =>
                        void runAction('reminders', async () =>
                          summaryMessage(await api.adminSendReminders()),
                        )
                      }
                    >
                      Send reminders
                    </button>
                  </section>
                </div>
                <div className="banner banner-info">
                  <div>
                    <strong>Delivery limits</strong>
                    <p>
                      Brevo enforces sender verification and daily limits. A failure is reported per
                      run; the employee record is not changed except for the access-code email
                      timestamp.
                    </p>
                  </div>
                </div>
              </section>
            ) : null}

            {tab === 'videos' ? (
              <section className="card">
                <div className="card-heading">
                  <div>
                    <p className="eyebrow">Annual Training Videos</p>
                    <h2>{videos.length} modules</h2>
                  </div>
                </div>
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>#</th>
                        <th>Module</th>
                        <th>Topic</th>
                        <th>File</th>
                        <th>Size</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {videos.map((video) => (
                        <tr key={video.key}>
                          <td>{video.sequence}</td>
                          <td>{video.title}</td>
                          <td className="muted">{video.topic}</td>
                          <td className="mono">{video.fileName}</td>
                          <td>{formatBytes(video.sizeBytes)}</td>
                          <td>
                            <StatusPill tone="success">Available</StatusPill>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            ) : null}

            {tab === 'tracker' ? (
              <section className="card">
                <div className="card-heading">
                  <div>
                    <p className="eyebrow">2026 Annual Training Tracker</p>
                    <h2>{tracker.length} records</h2>
                  </div>
                </div>
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Employee</th>
                        <th>ID</th>
                        <th>Status</th>
                        <th>Videos</th>
                        <th>Quiz</th>
                        <th>Forms</th>
                        <th>Certificate</th>
                        <th>Due</th>
                      </tr>
                    </thead>
                    <tbody>
                      {tracker.map((record) => (
                        <tr key={record.itemId}>
                          <td>{record.employeeName || '—'}</td>
                          <td className="mono">{record.employeeId}</td>
                          <td>
                            <StatusPill
                              tone={
                                record.trainingStatus.toLowerCase() === 'complete' ? 'success' : 'info'
                              }
                            >
                              {record.trainingStatus}
                            </StatusPill>
                          </td>
                          <td>{record.videoCompleted ? 'Complete' : 'Pending'}</td>
                          <td>{record.latestCount !== null ? `${record.latestCount}%` : '—'}</td>
                          <td>{record.formsSigned ? 'Signed' : 'Pending'}</td>
                          <td>{record.certificateIssued ? 'Issued' : 'Not issued'}</td>
                          <td>{formatDate(record.dueDate)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            ) : null}

            {tab === 'readiness' ? (
              <section className="stack-lg">
                <div className="stats-grid">
                  <StatCard label="Roster rows" value={readiness?.rosterCount ?? '—'} tone="info" />
                  <StatCard label="Employee folders" value={readiness?.folderCount ?? '—'} />
                  <StatCard
                    label="Missing email"
                    value={readiness?.missingEmail.length ?? '—'}
                    tone="warning"
                  />
                  <StatCard
                    label="Missing folder"
                    value={readiness?.missingFolder.length ?? '—'}
                    tone="warning"
                  />
                  <StatCard
                    label="No access code"
                    value={readiness?.missingRosterCode.length ?? '—'}
                    tone="danger"
                  />
                  <StatCard
                    label="Unmatched folders"
                    value={readiness?.unmatchedFolders.length ?? '—'}
                    tone="warning"
                  />
                </div>

                <div className="readiness-grid">
                  <section className="card">
                    <h2>Missing email</h2>
                    <ChipList
                      values={readiness?.missingEmail ?? []}
                      empty="Every roster row has an email."
                    />
                  </section>
                  <section className="card">
                    <h2>Missing folder</h2>
                    <ChipList
                      values={readiness?.missingFolder ?? []}
                      empty="Every roster row matches a folder."
                    />
                  </section>
                  <section className="card">
                    <h2>No roster code</h2>
                    <ChipList
                      values={readiness?.missingRosterCode ?? []}
                      empty="Every roster row has a code."
                    />
                  </section>
                  <section className="card">
                    <h2>Unmatched folders</h2>
                    <ChipList
                      values={readiness?.unmatchedFolders ?? []}
                      empty="Every folder matches a roster row."
                    />
                  </section>
                </div>
              </section>
            ) : null}

            {tab === 'quiz' ? (
              <section className="card">
                <div className="card-heading">
                  <div>
                    <p className="eyebrow">Annual Knowledge Check</p>
                    <h2>{questions.length} questions</h2>
                  </div>
                  <StatusPill tone="warning">{quizVersion ?? 'No version'}</StatusPill>
                </div>
                <div className="banner banner-info">
                  <div>
                    <strong>Correct answers are not exposed</strong>
                    <p>
                      The API returns question text and choices only. The answer key stays in the
                      server bundle and is never sent to the browser.
                    </p>
                  </div>
                </div>
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>#</th>
                        <th>Question</th>
                        <th>Choices</th>
                        <th>Active</th>
                      </tr>
                    </thead>
                    <tbody>
                      {questions.map((question) => (
                        <tr key={question.id}>
                          <td>{question.sequence}</td>
                          <td>{question.text}</td>
                          <td className="muted">
                            {question.choices.map((choice) => `${choice.key}. ${choice.text}`).join(' · ')}
                          </td>
                          <td>{question.active ? 'Yes' : 'No'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            ) : null}

            {tab === 'admins' && session.role === 'IT Admin' ? (
              <section className="stack-lg">
                {!adminsProvisioned ? (
                  <div className="banner banner-warning">
                    <div>
                      <strong>The AT Admins list is not ready</strong>
                      <p>
                        Create the list, then refresh. The bootstrap account continues to work until
                        you create an administrator row.
                      </p>
                    </div>
                  </div>
                ) : null}

                <div className="dashboard-grid">
                  <section className="card">
                    <div className="card-heading">
                      <div>
                        <p className="eyebrow">AT Admins</p>
                        <h2>{admins.length} administrators</h2>
                      </div>
                    </div>
                    <div className="table-wrap">
                      <table>
                        <thead>
                          <tr>
                            <th>Username</th>
                            <th>Name</th>
                            <th>Role</th>
                            <th>Active</th>
                            <th>Last login</th>
                            <th>Actions</th>
                          </tr>
                        </thead>
                        <tbody>
                          {admins.map((account) => (
                            <tr key={account.username}>
                              <td className="mono">{account.username}</td>
                              <td>{account.displayName}</td>
                              <td>{account.role}</td>
                              <td>
                                <StatusPill tone={account.active ? 'success' : 'neutral'}>
                                  {account.active ? 'Active' : 'Disabled'}
                                </StatusPill>
                              </td>
                              <td>{formatDate(account.lastLoginAt)}</td>
                              <td>
                                <div className="row-actions">
                                  <button
                                    type="button"
                                    className="btn btn-secondary btn-sm"
                                    disabled={Boolean(busy)}
                                    onClick={() =>
                                      void runAction(`toggle-${account.username}`, async () => {
                                        await api.adminUpdateAdmin(account.username, {
                                          active: !account.active,
                                        });
                                        await load();
                                        return `${account.username} is now ${
                                          account.active ? 'disabled' : 'active'
                                        }.`;
                                      })
                                    }
                                  >
                                    {account.active ? 'Disable' : 'Enable'}
                                  </button>
                                  <button
                                    type="button"
                                    className="btn btn-secondary btn-sm"
                                    disabled={Boolean(busy)}
                                    onClick={() =>
                                      void runAction(`password-${account.username}`, async () => {
                                        const next = window.prompt(
                                          `New password for ${account.username} (at least 10 characters)`,
                                        );
                                        if (!next) return 'No changes were made.';
                                        await api.adminUpdateAdmin(account.username, {
                                          password: next,
                                        });
                                        return `Password reset for ${account.username}.`;
                                      })
                                    }
                                  >
                                    Reset password
                                  </button>
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </section>

                  <section className="card">
                    <h2>Add an administrator</h2>
                    <form
                      className="stack"
                      onSubmit={(event) => {
                        event.preventDefault();
                        void runAction('create-admin', async () => {
                          await api.adminCreateAdmin({
                            username: newAdmin.username,
                            password: newAdmin.password,
                            displayName: newAdmin.displayName,
                            email: newAdmin.email || undefined,
                            role: newAdmin.role,
                          });
                          setNewAdmin({
                            username: '',
                            password: '',
                            displayName: '',
                            email: '',
                            role: 'Training Admin',
                          });
                          await load();
                          return 'Administrator created.';
                        });
                      }}
                    >
                      <label className="field">
                        <span>Username</span>
                        <input
                          className="input"
                          value={newAdmin.username}
                          onChange={(event) =>
                            setNewAdmin({ ...newAdmin, username: event.target.value })
                          }
                          required
                        />
                      </label>
                      <label className="field">
                        <span>Display name</span>
                        <input
                          className="input"
                          value={newAdmin.displayName}
                          onChange={(event) =>
                            setNewAdmin({ ...newAdmin, displayName: event.target.value })
                          }
                          required
                        />
                      </label>
                      <label className="field">
                        <span>Email</span>
                        <input
                          className="input"
                          type="email"
                          value={newAdmin.email}
                          onChange={(event) => setNewAdmin({ ...newAdmin, email: event.target.value })}
                        />
                      </label>
                      <label className="field">
                        <span>Role</span>
                        <select
                          className="input"
                          value={newAdmin.role}
                          onChange={(event) =>
                            setNewAdmin({ ...newAdmin, role: event.target.value as AdminRole })
                          }
                        >
                          {ROLE_OPTIONS.map((role) => (
                            <option key={role} value={role}>
                              {role}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="field">
                        <span>Password</span>
                        <input
                          className="input"
                          type="password"
                          value={newAdmin.password}
                          onChange={(event) =>
                            setNewAdmin({ ...newAdmin, password: event.target.value })
                          }
                          minLength={10}
                          required
                        />
                      </label>
                      <button type="submit" className="btn btn-primary" disabled={Boolean(busy)}>
                        Create administrator
                      </button>
                    </form>
                  </section>
                </div>
              </section>
            ) : null}
          </>
        )}
      </main>
    </div>
  );
}

function ChipList({ values, empty }: { values: string[]; empty: string }) {
  if (values.length === 0) return <p className="muted">{empty}</p>;
  return (
    <div className="chip-list">
      {values.slice(0, 30).map((value) => (
        <span key={value} className="chip">
          {value}
        </span>
      ))}
      {values.length > 30 ? <span className="chip">+{values.length - 30} more</span> : null}
    </div>
  );
}
