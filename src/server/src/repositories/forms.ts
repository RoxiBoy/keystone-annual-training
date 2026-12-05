import { createHash, randomUUID } from 'node:crypto';
import { env } from '../config/env.js';
import {
  ACKNOWLEDGMENT_FORM_KEY,
  FORM_DEFINITIONS,
  HEALTH_FORM_KEYS,
  getFormDefinition,
  validateForm,
  type FormAnswerValue,
  type FormAnswers,
  type FormDefinition,
  type FormFieldDefinition,
  type FormValidationResult,
} from '../config/forms.js';
import type { GraphClient } from '../graph/client.js';
import type { ListItem, SiteService } from '../graph/site.js';
import { AppError, NotProvisionedError } from '../lib/errors.js';
import { asDateString, asNumber, asString } from './roster.js';
import type { AuditService } from './audit.js';

export type FormResponseStatus = 'Draft' | 'Submitted' | 'Validated' | 'Rejected' | 'Superseded';

export type FormAppStatus =
  | 'not_provisioned'
  | 'not_started'
  | 'draft'
  | 'submitted'
  | 'validated'
  | 'rejected'
  | 'superseded';

export interface FormResponseRecord {
  itemId: string;
  recordId: string;
  formKey: string;
  employeeId: string;
  employeeName: string;
  trainingYear: number;
  formVersion: string;
  status: FormResponseStatus;
  submittedAt: string | null;
  signatureName: string | null;
  signatureDate: string | null;
  pdfLink: string | null;
  contentHash: string | null;
  reviewFlags: string[];
  answers: FormAnswers;
  draftAnswers: FormAnswers;
  validatedBy: string | null;
  validatedAt: string | null;
  validationNotes: string | null;
  rejectionReason: string | null;
  supersedesRecordId: string | null;
  modifiedAt: string;
}

export interface FormStatusView {
  key: string;
  name: string;
  shortName: string;
  description: string;
  sensitive: boolean;
  version: string;
  contentStatus: FormDefinition['contentStatus'];
  provisioned: boolean;
  status: FormAppStatus;
  submittedAt: string | null;
  validatedAt: string | null;
  reviewFlags: string[];
  recordId: string | null;
}

export interface FormsSummary {
  statuses: Record<string, FormStatusView>;
  healthComplete: boolean;
  acknowledgmentComplete: boolean;
  allComplete: boolean;
  provisionedCount: number;
  totalCount: number;
}

export interface AdminFormRecord {
  itemId: string;
  recordId: string;
  formKey: string;
  formName: string;
  employeeId: string;
  employeeName: string;
  status: FormResponseStatus;
  submittedAt: string | null;
  validatedAt: string | null;
  reviewFlags: string[];
  rejectionReason: string | null;
  contentHash: string | null;
}

export interface FormDetail {
  form: FormDefinition;
  provisioned: boolean;
  status: FormAppStatus;
  record: FormResponseRecord | null;
  answers: FormAnswers;
  readOnly: boolean;
  submittedAt: string | null;
  validatedAt: string | null;
  reviewFlags: string[];
  rejectionReason: string | null;
}

type FormFields = Record<string, unknown>;

function hashValue(value: string | null | undefined): string {
  if (!value) return '';
  return createHash('sha256').update(`${value}:${env.SESSION_SECRET}`).digest('hex').slice(0, 32);
}

function hashContent(
  form: FormDefinition,
  employeeId: string,
  year: number,
  answers: FormAnswers,
): string {
  return createHash('sha256')
    .update(
      JSON.stringify({
        formKey: form.key,
        version: form.version,
        employeeId,
        year,
        answers,
      }),
    )
    .digest('hex');
}

function toGraphDate(value: string): string | null {
  if (!value) return null;
  const parsed = new Date(value.length === 10 ? `${value}T00:00:00.000Z` : value);
  return Number.isNaN(parsed.getTime()) ? value : parsed.toISOString();
}

