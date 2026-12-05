import assert from 'node:assert/strict';
import { getFormDefinition, type FormAnswers } from '../config/forms.js';
import type { GraphClient } from '../graph/client.js';
import type { ListItem, SharePointList, SiteService } from '../graph/site.js';
import { FormService } from '../repositories/forms.js';
import type { AuditRecordInput } from '../repositories/audit.js';
import type { AuditService } from '../repositories/audit.js';

const YEAR = 2026;
const EMPLOYEE_ID = 'E001';
const EMPLOYEE_NAME = 'Test Employee';
const LIST_NAME = 'AT TB Screening';

interface FakeItem {
  id: string;
  fields: Record<string, unknown>;
  createdDateTime: string;
  lastModifiedDateTime: string;
}

const items: FakeItem[] = [];
const auditEvents: AuditRecordInput[] = [];
let nextId = 1;
let clock = Date.parse('2026-06-01T12:00:00.000Z');

function now(): string {
  clock += 1000;
  return new Date(clock).toISOString();
}

const list: SharePointList = {
  id: 'list-tb-screening',
  name: LIST_NAME,
  displayName: LIST_NAME,
};

const site = {
  async findListByName(name: string): Promise<SharePointList | null> {
    return name === LIST_NAME ? list : null;
  },
  async createListItem(
    _listId: string,
    fields: Record<string, unknown>,
  ): Promise<ListItem<Record<string, unknown>>> {
    const timestamp = now();
    const item: FakeItem = {
      id: `item-${nextId++}`,
      fields: { ...fields },
      createdDateTime: timestamp,
      lastModifiedDateTime: timestamp,
    };
    items.push(item);
    return {
      id: item.id,
      fields: item.fields,
      createdDateTime: item.createdDateTime,
      lastModifiedDateTime: item.lastModifiedDateTime,
    };
  },
  async updateListItemFields(
    _listId: string,
    itemId: string,
    fields: Record<string, unknown>,
  ): Promise<void> {
    const item = items.find((candidate) => candidate.id === itemId);
    if (!item) throw new Error(`Item ${itemId} not found`);
    Object.assign(item.fields, fields);
    item.lastModifiedDateTime = now();
  },
} as unknown as SiteService;

const graph = {
  async *paginate<T>(): AsyncGenerator<T> {
    for (const item of items) {
      yield {
        id: item.id,
        fields: item.fields,
        createdDateTime: item.createdDateTime,
        lastModifiedDateTime: item.lastModifiedDateTime,
      } as T;
    }
  },
} as unknown as GraphClient;

const audit = {
  async record(input: AuditRecordInput): Promise<boolean> {
    auditEvents.push(input);
    return true;
  },
} as unknown as AuditService;

function validAnswers(): FormAnswers {
  return {
    DOB: '1990-01-01',
    ScreeningDate: '2026-06-01',
    Q01_Cough3Weeks: 'No',
    Q02_CoughBlood: 'No',
    Q03_WeightLoss: 'No',
    Q04_Fever: 'No',
    Q05_NightSweats: 'No',
    Q06_Fatigue: 'No',
    Q07_ChestPain: 'No',
    Q08_CloseContact: 'No',
    Q09_ProviderToldTB: 'No',
    Q10_TravelHighTB: 'No',
    Q11_Explanation: '',
    Q12_TestStatus: 'No TB test currently required',
    Q13_TestDate: '',
    Q14_TestResult: '',
    Q15_Attestation:
      'I certify that the information I provided is true and complete to the best of my knowledge.',
    signatureName: EMPLOYEE_NAME,
    signatureDate: '2026-06-01',
  };
}

