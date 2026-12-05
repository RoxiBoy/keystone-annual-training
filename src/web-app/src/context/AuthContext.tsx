import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { api, ApiError, type LoginInput } from '../lib/api';
import { DEMO_EMPLOYEE, DEMO_YEAR } from '../lib/demo';
import type { Employee } from '../lib/types';

const DEMO_KEY = 'keystone.demo';

type AuthStatus = 'loading' | 'anonymous' | 'authenticated';

interface AuthContextValue {
  status: AuthStatus;
  employee: Employee | null;
  year: number;
  isDemo: boolean;
  serverError: string | null;
  login: (input: LoginInput) => Promise<void>;
  logout: () => Promise<void>;
  enterDemo: () => void;
  exitDemo: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [employee, setEmployee] = useState<Employee | null>(null);
  const [year, setYear] = useState(DEMO_YEAR);
  const [isDemo, setIsDemo] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    if (sessionStorage.getItem(DEMO_KEY) === '1') {
      setEmployee(DEMO_EMPLOYEE);
      setYear(DEMO_YEAR);
      setIsDemo(true);
      setStatus('authenticated');
      return () => {
        cancelled = true;
      };
    }

    api
      .me()
      .then((result) => {
        if (cancelled) return;
        setEmployee(result.employee);
        setYear(result.year);
        setStatus('authenticated');
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setStatus('anonymous');
        if (!(error instanceof ApiError) || error.status !== 401) {
          setServerError(
            error instanceof Error
              ? error.message
              : 'The training server could not be reached.',
          );
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const login = useCallback(async (input: LoginInput) => {
    const result = await api.login(input);
    sessionStorage.removeItem(DEMO_KEY);
    setEmployee(result.employee);
    setYear(result.year);
    setIsDemo(false);
    setServerError(null);
    setStatus('authenticated');
  }, []);

  const logout = useCallback(async () => {
    const wasDemo = isDemo;
    sessionStorage.removeItem(DEMO_KEY);
    setEmployee(null);
    setIsDemo(false);
    setStatus('anonymous');
    if (!wasDemo) {
      try {
        await api.logout();
      } catch {
        // The local session is already cleared.
      }
    }
  }, [isDemo]);

  const enterDemo = useCallback(() => {
    sessionStorage.setItem(DEMO_KEY, '1');
    setEmployee(DEMO_EMPLOYEE);
    setYear(DEMO_YEAR);
    setIsDemo(true);
    setServerError(null);
    setStatus('authenticated');
  }, []);

  const exitDemo = useCallback(() => {
    sessionStorage.removeItem(DEMO_KEY);
    setEmployee(null);
    setIsDemo(false);
    setStatus('anonymous');
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      employee,
      year,
      isDemo,
      serverError,
      login,
      logout,
      enterDemo,
      exitDemo,
    }),
    [status, employee, year, isDemo, serverError, login, logout, enterDemo, exitDemo],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider');
  return context;
}