function parseAnswersJson(value: unknown): FormAnswers {
  const text = asString(value);
  if (!text) return {};
  try {
    const parsed = JSON.parse(text) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const answers: FormAnswers = {};
    for (const [key, entry] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof entry === 'string') answers[key] = entry;
      else if (Array.isArray(entry)) {
        answers[key] = entry.filter((item): item is string => typeof item === 'string');
      }
    }
    return answers;
  } catch {
    return {};
  }
}

function parseFlags(value: unknown): string[] {
  const text = asString(value);
  if (!text) return [];
  return text
    .split(/[;,]/)
    .map((entry) => entry.trim())
    .filter(Boolean);
}

function answerFromField(field: FormFieldDefinition, fields: FormFields): FormAnswerValue {
  const raw = fields[field.column];

  if (field.type === 'multichoice') {
    if (Array.isArray(raw)) return raw.map((entry) => String(entry));
    const text = asString(raw);
    if (!text) return [];
    try {
      const parsed = JSON.parse(text) as unknown;
      if (Array.isArray(parsed)) return parsed.map((entry) => String(entry));
    } catch {
      // Fall through to delimited text.
    }
    return text
      .split(/[;,]/)
      .map((entry) => entry.trim())
      .filter(Boolean);
  }

  const text = asString(raw);
  if (!text) return '';
  if (field.type === 'date') return text.slice(0, 10);
  return text;
}

function mapRecord(item: ListItem<FormFields>, form: FormDefinition): FormResponseRecord {
  const fields = item.fields ?? {};
  const typedAnswers: FormAnswers = {};
  for (const field of form.fields) {
    typedAnswers[field.key] = answerFromField(field, fields);
  }

  const snapshot = parseAnswersJson(fields.AnswersJSON);
  const answers = Object.keys(snapshot).length > 0 ? snapshot : typedAnswers;
  const status = (asString(fields.Status) as FormResponseStatus) || 'Draft';
  const recordId = asString(fields.RecordID) || asString(fields.Title) || item.id;

  return {
    itemId: item.id,
    recordId,
    formKey: asString(fields.FormKey) || form.key,
    employeeId: asString(fields.EmployeeID).toUpperCase(),
    employeeName: asString(fields.EmployeeName),
    trainingYear: asNumber(fields.TrainingYear) ?? env.TRAINING_YEAR,
    formVersion: asString(fields.FormVersion) || form.version,
    status,
    submittedAt: asDateString(fields.SubmittedAt),
    signatureName: asString(fields.SignatureName) || null,
    signatureDate: asDateString(fields.SignatureDate)?.slice(0, 10) ?? null,
    pdfLink: asString(fields.PDFLink) || null,
    contentHash: asString(fields.ContentHash) || null,
    reviewFlags: parseFlags(fields.ReviewFlags),
    answers,
    draftAnswers: parseAnswersJson(fields.DraftAnswersJSON),
    validatedBy: asString(fields.ValidatedBy) || null,
    validatedAt: asDateString(fields.ValidatedAt),
    validationNotes: asString(fields.ValidationNotes) || null,
    rejectionReason: asString(fields.RejectionReason) || null,
    supersedesRecordId: asString(fields.SupersedesRecordID) || null,
    modifiedAt:
      asDateString(fields.Modified) ||
      item.lastModifiedDateTime ||
      asDateString(fields.Created) ||
      item.createdDateTime ||
      asDateString(fields.SubmittedAt) ||
      '',
  };
}

function toAppStatus(status: FormResponseStatus): FormAppStatus {
  switch (status) {
    case 'Draft':
      return 'draft';
    case 'Submitted':
      return 'submitted';
    case 'Validated':
      return 'validated';
    case 'Rejected':
      return 'rejected';
    case 'Superseded':
      return 'superseded';
    default:
      return 'not_started';
  }
}

export function isCompleteStatus(status: FormAppStatus | undefined): boolean {
  return status === 'submitted' || status === 'validated';
}

function toColumnValue(field: FormFieldDefinition, value: FormAnswerValue): unknown {
  if (Array.isArray(value)) return value.join('; ');
  const text = value ?? '';
  if (field.type === 'date') return text ? toGraphDate(text) : null;
  return text;
}