async function main(): Promise<void> {
  const form = getFormDefinition('tb-screening');
  assert.ok(form);

  const service = new FormService(graph, site, audit);

  // ---- Missing lists are reported, not thrown ----
  const empty = await service.summary(EMPLOYEE_ID, YEAR);
  assert.equal(empty.statuses['tb-screening']?.status, 'not_started');
  assert.equal(empty.statuses['tb-risk']?.status, 'not_provisioned');
  assert.equal(empty.statuses['tb-risk']?.provisioned, false);
  assert.equal(empty.provisionedCount, 1);

  // ---- Draft create and update ----
  const draft = await service.saveDraft(form, EMPLOYEE_ID, YEAR, EMPLOYEE_NAME, {
    Q01_Cough3Weeks: 'No',
  });
  assert.equal(draft.status, 'Draft');
  assert.equal(draft.answers.Q01_Cough3Weeks, '');
  assert.equal(draft.draftAnswers.Q01_Cough3Weeks, 'No');
  assert.equal(items.length, 1);

  const updated = await service.saveDraft(form, EMPLOYEE_ID, YEAR, EMPLOYEE_NAME, {
    Q01_Cough3Weeks: 'Yes',
  });
  assert.equal(updated.recordId, draft.recordId, 'draft updates the same row');
  assert.equal(items.length, 1, 'no duplicate draft row');
  assert.equal(updated.draftAnswers.Q01_Cough3Weeks, 'Yes');

  let summary = await service.summary(EMPLOYEE_ID, YEAR);
  assert.equal(summary.statuses['tb-screening']?.status, 'draft');
  assert.equal(summary.statuses['tb-screening']?.provisioned, true);

  // ---- Submit updates the draft in place and stores typed answers ----
  const submitted = await service.submit(
    form,
    EMPLOYEE_ID,
    YEAR,
    EMPLOYEE_NAME,
    validAnswers(),
    { dueDate: '2026-12-31T23:59:59.000Z' },
  );
  assert.equal(submitted.status, 'Submitted');
  assert.equal(submitted.recordId, draft.recordId, 'submit keeps the draft record id');
  assert.equal(submitted.answers.Q01_Cough3Weeks, 'No');
  assert.ok(submitted.contentHash);
  assert.equal(items.length, 1, 'submit does not create a duplicate row');
  assert.equal(items[0]!.fields.Status, 'Submitted');
  assert.equal(items[0]!.fields.Q01_Cough3Weeks, 'No');
  assert.equal(items[0]!.fields.DraftAnswersJSON, '{}');
  assert.ok(String(items[0]!.fields.AnswersJSON).includes('signatureName'));
  assert.ok(auditEvents.some((event) => event.eventType === 'Form Submitted'));

  summary = await service.summary(EMPLOYEE_ID, YEAR);
  assert.equal(summary.statuses['tb-screening']?.status, 'submitted');
  assert.equal(summary.healthComplete, false, 'other health forms are still missing');

  // ---- Submitted rows are immutable and repeated submits are idempotent ----
  await assert.rejects(
    () =>
      service.saveDraft(form, EMPLOYEE_ID, YEAR, EMPLOYEE_NAME, {
        Q01_Cough3Weeks: 'Yes',
      }),
    (error: unknown) =>
      typeof error === 'object' &&
      error !== null &&
      (error as { code?: string }).code === 'FORM_ALREADY_SUBMITTED',
  );

  const repeat = await service.submit(
    form,
    EMPLOYEE_ID,
    YEAR,
    EMPLOYEE_NAME,
    { Q01_Cough3Weeks: 'Yes' },
    {},
  );
  assert.equal(repeat.recordId, submitted.recordId);
  assert.equal(repeat.status, 'Submitted');
  assert.equal(items.length, 1);

  // ---- Rejected responses can be corrected with a new version ----
  const rejected = items[0]!;
  rejected.fields.Status = 'Rejected';
  rejected.fields.RejectionReason = 'Please correct the screening date.';
  rejected.fields.SubmittedAt = '2026-05-01T12:00:00.000Z';
  rejected.lastModifiedDateTime = '2026-05-01T12:00:00.000Z';

  const correction = await service.saveDraft(form, EMPLOYEE_ID, YEAR, EMPLOYEE_NAME, {
    Q01_Cough3Weeks: 'No',
    ScreeningDate: '2026-06-01',
  });
  assert.notEqual(correction.recordId, submitted.recordId);
  assert.equal(correction.status, 'Draft');
  assert.equal(correction.supersedesRecordId, submitted.recordId);
  assert.equal(items.length, 2, 'a correction creates a new version');

  summary = await service.summary(EMPLOYEE_ID, YEAR);
  assert.equal(
    summary.statuses['tb-screening']?.status,
    'draft',
    'the newer draft wins over the older rejected row',
  );

  // ---- The correction submits as a new immutable version ----
  const resubmitted = await service.submit(
    form,
    EMPLOYEE_ID,
    YEAR,
    EMPLOYEE_NAME,
    validAnswers(),
    {},
    {},
  );
  assert.equal(resubmitted.status, 'Submitted');
  assert.equal(resubmitted.recordId, correction.recordId);
  assert.equal(resubmitted.supersedesRecordId, submitted.recordId);
  assert.equal(items.length, 2);
  assert.ok(
    auditEvents.some(
      (event) =>
        event.eventType === 'Form Submitted' &&
        (event.details as { resubmission?: boolean } | undefined)?.resubmission === true,
    ),
  );

  // ---- Summary is scoped to the employee and year ----
  const otherYear = await service.summary(EMPLOYEE_ID, YEAR + 1);
  assert.equal(otherYear.statuses['tb-screening']?.status, 'not_started');
  const otherEmployee = await service.summary('E999', YEAR);
  assert.equal(otherEmployee.statuses['tb-screening']?.status, 'not_started');

  console.log(
    'PASS form repository: draft upsert, immutable submit, idempotency, rejected resubmission, audit events, and status scoping',
  );
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
