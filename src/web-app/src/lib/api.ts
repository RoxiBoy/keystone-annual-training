import type {
  AccessCodeRecord,
  AdminAccount,
  AdminDashboard,
  AdminEmployee,
  AdminFormRecord,
  AdminSessionUser,
  CertificateState,
  Employee,
  FormAnswers,
  FormDetailResponse,
  FormDraftResult,
  FormsResponse,
  FormSubmitResult,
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

async function requestBlob(path: string, init: RequestInit = {}): Promise<Blob> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      credentials: 'include',
      ...init,
      headers: {
        Accept: 'application/pdf',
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

  if (!response.ok) {
    const text = await response.text();
    let envelope: ErrorEnvelope = {};
    try {
      envelope = JSON.parse(text) as ErrorEnvelope;
    } catch {
      envelope = {};
    }
    throw new ApiError(
      envelope.error?.message ?? `Request failed with status ${response.status}.`,
      response.status,
      envelope.error?.code ?? 'API_ERROR',
      envelope.error?.details,
      envelope.error?.fields,
    );
  }

  return response.blob();
}

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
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

  forms: () => request<FormsResponse>('/forms'),

  form: (key: string) =>
    request<FormDetailResponse>(`/forms/${encodeURIComponent(key)}`),

  saveFormDraft: (key: string, answers: FormAnswers) =>
    request<FormDraftResult>(`/forms/${encodeURIComponent(key)}/draft`, {
      method: 'PATCH',
      body: JSON.stringify({ answers }),
    }),

  submitForm: (key: string, answers: FormAnswers) =>
    request<FormSubmitResult>(`/forms/${encodeURIComponent(key)}/submit`, {
      method: 'POST',
      body: JSON.stringify({ answers }),
    }),

  certificate: () => request<CertificateState>('/certificate'),

  downloadCertificate: async (filename = 'keystone-annual-training-certificate.pdf') => {
    const blob = await requestBlob('/certificate/pdf');
    downloadBlob(blob, filename);
  },

  adminLogin: (username: string, password: string) =>
    request<{ admin: AdminAccount }>('/admin/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    }),

  adminLogout: () => request<{ ok: boolean }>('/admin/auth/logout', { method: 'POST' }),

  adminMe: () => request<{ admin: AdminSessionUser }>('/admin/auth/me'),

  adminDashboard: () => request<AdminDashboard>('/admin/dashboard'),

  adminEmployees: () => request<{ employees: AdminEmployee[] }>('/admin/employees'),

  adminReadiness: () => request<ReadinessReport>('/admin/employees/readiness'),

  adminTracker: () => request<{ records: TrackerRecord[] }>('/admin/tracker'),

  adminVideos: () => request<{ videos: TrainingVideo[] }>('/admin/videos'),

  adminQuiz: () =>
    request<{ questions: QuizQuestion[]; note: string; version: string | null }>('/admin/quiz/questions'),

  adminForms: () =>
    request<{ records: AdminFormRecord[]; year: number; note: string }>('/admin/forms'),

  adminReviewForm: (
    employeeId: string,
    formKey: string,
    action: 'validate' | 'reject',
    notes?: string,
  ) =>
    request<{ record: AdminFormRecord; emailSent: boolean }>(
      `/admin/forms/${encodeURIComponent(employeeId)}/${encodeURIComponent(formKey)}/review`,
      { method: 'POST', body: JSON.stringify({ action, notes }) },
    ),

  adminAccessCodes: () =>
    request<{ codes: AccessCodeRecord[]; year: number }>('/admin/access-codes'),

  adminGenerateAccessCodes: (employeeIds?: string[], regenerate = false) =>
    request<{ created: number; updated: number; skipped: number; codes: AccessCodeRecord[] }>(
      '/admin/access-codes/generate',
      { method: 'POST', body: JSON.stringify({ employeeIds, regenerate }) },
    ),

  adminRevokeAccessCode: (employeeId: string) =>
    request<{ revoked: boolean }>('/admin/access-codes/revoke', {
      method: 'POST',
      body: JSON.stringify({ employeeId }),
    }),

  adminEmailAccessCodes: (employeeIds?: string[]) =>
    request<{ sent: number; skipped: number; failed: number; total: number }>(
      '/admin/access-codes/email',
      { method: 'POST', body: JSON.stringify({ employeeIds }) },
    ),

  adminTestEmail: (to: string) =>
    request<{ sent: boolean; messageId: string | null; to: string }>('/admin/email/test', {
      method: 'POST',
      body: JSON.stringify({ to }),
    }),

  adminSendAssignments: (employeeIds?: string[]) =>
    request<{ sent: number; skipped: number; failed: number; total: number }>(
      '/admin/email/assignments',
      { method: 'POST', body: JSON.stringify({ employeeIds }) },
    ),

  adminSendReminders: (employeeIds?: string[]) =>
    request<{ sent: number; skipped: number; failed: number; total: number }>(
      '/admin/email/reminders',
      { method: 'POST', body: JSON.stringify({ employeeIds }) },
    ),

  adminDownloadCertificate: async (employeeId: string) => {
    const blob = await requestBlob(
      `/admin/certificates/${encodeURIComponent(employeeId)}/pdf`,
    );
    downloadBlob(blob, `keystone-certificate-${employeeId}.pdf`);
  },

  adminAdmins: () =>
    request<{ admins: AdminAccount[]; provisioned: boolean; note?: string }>('/admin/admins'),

  adminCreateAdmin: (input: {
    username: string;
    password: string;
    displayName: string;
    email?: string;
    role: 'Training Admin' | 'Supervisor' | 'IT Admin';
    notes?: string;
  }) => request<{ admin: AdminAccount }>('/admin/admins', { method: 'POST', body: JSON.stringify(input) }),

  adminUpdateAdmin: (
    username: string,
    changes: {
      displayName?: string;
      email?: string | null;
      role?: 'Training Admin' | 'Supervisor' | 'IT Admin';
      active?: boolean;
      password?: string;
      notes?: string | null;
    },
  ) =>
    request<{ admin: AdminAccount }>(`/admin/admins/${encodeURIComponent(username)}`, {
      method: 'PATCH',
      body: JSON.stringify(changes),
    }),
};

export async function getRenewalContext(params: {
  type: 'employee' | 'consumer';
  id: string;
  documentType?: string;
  rowId?: string;
  token?: string;
}): Promise<import('./types').RenewalContextResponse> {
  const query = new URLSearchParams();
  query.set('type', params.type);
  query.set('id', params.id);
  if (params.documentType) query.set('documentType', params.documentType);
  if (params.rowId) query.set('rowId', params.rowId);
  if (params.token) query.set('token', params.token);
  return request(`/renewals/context?${query.toString()}`);
}

export async function submitRenewal(payload: {
  type: 'employee' | 'consumer';
  id: string;
  documentType: string;
  rowId?: string;
  token?: string;
  submittedByName: string;
  submittedByEmail?: string;
  issueDate?: string;
  expirationDate?: string;
  notes?: string;
  fileName: string;
  contentType: string;
  fileBase64: string;
}): Promise<import('./types').RenewalSubmitResult> {
  return request('/renewals/submit', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