/** Public shape sent to the browser: no internal column names or review rules. */
export function toPublicFormDefinition(form: FormDefinition) {
  return {
    key: form.key,
    name: form.name,
    shortName: form.shortName,
    description: form.description,
    sensitive: form.sensitive,
    version: form.version,
    contentStatus: form.contentStatus,
    fields: form.fields.map((field) => ({
      key: field.key,
      label: field.label,
      type: field.type,
      required: field.required ?? false,
      options: field.options ?? [],
      requiredWhen: field.requiredWhen,
      visibleWhen: field.visibleWhen,
      help: field.help,
      maxLength: field.maxLength,
      requireAll: field.requireAll,
      mustEqual: field.mustEqual,
    })),
  };
}

export function toPublicFormRecord(record: FormResponseRecord) {
  return {
    recordId: record.recordId,
    formKey: record.formKey,
    status: record.status,
    submittedAt: record.submittedAt,
    validatedAt: record.validatedAt,
    signatureName: record.signatureName,
    signatureDate: record.signatureDate,
    pdfLink: record.pdfLink,
    reviewFlags: record.reviewFlags,
    rejectionReason: record.rejectionReason,
    contentHash: record.contentHash,
  };
}

export class FormService {
  /** Serializes draft and submit writes per employee, year, and form. */
  private readonly locks = new Map<string, Promise<unknown>>();

  constructor(
    private readonly graph: GraphClient,
    private readonly site: SiteService,
    private readonly audit: AuditService,
  ) {}

  async summary(employeeId: string, year: number = env.TRAINING_YEAR): Promise<FormsSummary> {
    const statuses: Record<string, FormStatusView> = {};

    for (const form of FORM_DEFINITIONS) {
      const { listId, record } = await this.latestForEmployee(form, employeeId, year);
      const provisioned = Boolean(listId);
      const status: FormAppStatus = provisioned
        ? record
          ? toAppStatus(record.status)
          : 'not_started'
        : 'not_provisioned';

      statuses[form.key] = {
        key: form.key,
        name: form.name,
        shortName: form.shortName,
        description: form.description,
        sensitive: form.sensitive,
        version: form.version,
        contentStatus: form.contentStatus,
        provisioned,
        status,
        submittedAt: record?.submittedAt ?? null,
        validatedAt: record?.validatedAt ?? null,
        reviewFlags: record?.reviewFlags ?? [],
        recordId: record?.recordId ?? null,
      };
    }

    const healthComplete = HEALTH_FORM_KEYS.every((key) => isCompleteStatus(statuses[key]?.status));
    const acknowledgmentComplete = isCompleteStatus(statuses[ACKNOWLEDGMENT_FORM_KEY]?.status);
    const provisionedCount = Object.values(statuses).filter((status) => status.provisioned).length;

    return {
      statuses,
      healthComplete,
      acknowledgmentComplete,
      allComplete: healthComplete && acknowledgmentComplete,
      provisionedCount,
      totalCount: FORM_DEFINITIONS.length,
    };
  }

  async getDetail(
    form: FormDefinition,
    employeeId: string,
    year: number = env.TRAINING_YEAR,
  ): Promise<FormDetail> {
    const { listId, record } = await this.latestForEmployee(form, employeeId, year);
    const provisioned = Boolean(listId);
    const status: FormAppStatus = provisioned
      ? record
        ? toAppStatus(record.status)
        : 'not_started'
      : 'not_provisioned';
    const readOnly = Boolean(
      record && ['Submitted', 'Validated', 'Superseded'].includes(record.status),
    );
    const answers = record
      ? record.status === 'Draft'
        ? record.draftAnswers
        : record.answers
      : {};

    return {
      form,
      provisioned,
      status,
      record,
      answers,
      readOnly,
      submittedAt: record?.submittedAt ?? null,
      validatedAt: record?.validatedAt ?? null,
      reviewFlags: record?.reviewFlags ?? [],
      rejectionReason: record?.rejectionReason ?? null,
    };
  }

