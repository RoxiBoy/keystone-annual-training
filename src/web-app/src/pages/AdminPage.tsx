import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';
import type {
  AdminDashboard,
  AdminEmployee,
  QuizQuestion,
  ReadinessReport,
  TrackerRecord,
  TrainingVideo,
} from '../lib/types';
import { formatBytes, formatDate } from '../lib/format';
import { ErrorBanner, PageHeader, Spinner, StatCard, StatusPill } from '../components/ui';

type Tab = 'overview' | 'roster' | 'videos' | 'tracker' | 'readiness' | 'quiz';

const tabs: Array<{ id: Tab; label: string }> = [
  { id: 'overview', label: 'Overview' },
  { id: 'roster', label: 'Roster' },
  { id: 'videos', label: 'Videos' },
  { id: 'tracker', label: 'Tracker' },
  { id: 'readiness', label: 'Readiness' },
  { id: 'quiz', label: 'Quiz bank' },
];

function errorText(caught: unknown): string {
  return caught instanceof Error ? caught.message : 'Request failed.';
}

export function AdminPage() {
  const { isDemo } = useAuth();
  const [tab, setTab] = useState<Tab>('overview');
  const [dashboard, setDashboard] = useState<AdminDashboard | null>(null);
  const [employees, setEmployees] = useState<AdminEmployee[]>([]);
  const [videos, setVideos] = useState<TrainingVideo[]>([]);
  const [tracker, setTracker] = useState<TrackerRecord[]>([]);
  const [readiness, setReadiness] = useState<ReadinessReport | null>(null);
  const [questions, setQuestions] = useState<QuizQuestion[]>([]);
  const [quizVersion, setQuizVersion] = useState<string | null>(null);
  const [loading, setLoading] = useState(!isDemo);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  const load = useCallback(async () => {
    if (isDemo) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);

    const results = await Promise.allSettled([
      api.adminDashboard(),
      api.adminEmployees(),
      api.adminVideos(),
      api.adminReadiness(),
      api.adminTracker(),
      api.adminQuiz(),
    ]);

    const [dashboardResult, employeesResult, videosResult, readinessResult, trackerResult, quizResult] =
      results;

    if (dashboardResult.status === 'fulfilled') setDashboard(dashboardResult.value);
    if (employeesResult.status === 'fulfilled') setEmployees(employeesResult.value.employees);
    if (videosResult.status === 'fulfilled') setVideos(videosResult.value.videos);
    if (readinessResult.status === 'fulfilled') setReadiness(readinessResult.value);
    if (trackerResult.status === 'fulfilled') setTracker(trackerResult.value.records);
    if (quizResult.status === 'fulfilled') {
      setQuestions(quizResult.value.questions);
      setQuizVersion(quizResult.value.version);
    }

    const failures = results.filter((result) => result.status === 'rejected');
    if (failures.length === results.length) {
      setError(
        'The admin API could not be reached. Start the server with npm run dev:server and try again.',
      );
    } else if (failures.length > 0) {
      const first = failures[0];
      setError(
        first && first.status === 'rejected'
          ? `Some admin data could not be loaded: ${errorText(first.reason)}`
          : 'Some admin data could not be loaded.',
      );
    }

    setLoading(false);
  }, [isDemo]);

  useEffect(() => {
    void load();
  }, [load]);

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
          <span className="pill pill-neutral">Read-only</span>
          <Link to="/login" className="btn btn-secondary btn-sm">
            Employee sign in
          </Link>
        </div>
      </header>

      <main className="admin-content">
        <PageHeader
          eyebrow="Office view"
          title="Training administration"
          description="Live roster, folder matching, videos, tracker, and readiness. This view performs no writes."
          actions={
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => void load()}>
              Refresh
            </button>
          }
        />

        {isDemo ? (
          <div className="banner banner-demo" role="status">
            <div>
              <strong>Preview mode is active</strong>
              <p>
                The office view reads live SharePoint data through the API. Exit preview and open
                this page from the login screen to use it.
              </p>
            </div>
            <Link to="/" className="btn btn-secondary btn-sm">
              Back to training
            </Link>
          </div>
        ) : null}

        {error ? <ErrorBanner message={error} onRetry={() => void load()} /> : null}

        {loading ? (
          <Spinner label="Reading the Keystone site…" />
        ) : isDemo ? null : (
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
                  <StatCard label="Roster" value={dashboard?.rosterCount ?? '—'} hint={`${dashboard?.activeCount ?? 0} active`} tone="info" />
                  <StatCard label="Employee folders" value={dashboard?.folderCount ?? '—'} hint={`${dashboard?.matchedFolderCount ?? 0} matched to roster`} />
                  <StatCard label="Tracker rows" value={dashboard?.trackerCount ?? '—'} hint={`${dashboard?.completeCount ?? 0} complete`} tone="success" />
                  <StatCard label="Overdue" value={dashboard?.overdueCount ?? '—'} hint="Derived from due date" tone={dashboard?.overdueCount ? 'danger' : 'neutral'} />
                  <StatCard label="Videos" value={dashboard?.videoCount ?? '—'} hint="Annual Training Videos" />
                  <StatCard label="Quiz questions" value={dashboard?.quizQuestionCount ?? '—'} hint={quizVersion ?? 'No version'} tone="warning" />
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
                      <li>{dashboard?.missingRosterCodeCount ?? 0} roster rows have no training access code.</li>
                      <li>{dashboard?.unmatchedFolderCount ?? 0} employee folders do not match a roster Employee ID.</li>
                      <li>Form response lists, progress rows, and certificates are not provisioned yet.</li>
                    </ul>
                  </section>

                  <section className="card card-soft">
                    <h2>Read-only by design</h2>
                    <p className="muted">
                      This build never writes to SharePoint. Provisioning, tracker updates, progress
                      rows, form submissions, and certificate generation are deliberately gated on
                      approval and on the missing lists.
                    </p>
                  </section>
                </div>
              </section>
            ) : null}

            {tab === 'roster' ? (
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
                        <th>Folder</th>
                        <th>Code</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredEmployees.map((employee) => (
                        <tr key={employee.employeeId}>
                          <td>{employee.fullName}</td>
                          <td className="mono">{employee.employeeId}</td>
                          <td>
                            <StatusPill tone={employee.status.toLowerCase() === 'active' ? 'success' : 'neutral'}>
                              {employee.status}
                            </StatusPill>
                          </td>
                          <td>{employee.email ?? <span className="muted">Missing</span>}</td>
                          <td>
                            {employee.folderMatched ? (
                              <StatusPill tone="success">Matched</StatusPill>
                            ) : (
                              <StatusPill tone="warning">Missing</StatusPill>
                            )}
                          </td>
                          <td>
                            {employee.codeSource ? (
                              <StatusPill tone="info">Roster</StatusPill>
                            ) : (
                              <StatusPill tone="neutral">Not issued</StatusPill>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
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
                            <StatusPill tone={record.trainingStatus.toLowerCase() === 'complete' ? 'success' : 'info'}>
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
                  <StatCard label="Missing email" value={readiness?.missingEmail.length ?? '—'} tone="warning" />
                  <StatCard label="Missing folder" value={readiness?.missingFolder.length ?? '—'} tone="warning" />
                  <StatCard label="No code" value={readiness?.missingRosterCode.length ?? '—'} tone="danger" />
                  <StatCard label="Unmatched folders" value={readiness?.unmatchedFolders.length ?? '—'} tone="warning" />
                </div>

                <div className="readiness-grid">
                  <section className="card">
                    <h2>Missing email</h2>
                    <ChipList values={readiness?.missingEmail ?? []} empty="Every roster row has an email." />
                  </section>
                  <section className="card">
                    <h2>Missing folder</h2>
                    <ChipList values={readiness?.missingFolder ?? []} empty="Every roster row matches a folder." />
                  </section>
                  <section className="card">
                    <h2>No roster code</h2>
                    <ChipList values={readiness?.missingRosterCode ?? []} empty="Every roster row has a code." />
                  </section>
                  <section className="card">
                    <h2>Unmatched folders</h2>
                    <ChipList values={readiness?.unmatchedFolders ?? []} empty="Every folder matches a roster row." />
                  </section>
                </div>
              </section>
            ) : null}

            {tab === 'quiz' ? (
              <section className="card">
                <div className="card-heading">
                  <div>
                    <p className="eyebrow">Keystone DCW Quiz Questions</p>
                    <h2>{questions.length} questions</h2>
                  </div>
                  <StatusPill tone="warning">{quizVersion ?? 'No version'}</StatusPill>
                </div>
                <div className="banner banner-info">
                  <div>
                    <strong>Correct answers are not exposed</strong>
                    <p>
                      This view intentionally omits the `CorrectAnswer` column. The annual
                      10-question key still needs approval before grading is enabled.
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
