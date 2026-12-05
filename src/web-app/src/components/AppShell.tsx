import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { initials } from '../lib/format';
import {
  CertificateIcon,
  DashboardIcon,
  FormsIcon,
  LogoutIcon,
  PlayIcon,
  QuizIcon,
} from './icons';

const navItems = [
  { to: '/', label: 'Dashboard', icon: DashboardIcon, end: true },
  { to: '/videos', label: 'Training videos', icon: PlayIcon, end: false },
  { to: '/quiz', label: 'Knowledge Check', icon: QuizIcon, end: false },
  { to: '/forms', label: 'Annual forms', icon: FormsIcon, end: false },
  { to: '/certificate', label: 'Certificate', icon: CertificateIcon, end: false },
];

export function AppShell() {
  const { employee, year, isDemo, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  if (!employee) return null;

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <NavLink to="/" className="brand" aria-label="Keystone Annual Training home">
          <span className="brand-mark">K</span>
          <span className="brand-copy">
            <strong>Keystone</strong>
            <small>Annual Training</small>
          </span>
        </NavLink>

        <nav className="sidebar-nav" aria-label="Training sections">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) => `nav-link${isActive ? ' is-active' : ''}`}
              >
                <Icon />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="sidebar-footer">
          <div className="user-card">
            <span className="avatar" aria-hidden="true">
              {initials(employee.fullName)}
            </span>
            <span className="user-copy">
              <strong>{employee.fullName}</strong>
              <small>
                {employee.employeeId} · {year}
              </small>
            </span>
          </div>
          <button type="button" className="btn btn-ghost btn-sm logout-button" onClick={handleLogout}>
            <LogoutIcon />
            Sign out
          </button>
        </div>
      </aside>

      <div className="main">
        <header className="topbar">
          <div className="topbar-title">
            <span className="topbar-dot" aria-hidden="true" />
            <span>Annual training {year}</span>
          </div>
          <div className="topbar-actions">
            {isDemo ? <span className="pill pill-info">Preview mode</span> : null}
            <span className="topbar-user">{employee.fullName}</span>
            <button type="button" className="btn btn-ghost btn-sm topbar-logout" onClick={handleLogout}>
              <LogoutIcon />
              <span className="sr-only">Sign out</span>
            </button>
          </div>
        </header>

        {isDemo ? (
          <div className="banner banner-demo" role="status">
            <div>
              <strong>Preview mode</strong>
              <p>
                This is a sample employee experience. No SharePoint data is read or written, and
                video progress stays in this browser.
              </p>
            </div>
            <button type="button" className="btn btn-secondary btn-sm" onClick={handleLogout}>
              Exit preview
            </button>
          </div>
        ) : null}

        <main className="content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