  async saveDraft(
    form: FormDefinition,
    employeeId: string,
    year: number,
    employeeName: string,
    answers: FormAnswers,
    options: { ip?: string; userAgent?: string; correlationId?: string } = {},
  ): Promise<FormResponseRecord> {
    const list = await this.site.findListByName(form.listName);
    if (!list) {
      throw new NotProvisionedError(
        `The ${form.shortName} response list has not been provisioned yet. Please contact the Keystone office.`,
      );
    }

    const normalized = employeeId.trim().toUpperCase();
    const clean = this.cleanAnswers(form, answers);

    return this.withLock(`${normalized}:${year}:${form.key}`, async () => {
      const { record: latest } = await this.latestForEmployee(form, normalized, year);

      if (latest && (latest.status === 'Submitted' || latest.status === 'Validated')) {
        throw new AppError(
          409,
          'FORM_ALREADY_SUBMITTED',
          'This form was already submitted. Contact the Keystone office if it needs a correction.',
        );
      }

      const now = new Date().toISOString();

      if (latest && latest.status === 'Draft') {
        await this.site.updateListItemFields(list.id, latest.itemId, {
          EmployeeName: employeeName,
          DraftAnswersJSON: JSON.stringify(clean),
          Status: 'Draft',
        });
        latest.employeeName = employeeName;
        latest.draftAnswers = clean;
        latest.modifiedAt = now;
        await this.auditDraft(form, normalized, year, latest.recordId, options);
        return latest;
      }

      const recordId = randomUUID();
      const fields: FormFields = {
        Title: recordId,
        RecordID: recordId,
        EmployeeID: normalized,
        EmployeeName: employeeName,
        TrainingYear: year,
        FormKey: form.key,
        FormVersion: form.version,
        Status: 'Draft',
        DraftAnswersJSON: JSON.stringify(clean),
        SupersedesRecordID: latest?.recordId ?? null,
        IPHash: hashValue(options.ip),
        UserAgentHash: hashValue(options.userAgent),
      };

      const created = await this.site.createListItem(list.id, fields);
      const record = mapRecord({ id: created.id, fields }, form);
      await this.auditDraft(form, normalized, year, record.recordId, options);
      return record;
    });
  }

  async submit(
    form: FormDefinition,
    employeeId: string,
    year: number,
    employeeName: string,
    rawAnswers: FormAnswers,
    context: { dueDate?: string | null },
    options: { ip?: string; userAgent?: string; correlationId?: string } = {},
  ): Promise<FormResponseRecord> {
    const list = await this.site.findListByName(form.listName);
    if (!list) {
      throw new NotProvisionedError(
        `The ${form.shortName} response list has not been provisioned yet. Please contact the Keystone office.`,
      );
    }

    const normalized = employeeId.trim().toUpperCase();

    return this.withLock(`${normalized}:${year}:${form.key}`, async () => {
      const { record: latest } = await this.latestForEmployee(form, normalized, year);

      // Submitted responses are immutable. A repeat submit is idempotent.
      if (latest && (latest.status === 'Submitted' || latest.status === 'Validated')) {
        return latest;
      }

      const now = new Date();
      const validation: FormValidationResult = validateForm(form, rawAnswers, {
        fullName: employeeName,
        employeeId: normalized,
        dueDate: context.dueDate,
        submittedAt: now,
        isResubmission: latest?.status === 'Rejected' || latest?.status === 'Superseded',
      });

      if (!validation.ok) {
        throw new AppError(422, 'FORM_INVALID', 'Please correct the highlighted fields.', {
          fields: validation.errors,
          flags: validation.flags,
        });
      }

      const fields = this.buildSubmittedFields(
        form,
        normalized,
        employeeName,
        year,
        validation,
        now,
        options,
      );

      if (latest && latest.status === 'Draft') {
        fields.RecordID = latest.recordId;
        fields.Title = latest.recordId;
        fields.SupersedesRecordID = latest.supersedesRecordId;
        await this.site.updateListItemFields(list.id, latest.itemId, fields);
        const record = mapRecord({ id: latest.itemId, fields }, form);
        await this.auditSubmit(
          form,
          normalized,
          year,
          record,
          latest.supersedesRecordId,
          options,
        );
        return record;
      }

      const recordId = randomUUID();
      fields.Title = recordId;
      fields.RecordID = recordId;
      fields.SupersedesRecordID = latest?.recordId ?? null;

      const created = await this.site.createListItem(list.id, fields);
      const record = mapRecord({ id: created.id, fields }, form);
      await this.auditSubmit(form, normalized, year, record, latest?.recordId ?? null, options);
      return record;
    });
  }

