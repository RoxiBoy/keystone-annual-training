import type { ReactNode } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './context/AuthContext';
import { AppShell } from './components/AppShell';
import { Spinner } from './components/ui';
import { LoginPage } from './pages/LoginPage';
import { DashboardPage } from './pages/DashboardPage';
import { VideosPage } from './pages/VideosPage';
import { VideoPlayerPage } from './pages/VideoPlayerPage';
import { QuizPage } from './pages/QuizPage';
import { FormsPage } from './pages/FormsPage';
import { FormPage } from './pages/FormPage';
import { CertificatePage } from './pages/CertificatePage';
import { HelpPage } from './pages/HelpPage';
import { AdminPage } from './pages/AdminPage';
import { RenewalPage } from './pages/RenewalPage';
import { NotFoundPage } from './pages/NotFoundPage';

function Protected({ children }: { children: ReactNode }) {
  const { status } = useAuth();
  if (status === 'loading') {
    return (
      <div className="full-loader">
        <Spinner label="Opening your training record…" />
      </div>
    );
  }
  if (status === 'anonymous') return <Navigate to="/login" replace />;
  return <>{children}</>;
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/admin" element={<AdminPage />} />
      <Route path="/renew" element={<RenewalPage />} />

      <Route
        element={
          <Protected>
            <AppShell />
          </Protected>
        }
      >
        <Route index element={<DashboardPage />} />
        <Route path="/videos" element={<VideosPage />} />
        <Route path="/videos/:key" element={<VideoPlayerPage />} />
        <Route path="/quiz" element={<QuizPage />} />
        <Route path="/forms" element={<FormsPage />} />
        <Route path="/forms/:key" element={<FormPage />} />
        <Route path="/certificate" element={<CertificatePage />} />
        <Route path="/help" element={<HelpPage />} />
      </Route>

      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}
