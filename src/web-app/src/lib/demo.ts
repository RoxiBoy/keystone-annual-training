import type {
  Employee,
  TrainingSnapshot,
  TrainingStep,
  TrainingVideo,
  VideoProgress,
} from './types';
import { demoQuizPassed, demoQuizScore } from './demoQuiz';
import { demoAcknowledgmentComplete, demoFormsComplete } from './demoForms';

export const DEMO_YEAR = 2026;
export const DEMO_VIDEO_URL = 'https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4';

export const DEMO_EMPLOYEE: Employee = {
  employeeId: 'E-DEMO',
  fullName: 'Alex Morgan',
  firstName: 'Alex',
  lastName: 'Morgan',
  status: 'Active',
  email: 'alex.morgan@example.com',
  phone: null,
  folderName: null,
  folderId: null,
  hasTrainingCode: true,
};

export const DEMO_VIDEOS: TrainingVideo[] = [
  {
    key: 'module-1',
    title: 'Prevention of Abuse and Exploitation',
    topic: 'Prevention of abuse and exploitation of participants',
    sequence: 1,
    required: true,
    fileName: 'Module-1.mp4',
    sizeBytes: 35_900_000,
    mimeType: 'video/mp4',
    itemId: 'demo-1',
    webUrl: null,
  },
  {
    key: 'module-2',
    title: 'Reporting Critical Incidents',
    topic: 'Reporting critical incidents',
    sequence: 2,
    required: true,
    fileName: 'Module-2.mp4',
    sizeBytes: 41_100_000,
    mimeType: 'video/mp4',
    itemId: 'demo-2',
    webUrl: null,
  },
  {
    key: 'module-3',
    title: 'Participant Complaint Resolution',
    topic: 'Participant complaint resolution',
    sequence: 3,
    required: true,
    fileName: 'Module-3.mp4',
    sizeBytes: 32_400_000,
    mimeType: 'video/mp4',
    itemId: 'demo-3',
    webUrl: null,
  },
  {
    key: 'module-4',
    title: 'Department-Issued Policies and Procedures',
    topic: 'Department-issued policies and procedures',
    sequence: 4,
    required: true,
    fileName: 'Module-4.mp4',
    sizeBytes: 15_300_000,
    mimeType: 'video/mp4',
    itemId: 'demo-4',
    webUrl: null,
  },
  {
    key: 'module-5',
    title: 'Provider Quality Management Plan',
    topic: 'Provider Quality Management Plan',
    sequence: 5,
    required: true,
    fileName: 'Module-5.mp4',
    sizeBytes: 40_800_000,
    mimeType: 'video/mp4',
    itemId: 'demo-5',
    webUrl: null,
  },
  {
    key: 'module-6',
    title: 'Fraud and Financial Abuse Prevention',
    topic: 'Fraud and financial abuse prevention',
    sequence: 6,
    required: true,
    fileName: 'Module-6.mp4',
    sizeBytes: 32_800_000,
    mimeType: 'video/mp4',
    itemId: 'demo-6',
    webUrl: null,
  },
];

const PROGRESS_KEY = 'keystone.demo.progress';
const DEMO_EVENT = 'keystone:progress';

export interface DemoProgress {
  positionSeconds: number;
  percent: number;
  completed: boolean;
  updatedAt: string;
}