  async review(
    formKey: string,
    employeeId: string,
    year: number,
    action: 'validate' | 'reject',
    actor: string,
    notes: string | null = null,
  ): Promise<FormResponseRecord> {
    const form = getFormDefinition(formKey);
    if (!form) throw new AppError(404, 'FORM_NOT_FOUND', 'That annual form was not found.');

    const list = await this.site.findListByName(form.listName);
    if (!list) {
      throw new NotProvisionedError(
        `The ${form.shortName} response list has not been provisioned yet.`,
      );
    }

    const normalized = employeeId.trim().toUpperCase();
    const { record } = await this.latestForEmployee(form, normalized, year);
    if (!record) {
      throw new AppError(404, 'FORM_RESPONSE_NOT_FOUND', 'No response was found for that employee.');
    }
    if (record.status !== 'Submitted' && record.status !== 'Rejected') {
      throw new AppError(
        409,
        'FORM_NOT_REVIEWABLE',
        `This form is ${record.status} and cannot be reviewed.`,
      );
    }

    const now = new Date().toISOString();
    const fields: FormFields =
      action === 'validate'
        ? {
            Status: 'Validated',
            ValidatedBy: actor,
            ValidatedAt: now,
            ValidationNotes: notes,
            RejectionReason: null,
          }
        : {
            Status: 'Rejected',
            ValidatedBy: actor,
            ValidatedAt: now,
            ValidationNotes: notes,
            RejectionReason: notes ?? 'Please correct this form and submit it again.',
          };

    await this.site.updateListItemFields(list.id, record.itemId, fields);
    await this.audit.record({
      eventType: action === 'validate' ? 'Form Validated' : 'Form Rejected',
      actorType: 'Admin',
      actorId: actor,
      targetEmployeeId: normalized,
      trainingYear: year,
      details: { formKey, recordId: record.recordId, notes },
    });

    return {
      ...record,
      status: action === 'validate' ? 'Validated' : 'Rejected',
      validatedBy: actor,
      validatedAt: now,
      validationNotes: notes,
      rejectionReason:
        action === 'reject' ? (notes ?? 'Please correct this form and submit it again.') : null,
      modifiedAt: now,
    };
  }

  async listAll(year: number = env.TRAINING_YEAR): Promise<AdminFormRecord[]> {
    const records: AdminFormRecord[] = [];

    for (const form of FORM_DEFINITIONS) {
      const list = await this.site.findListByName(form.listName);
      if (!list) continue;

      for await (const item of this.graph.paginate<ListItem<FormFields>>(
        `/sites/${env.SITE_ID}/lists/${list.id}/items`,
        { $expand: 'fields', $top: 999 },
      )) {
        const record = mapRecord(item, form);
        if (record.trainingYear !== year) continue;
        records.push({
          itemId: record.itemId,
          recordId: record.recordId,
          formKey: form.key,
          formName: form.name,
          employeeId: record.employeeId,
          employeeName: record.employeeName,
          status: record.status,
          submittedAt: record.submittedAt,
          validatedAt: record.validatedAt,
          reviewFlags: record.reviewFlags,
          rejectionReason: record.rejectionReason,
          contentHash: record.contentHash,
        });
      }
    }

    return records.sort((a, b) => {
      const left = `${a.employeeId}:${a.formKey}`;
      const right = `${b.employeeId}:${b.formKey}`;
      return left.localeCompare(right);
    });
  }

