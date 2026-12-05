import type {
  AdminDashboard,
  AdminEmployee,
  CertificateState,
  Employee,
  FormDefinition,
  PlaybackGrant,
  QuizAnswers,
  QuizAttemptDetail,
  QuizAttemptSummary,
  QuizQuestion,
  QuizResult,
  QuizStartResponse,
  QuizState,
  ReadinessReport,
  TrackerRecord,
  TrainingSnapshot,
  TrainingVideo,
  VideoLibrary,
  VideoProgress,
  VideoProgressUpdate,
} from './types';

const API_BASE = (import.meta.env.VITE_API_BASE ?? '/api/v1').replace(/\/$/, '');

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;
  readonly fields?: Record<string, string>;

  constructor(
    message: string,
    status: number,
    code = 'API_ERROR',
    details?: unknown,
    fields?: Record<string, string>,
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
    this.fields = fields;
  }
}

interface ErrorEnvelope {
  error?: {
    code?: string;
    message?: string;
    details?: unknown;
    fields?: Record<string, string>;
  };
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      credentials: 'include',
      ...init,
      headers: {
        Accept: 'application/json',
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
        ...(init.headers ?? {}),
      },
    });
  } catch {
    throw new ApiError(
      'The training server could not be reached. Check that the API is running.',
      0,
      'NETWORK_ERROR',
    );
  }

  const text = await response.text();
  let body: unknown = null;
  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      body = text;
    }
  }

  if (!response.ok) {
    const envelope = (body ?? {}) as ErrorEnvelope;
    throw new ApiError(
      envelope.error?.message ?? `Request failed with status ${response.status}.`,
      response.status,
      envelope.error?.code ?? 'API_ERROR',
      envelope.error?.details,
      envelope.error?.fields,
    );
  }

  return body as T;
}

export interface LoginInput {
  employeeId: string;
  lastName: string;
  accessCode?: string;
}

export interface LoginResult {
  employee: Employee;
  year: number;
}

export const api = {
  login: (input: LoginInput) =>
    request<LoginResult>('/auth/login', { method: 'POST', body: JSON.stringify(input) }),

  logout: () => request<{ ok: boolean }>('/auth/logout', { method: 'POST' }),

  me: () => request<LoginResult>('/me'),

  training: () => request<TrainingSnapshot>('/training/current'),

  videos: () => request<VideoLibrary>('/videos'),

  videoToken: (key: string) => request<PlaybackGrant>(`/videos/${encodeURIComponent(key)}/token`),

  saveVideoProgress: (key: string, update: VideoProgressUpdate) =>
    request<{ progress: VideoProgress; newlyCompleted: boolean }>(
      `/videos/${encodeURIComponent(key)}/progress`,
      { method: 'POST', body: JSON.stringify(update) },
    ),

  quiz: () => request<QuizState>('/quiz'),

  quizAttempts: () =>
    request<{ available: boolean; attempts: QuizAttemptSummary[] }>('/quiz/attempts'),

  startQuiz: () =>
    request<QuizStartResponse>('/quiz/attempts', { method: 'POST', body: JSON.stringify({}) }),

  quizAttempt: (id: string) =>
    request<QuizAttemptDetail>(`/quiz/attempts/${encodeURIComponent(id)}`),

  saveQuizAnswers: (id: string, answers: QuizAnswers) =>
    request<{ saved: boolean; savedAt: string }>(
      `/quiz/attempts/${encodeURIComponent(id)}`,
      { method: 'PATCH', body: JSON.stringify({ answers }) },
    ),

  submitQuiz: (id: string, answers: QuizAnswers) =>
    request<QuizResult>(`/quiz/attempts/${encodeURIComponent(id)}/submit`, {
      method: 'POST',
      body: JSON.stringify({ answers }),
    }),

  forms: () => request<{ forms: FormDefinition[]; note: string }>('/forms'),

  certificate: () => request<CertificateState>('/certificate'),

  adminDashboard: () => request<AdminDashboard>('/admin/dashboard'),

  adminEmployees: () => request<{ employees: AdminEmployee[] }>('/admin/employees'),

  adminReadiness: () => request<ReadinessReport>('/admin/employees/readiness'),

  adminTracker: () => request<{ records: TrackerRecord[] }>('/admin/tracker'),

  adminVideos: () => request<{ videos: TrainingVideo[] }>('/admin/videos'),

  adminQuiz: () =>
    request<{ questions: QuizQuestion[]; note: string; version: string | null }>('/admin/quiz/questions'),
};
