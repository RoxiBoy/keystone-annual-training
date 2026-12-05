export interface Employee {
  employeeId: string;
  fullName: string;
  firstName: string;
  lastName: string;
  status: string;
  email: string | null;
  phone: string | null;
  folderName: string | null;
  folderId: string | null;
  hasTrainingCode: boolean;
}

export type StepState = 'complete' | 'in_progress' | 'available' | 'locked' | 'not_started';

export interface TrainingStep {
  key: string;
  label: string;
  state: StepState;
  detail: string;
}

export interface TrainingSnapshot {
  employee: Employee;
  year: number;
  assigned: boolean;
  status: string;
  assignedDate: string | null;
  dueDate: string | null;
  quizScore: number | null;
  certificateIssued: boolean;
  steps: TrainingStep[];
  nextAction: string;
}

export interface TrainingVideo {
  key: string;
  title: string;
  topic: string;
  sequence: number;
  required: boolean;
  fileName: string;
  sizeBytes: number | null;
  mimeType: string | null;
  itemId: string;
  webUrl: string | null;
}

export interface PlaybackGrant {
  key: string;
  title: string;
  fileName: string;
  url: string;
  expiresAt: string;
  mimeType: string | null;
}

export interface VideoProgress {
  itemId: string;
  employeeId: string;
  trainingYear: number;
  videoKey: string;
  videoVersion: string | null;
  positionSeconds: number;
  watchedSeconds: number;
  progressPercent: number;
  completed: boolean;
  completedAt: string | null;
  lastWatchedAt: string | null;
  playCount: number;
  deviceClass: string | null;
}

export interface VideoProgressUpdate {
  positionSeconds: number;
  durationSeconds?: number;
  watchedSeconds?: number;
  progressPercent?: number;
  completed?: boolean;
  playCount?: number;
  deviceClass?: 'mobile' | 'tablet' | 'desktop';
}

export interface VideoLibrary {
  videos: TrainingVideo[];
  progress: Record<string, VideoProgress>;
  progressAvailable: boolean;
  progressNote: string;
  completedCount: number;
  totalCount: number;
}

export interface FormDefinition {
  key: string;
  name: string;
  shortName: string;
  description: string;
  sensitive: boolean;
  status: string;
}

export interface CertificateGate {
  key: string;
  label: string;
  met: boolean;
}

export interface CertificateState {
  eligible: boolean;
  issued: boolean;
  certificateLink: string | null;
  gates: CertificateGate[];
}

export type QuizChoiceKey = 'A' | 'B' | 'C' | 'D';

export interface QuizChoice {
  key: QuizChoiceKey;
  text: string;
}

export interface QuizQuestionView {
  id: string;
  sequence: number;
  topic: string;
  text: string;
  scored: boolean;
  choices: QuizChoice[];
}

export type QuizAnswers = Record<string, string>;

export interface QuizAttemptSummary {
  id: string;
  attemptNumber: number;
  status: 'In Progress' | 'Submitted' | 'Expired' | 'Voided';
  quizVersion: string;
  startedAt: string;
  expiresAt: string;
  submittedAt: string | null;
  score: number | null;
  passed: boolean;
}

export interface QuizState {
  available: boolean;
  canStart: boolean;
  reason: string | null;
  reasonCode: string | null;
  passMarkPercent: number;
  maxAttempts: number;
  attemptsUsed: number;
  attemptsRemaining: number;
  cooldownUntil: string | null;
  activeAttemptId: string | null;
  lastResult: { score: number; passed: boolean; submittedAt: string } | null;
  bestScore: number | null;
  passed: boolean;
  questionCount: number;
  scoredCount: number;
  version: string;
  contentStatus: 'draft-pending-approval' | 'approved';
  videoCompletedCount: number;
  videoTotalCount: number;
}

export interface QuizStartResponse {
  attempt: QuizAttemptSummary;
  questions: QuizQuestionView[];
  answers: QuizAnswers;
}

export interface QuizTopicResult {
  topic: string;
  correct: number;
  total: number;
}

export interface QuizResult {
  attemptId: string;
  score: number;
  passed: boolean;
  correctCount: number;
  totalScored: number;
  earnedPoints: number;
  totalPoints: number;
  passMarkPercent: number;
  attemptsUsed: number;
  attemptsRemaining: number;
  cooldownUntil: string | null;
  submittedAt: string | null;
  topics: QuizTopicResult[];
}

export interface QuizAttemptDetail extends QuizStartResponse {
  result: QuizResult | null;
}

export interface AdminDashboard {
  year: number;
  rosterCount: number;
  activeCount: number;
  folderCount: number;
  matchedFolderCount: number;
  unmatchedFolderCount: number;
  missingEmailCount: number;
  missingRosterCodeCount: number;
  trackerCount: number;
  completeCount: number;
  overdueCount: number;
  videoCount: number;
  quizQuestionCount: number;
  writesPerformed: boolean;
}

export interface AdminEmployee extends Employee {
  folderMatched: boolean;
  codeSource: string | null;
}

export interface ReadinessReport {
  rosterCount: number;
  folderCount: number;
  missingEmail: string[];
  missingFolder: string[];
  missingRosterCode: string[];
  unmatchedFolders: string[];
}

export interface TrackerRecord {
  itemId: string;
  employeeId: string;
  employeeName: string;
  employeeEmail: string | null;
  trainingYear: number;
  employmentStatus: string;
  trainingStatus: string;
  videoCompleted: boolean;
  attemptCount: number;
  latestCount: number | null;
  finalPassed: boolean;
  formsSigned: boolean;
  acknowledgementSigned: boolean;
  certificateIssued: boolean;
  dueDate: string | null;
}

export interface QuizQuestion {
  id: string;
  sequence: number;
  text: string;
  type: string;
  choices: Array<{ key: string; text: string }>;
  active: boolean;
  version: string;
}
