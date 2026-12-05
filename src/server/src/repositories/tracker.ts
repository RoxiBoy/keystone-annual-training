import { env } from '../config/env.js';
import type { GraphClient } from '../graph/client.js';
import type { ListItem, SiteService } from '../graph/site.js';
import { asBoolean, asDateString, asNumber, asString } from './roster.js';

export interface TrackerRecord {
  itemId: string;
  employeeId: string;
  employeeName: string;
  employeeEmail: string | null;
  trainingYear: number;
  employmentStatus: string;
  trainingStatus: string;
  videoCompleted: boolean;
  videoCompletionDate: string | null;
  attemptCount: number;
  latestCount: number | null;
  finalPassed: boolean;
  lastAttemptDate: string | null;
  retrainingRequired: boolean;
  retrainingCompleted: boolean;
  formsSigned: boolean;
  acknowledgementSigned: boolean;
  certificateIssued: boolean;
  certificateLink: string | null;
  completionDate: string | null;
  currentAttemptCycle: number | null;
  assignedDate: string | null;
  dueDate: string | null;
  lastReminderDate: string | null;
  lastReminderLevel: string | null;
  tbScreeningCompleted: boolean;
  hepBFormCompleted: boolean;
  healthStatementCompleted: boolean;
  baselineTbRiskAssessmentComplete: boolean;
}

interface TrackerFields {
  Title?: unknown;
  EmployeeID?: unknown;
  EmployeeName?: unknown;
  EmployeeEmail?: unknown;
  TrainingYear?: unknown;
  EmploymentStatus?: unknown;
  TrainingStatus?: unknown;
  VideoCompleted?: unknown;
  VideoCompletionDate?: unknown;
  AttemptCount?: unknown;
  LatestCount?: unknown;
  FinalPassed?: unknown;
  LastAttemptDate?: unknown;
  RetrainingRequired?: unknown;
  RetrainingCompleted?: unknown;
  FormsSigned?: unknown;
  AcknowledgementSigned?: unknown;
  CertificateIssued?: unknown;
  CertificateLink?: unknown;
  CompletionDate?: unknown;
  CurrentAttemptCycle?: unknown;
  AssignedDate?: unknown;
  DueDate?: unknown;
  LastTrainingReminderDate?: unknown;
  LastTrainingReminderLevel?: unknown;
  TBScreeningCompleted?: unknown;
  HepBFormCompleted?: unknown;
  HealthStatementCompleted?: unknown;
  BaselineTBRiskAssessmentComplete?: unknown;
}

function mapTrackerItem(item: ListItem<TrackerFields>): TrackerRecord {
  const fields = item.fields ?? {};
  return {
    itemId: item.id,
    employeeId: asString(fields.EmployeeID).toUpperCase(),
    employeeName: asString(fields.EmployeeName) || asString(fields.Title),
    employeeEmail: asString(fields.EmployeeEmail) || null,
    trainingYear: asNumber(fields.TrainingYear) ?? env.TRAINING_YEAR,
    employmentStatus: asString(fields.EmploymentStatus) || 'Unknown',
    trainingStatus: asString(fields.TrainingStatus) || 'Assigned',
    videoCompleted: asBoolean(fields.VideoCompleted),
    videoCompletionDate: asDateString(fields.VideoCompletionDate),
    attemptCount: asNumber(fields.AttemptCount) ?? 0,
    latestCount: asNumber(fields.LatestCount),
    finalPassed: asBoolean(fields.FinalPassed),
    lastAttemptDate: asDateString(fields.LastAttemptDate),
    retrainingRequired: asBoolean(fields.RetrainingRequired),
    retrainingCompleted: asBoolean(fields.RetrainingCompleted),
    formsSigned: asBoolean(fields.FormsSigned),
    acknowledgementSigned: asBoolean(fields.AcknowledgementSigned),
    certificateIssued: asBoolean(fields.CertificateIssued),
    certificateLink: asString(fields.CertificateLink) || null,
    completionDate: asDateString(fields.CompletionDate),
    currentAttemptCycle: asNumber(fields.CurrentAttemptCycle),
    assignedDate: asDateString(fields.AssignedDate),
    dueDate: asDateString(fields.DueDate),
    lastReminderDate: asDateString(fields.LastTrainingReminderDate),
    lastReminderLevel: asString(fields.LastTrainingReminderLevel) || null,
    tbScreeningCompleted: asBoolean(fields.TBScreeningCompleted),
    hepBFormCompleted: asBoolean(fields.HepBFormCompleted),
    healthStatementCompleted: asBoolean(fields.HealthStatementCompleted),
    baselineTbRiskAssessmentComplete: asBoolean(fields.BaselineTBRiskAssessmentComplete),
  };
}

export class TrackerService {
  private cache?: { at: number; records: TrackerRecord[] };

  constructor(
    private readonly graph: GraphClient,
    private readonly site: SiteService,
  ) {}

  async listRecords(force = false): Promise<TrackerRecord[]> {
    if (!force && this.cache && Date.now() - this.cache.at < 60_000) {
      return this.cache.records;
    }

    const list = await this.site.getListByName(env.TRACKER_LIST_NAME);
    const records: TrackerRecord[] = [];

    for await (const item of this.graph.paginate<ListItem<TrackerFields>>(
      `/sites/${env.SITE_ID}/lists/${list.id}/items`,
      { $expand: 'fields', $top: 999 },
    )) {
      records.push(mapTrackerItem(item));
    }

    this.cache = { at: Date.now(), records };
    return records;
  }

  async find(employeeId: string, year = env.TRAINING_YEAR): Promise<TrackerRecord | null> {
    const normalized = employeeId.trim().toUpperCase();
    const records = await this.listRecords();
    return (
      records.find(
        (record) => record.employeeId === normalized && record.trainingYear === year,
      ) ?? null
    );
  }
}