  private buildSubmittedFields(
    form: FormDefinition,
    employeeId: string,
    employeeName: string,
    year: number,
    validation: FormValidationResult,
    submittedAt: Date,
    options: { ip?: string; userAgent?: string },
  ): FormFields {
    const fields: FormFields = {
      EmployeeID: employeeId,
      EmployeeName: employeeName,
      TrainingYear: year,
      FormKey: form.key,
      FormVersion: form.version,
      Status: 'Submitted',
      SubmittedAt: submittedAt.toISOString(),
      SignatureName: asString(validation.answers.signatureName) || null,
      SignatureDate: toGraphDate(asString(validation.answers.signatureDate)),
      ContentHash: hashContent(form, employeeId, year, validation.answers),
      ReviewFlags: validation.flags.join('; '),
      AnswersJSON: JSON.stringify(validation.answers),
      DraftAnswersJSON: '{}',
      IPHash: hashValue(options.ip),
      UserAgentHash: hashValue(options.userAgent),
    };

    for (const field of form.fields) {
      if (field.common) continue;
      if (!(field.key in validation.answers)) continue;
      fields[field.column] = toColumnValue(field, validation.answers[field.key]);
    }

    return fields;
  }

  private cleanAnswers(form: FormDefinition, answers: FormAnswers): FormAnswers {
    const allowed = new Set(form.fields.map((field) => field.key));
    const clean: FormAnswers = {};
    for (const [key, value] of Object.entries(answers)) {
      if (!allowed.has(key)) continue;
      if (Array.isArray(value)) {
        clean[key] = value.map((entry) => entry.trim()).filter(Boolean);
      } else if (typeof value === 'string') {
        clean[key] = value.trim();
      }
    }
    return clean;
  }

  private async latestForEmployee(
    form: FormDefinition,
    employeeId: string,
    year: number,
  ): Promise<{ listId: string | null; record: FormResponseRecord | null }> {
    const list = await this.site.findListByName(form.listName);
    if (!list) return { listId: null, record: null };

    const normalized = employeeId.trim().toUpperCase();
    const records: FormResponseRecord[] = [];

    for await (const item of this.graph.paginate<ListItem<FormFields>>(
      `/sites/${env.SITE_ID}/lists/${list.id}/items`,
      { $expand: 'fields', $top: 999 },
    )) {
      const fields = item.fields ?? {};
      if (asString(fields.EmployeeID).toUpperCase() !== normalized) continue;
      if ((asNumber(fields.TrainingYear) ?? env.TRAINING_YEAR) !== year) continue;
      const formKey = asString(fields.FormKey);
      if (formKey && formKey !== form.key) continue;
      records.push(mapRecord(item, form));
    }

    records.sort((a, b) => {
      const aTime = new Date(a.modifiedAt || a.submittedAt || 0).getTime();
      const bTime = new Date(b.modifiedAt || b.submittedAt || 0).getTime();
      return aTime - bTime;
    });

    return { listId: list.id, record: records.at(-1) ?? null };
  }

  private async auditDraft(
    form: FormDefinition,
    employeeId: string,
    year: number,
    recordId: string,
    options: { ip?: string; userAgent?: string; correlationId?: string },
  ): Promise<void> {
    await this.audit.record({
      eventType: 'Form Draft Saved',
      actorType: 'Employee',
      actorId: employeeId,
      targetEmployeeId: employeeId,
      trainingYear: year,
      ip: options.ip,
      userAgent: options.userAgent,
      correlationId: options.correlationId,
      details: { formKey: form.key, recordId, version: form.version },
    });
  }

  private async auditSubmit(
    form: FormDefinition,
    employeeId: string,
    year: number,
    record: FormResponseRecord,
    previousRecordId: string | null,
    options: { ip?: string; userAgent?: string; correlationId?: string },
  ): Promise<void> {
    await this.audit.record({
      eventType: 'Form Submitted',
      actorType: 'Employee',
      actorId: employeeId,
      targetEmployeeId: employeeId,
      trainingYear: year,
      ip: options.ip,
      userAgent: options.userAgent,
      correlationId: options.correlationId,
      details: {
        formKey: form.key,
        recordId: record.recordId,
        version: form.version,
        flags: record.reviewFlags,
        resubmission: Boolean(previousRecordId),
      },
    });
  }

  private async withLock<T>(key: string, work: () => Promise<T>): Promise<T> {
    const previous = this.locks.get(key) ?? Promise.resolve();
    const next = previous.catch(() => undefined).then(work);
    this.locks.set(key, next);
    try {
      return await next;
    } finally {
      if (this.locks.get(key) === next) this.locks.delete(key);
    }
  }
}