export function readDemoProgress(): Record<string, DemoProgress> {
  try {
    const raw = localStorage.getItem(PROGRESS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, Partial<DemoProgress>>;
    if (!parsed || typeof parsed !== 'object') return {};

    const normalized: Record<string, DemoProgress> = {};
    for (const [key, entry] of Object.entries(parsed)) {
      if (!entry || typeof entry !== 'object') continue;
      const completed = entry.completed === true;
      const percent =
        typeof entry.percent === 'number' && Number.isFinite(entry.percent)
          ? Math.max(0, Math.min(100, entry.percent))
          : completed
            ? 100
            : 0;
      normalized[key] = {
        positionSeconds:
          typeof entry.positionSeconds === 'number' && Number.isFinite(entry.positionSeconds)
            ? Math.max(0, entry.positionSeconds)
            : 0,
        percent,
        completed,
        updatedAt: typeof entry.updatedAt === 'string' ? entry.updatedAt : new Date().toISOString(),
      };
    }
    return normalized;
  } catch {
    return {};
  }
}

export function saveDemoProgress(key: string, progress: Omit<DemoProgress, 'updatedAt'>): void {
  const all = readDemoProgress();
  all[key] = { ...progress, updatedAt: new Date().toISOString() };
  localStorage.setItem(PROGRESS_KEY, JSON.stringify(all));
  window.dispatchEvent(new CustomEvent(DEMO_EVENT));
}

/** Shapes browser-only preview progress like the server's progress rows. */
export function demoProgressAsVideoProgress(): Record<string, VideoProgress> {
  const progress = readDemoProgress();
  return Object.fromEntries(
    Object.entries(progress).map(([key, entry]) => [
      key,
      {
        itemId: `demo-${key}`,
        employeeId: DEMO_EMPLOYEE.employeeId,
        trainingYear: DEMO_YEAR,
        videoKey: key,
        videoVersion: 'preview',
        positionSeconds: entry.positionSeconds,
        watchedSeconds: entry.positionSeconds,
        progressPercent: entry.percent,
        completed: entry.completed,
        completedAt: entry.completed ? entry.updatedAt : null,
        lastWatchedAt: entry.updatedAt,
        playCount: 0,
        deviceClass: null,
      } satisfies VideoProgress,
    ]),
  );
}

export function resetDemoProgress(): void {
  localStorage.removeItem(PROGRESS_KEY);
  window.dispatchEvent(new CustomEvent(DEMO_EVENT));
}

export function buildDemoSnapshot(): TrainingSnapshot {
  const progress = readDemoProgress();
  const completed = DEMO_VIDEOS.filter((video) => progress[video.key]?.completed).length;
  const started = DEMO_VIDEOS.some((video) => {
    const entry = progress[video.key];
    return entry && (entry.completed || entry.positionSeconds > 0);
  });
  const videosComplete = completed === DEMO_VIDEOS.length;
  const quizPassed = demoQuizPassed();
  const quizScore = demoQuizScore();
  const formsComplete = demoFormsComplete();
  const acknowledgmentComplete = demoAcknowledgmentComplete();
  const allComplete = formsComplete && acknowledgmentComplete;

  const steps: TrainingStep[] = [
    {
      key: 'videos',
      label: 'Watch the required videos',
      state: videosComplete ? 'complete' : started ? 'in_progress' : 'available',
      detail: videosComplete
        ? 'All required videos complete'
        : `${completed} of ${DEMO_VIDEOS.length} modules complete`,
    },
    {
      key: 'quiz',
      label: 'Pass the Knowledge Check',
      state: quizPassed ? 'complete' : videosComplete ? 'available' : 'locked',
      detail: quizPassed
        ? `Passed${quizScore !== null ? ` with ${quizScore}%` : ''}`
        : videosComplete
          ? 'Ready when you are'
          : 'Finish the videos first',
    },
    {
      key: 'forms',
      label: 'Complete the annual health forms',
      state: formsComplete ? 'complete' : quizPassed ? 'available' : 'locked',
      detail: formsComplete
        ? 'All four health forms submitted'
        : quizPassed
          ? 'Four health forms to complete'
          : 'Unlocks after the Knowledge Check',
    },
    {
      key: 'acknowledgment',
      label: 'Sign the annual acknowledgment',
      state: acknowledgmentComplete ? 'complete' : formsComplete ? 'available' : 'locked',
      detail: acknowledgmentComplete
        ? 'Signed'
        : formsComplete
          ? 'Typed signature and date'
          : 'Unlocks after the four health forms',
    },
    {
      key: 'certificate',
      label: 'Receive your certificate',
      state: allComplete ? 'available' : 'locked',
      detail: allComplete
        ? 'Eligible once the office issues the PDF'
        : 'Available after every step is complete',
    },
  ];

  return {
    employee: DEMO_EMPLOYEE,
    year: DEMO_YEAR,
    assigned: true,
    status: videosComplete ? 'In progress' : 'Assigned',
    assignedDate: '2026-01-05T09:00:00.000Z',
    dueDate: '2026-12-31T23:59:59.000Z',
    quizScore,
    certificateIssued: false,
    formsComplete,
    acknowledgmentComplete,
    steps,
    nextAction: allComplete
      ? 'certificate'
      : acknowledgmentComplete
        ? 'certificate'
        : formsComplete
          ? 'acknowledgment'
          : quizPassed
            ? 'forms'
            : videosComplete
              ? 'quiz'
              : 'videos',
  };
}
