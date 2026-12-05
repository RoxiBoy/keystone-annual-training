import { useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { ApiError } from '../lib/api';
import { ShieldIcon } from '../components/icons';

const topics = [
  'Prevention of abuse and exploitation of participants',
  'Reporting critical incidents',
  'Participant complaint resolution',
  'Department-issued policies and procedures',
  'Provider Quality Management Plan',
  'Fraud and financial abuse prevention',
];

export function LoginPage() {
  const { status, login, enterDemo, serverError } = useAuth();
  const navigate = useNavigate();
  const [employeeId, setEmployeeId] = useState('');
  const [lastName, setLastName] = useState('');
  const [accessCode, setAccessCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ message: string; code?: string } | null>(null);

  if (status === 'authenticated') return <Navigate to="/" replace />;

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await login({
        employeeId: employeeId.trim(),
        lastName: lastName.trim(),
        accessCode: accessCode.trim() || undefined,
      });
      navigate('/', { replace: true });
    } catch (caught) {
      if (caught instanceof ApiError) {
        setError({ message: caught.message, code: caught.code });
      } else {
        setError({ message: 'Sign-in failed. Please try again.' });
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="login-page">
      <section className="login-brand" aria-label="About the training">
        <div className="login-brand-top">
          <Link to="/login" className="brand brand-inverse">
            <span className="brand-mark">K</span>
            <span className="brand-copy">
              <strong>Keystone</strong>
              <small>Home Care</small>
            </span>
          </Link>
          <p className="eyebrow eyebrow-inverse">2026 Annual Training</p>
          <h1>Caregiver training, completed with confidence.</h1>
          <p className="login-lede">
            Watch the required modules, pass the Knowledge Check, complete your annual forms, and
            download your certificate — from any phone, tablet, or computer.
          </p>
        </div>

        <div className="login-topics">
          <p className="login-topics-title">Six required topics</p>
          <ol>
            {topics.map((topic) => (
              <li key={topic}>{topic}</li>
            ))}
          </ol>
        </div>

        <div className="login-trust">
          <ShieldIcon />
          <p>
            Your health information is restricted to the Keystone training team. The app never
            shares your answers by email.
          </p>
        </div>
      </section>

      <section className="login-panel">
        <div className="login-card">
          <p className="eyebrow">Employee sign in</p>
          <h2>Welcome back</h2>
          <p className="muted">
            Use the Employee ID, last name, and access code from your assignment email or handout.
          </p>

          {serverError ? (
            <div className="banner banner-warning" role="status">
              <div>
                <strong>The training server is not reachable</strong>
                <p>{serverError}</p>
              </div>
            </div>
          ) : null}

          <form onSubmit={handleSubmit} className="login-form">
            <label className="field">
              <span className="label">Employee ID</span>
              <input
                className="input"
                value={employeeId}
                onChange={(event) => setEmployeeId(event.target.value)}
                placeholder="E001"
                autoComplete="username"
                autoCapitalize="characters"
                required
              />
            </label>

            <label className="field">
              <span className="label">Last name</span>
              <input
                className="input"
                value={lastName}
                onChange={(event) => setLastName(event.target.value)}
                placeholder="Acharya"
                autoComplete="family-name"
                required
              />
            </label>

            <label className="field">
              <span className="label">Access code</span>
              <input
                className="input code-input"
                value={accessCode}
                onChange={(event) => setAccessCode(event.target.value.toUpperCase())}
                placeholder="10-character code"
                autoComplete="one-time-code"
                spellCheck={false}
              />
              <span className="hint">Leave blank only if the office told you a code is not required.</span>
            </label>

            {error ? (
              <div className="banner banner-danger" role="alert">
                <div>
                  <strong>Sign-in did not match</strong>
                  <p>{error.message}</p>
                  {error.code === 'ACCESS_CODE_NOT_PROVISIONED' ? (
                    <p className="banner-detail">
                      Access codes have not been issued in SharePoint yet. The office can provide
                      your code once assignment is enabled. You can still preview the training
                      experience below.
                    </p>
                  ) : null}
                </div>
              </div>
            ) : null}

            <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
              {busy ? 'Signing in…' : 'Sign in'}
            </button>
          </form>

          <div className="login-divider">
            <span>or</span>
          </div>

          <button type="button" className="btn btn-secondary btn-block" onClick={enterDemo}>
            Preview the training experience
          </button>
          <p className="login-footnote">
            Preview mode uses a sample employee and does not touch SharePoint.
          </p>

          <div className="login-office">
            <span>Keystone office staff?</span>
            <Link to="/admin">Open the read-only admin view</Link>
          </div>
        </div>
      </section>
    </div>
  );
}
