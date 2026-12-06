import type {
  FormAnswers,
  FormDetailResponse,
  FormFieldDefinition,
  FormRecord,
  FormsResponse,
  FormSubmitResult,
  FormTemplate,
} from './types';

/**
 * Preview-only form definitions.
 *
 * These mirror the production field keys so the preview exercises the same
 * renderer, but every answer stays in this browser. No SharePoint list is read
 * or written.
 */
const STORAGE_KEY = 'keystone.demo.forms';
const DEMO_EVENT = 'keystone:progress';

const YES_NO = [
  { value: 'Yes', label: 'Yes' },
  { value: 'No', label: 'No' },
];

const SIGNATURE_FIELDS: FormFieldDefinition[] = [
  {
    key: 'signatureName',
    label: 'Typed signature (full legal name)',
    type: 'signature',
    required: true,
    options: [],
    maxLength: 120,
    help: 'Preview only — nothing is stored outside this browser.',
  },
  {
    key: 'signatureDate',
    label: 'Signature date',
    type: 'date',
    required: true,
    options: [],
  },
];

function yesno(key: string, label: string): FormFieldDefinition {
  return { key, label, type: 'yesno', required: true, options: YES_NO };
}

function choice(key: string, label: string, values: string[]): FormFieldDefinition {
  return {
    key,
    label,
    type: 'choice',
    required: true,
    options: values.map((value) => ({ value, label: value })),
  };
}

const TOPICS = [
  'Prevention of abuse and exploitation of participants',
  'Reporting critical incidents',
  'Participant complaint resolution',
  'Department-issued policies and procedures',
  'Provider Quality Management Plan',
  'Fraud and financial abuse prevention',
];

const ACKNOWLEDGMENT_TOPICS: FormFieldDefinition[] = TOPICS.map((topic, index) => ({
  key: `Q01${String.fromCharCode(97 + index)}_Topic`,
  label: topic,
  type: 'yesno',
  required: true,
  options: YES_NO,
  mustEqual: 'Yes',
}));

export const DEMO_FORM_TEMPLATES: FormTemplate[] = [
  {
    key: 'tb-screening',
    name: 'Annual TB Screening & Symptoms Evaluation',
    shortName: 'TB Screening',
    description: 'Symptom and exposure screening required each year.',
    sensitive: true,
    version: 'preview-sample',
    contentStatus: 'draft-pending-approval',
    fields: [
      { key: 'DOB', label: 'Date of birth', type: 'date', required: true, options: [] },
      { key: 'ScreeningDate', label: 'Screening date', type: 'date', required: true, options: [] },
      yesno('Q01_Cough3Weeks', 'Cough lasting 3 weeks or longer'),
      yesno('Q02_CloseContact', 'Close contact with someone who has active TB'),
      {
        key: 'Q11_Explanation',
        label: 'Explanation for any Yes answer',
        type: 'textarea',
        required: false,
        options: [],
        maxLength: 2000,
        requiredWhen: {
          anyOf: [
            { field: 'Q01_Cough3Weeks', equals: 'Yes' },
            { field: 'Q02_CloseContact', equals: 'Yes' },
          ],
        },
      },
      choice('Q12_TestStatus', 'TB testing status', [
        'No test required',
        'PPD/TST',
        'Blood test',
        'Pending',
      ]),
      choice('Q15_Attestation', 'Attestation', [
        'I certify that the information above is accurate.',
      ]),
      ...SIGNATURE_FIELDS,
    ],
  },
  {
    key: 'tb-risk',
    name: 'Baseline TB Risk Assessment',
    shortName: 'TB Risk Assessment',
    description: 'Baseline risk questions reviewed annually.',
    sensitive: true,
    version: 'preview-sample',
    contentStatus: 'draft-pending-approval',
    fields: [
      { key: 'DOB', label: 'Date of birth', type: 'date', required: true, options: [] },
      { key: 'AssessmentDate', label: 'Assessment date', type: 'date', required: true, options: [] },
      yesno('Q01_BornHighTB', 'Born in a higher-TB country'),
      yesno('Q02_CloseContact', 'Close contact with someone who has active TB'),
      {
        key: 'Q10_Explanation',
        label: 'Explanation for any Yes answer',
        type: 'textarea',
        required: false,
        options: [],
        maxLength: 2000,
        requiredWhen: {
          anyOf: [
            { field: 'Q01_BornHighTB', equals: 'Yes' },
            { field: 'Q02_CloseContact', equals: 'Yes' },
          ],
        },
      },
      choice('Q11_TestMethod', 'Testing method', [
        'No prior test',
        'PPD/TST',
        'Blood test',
      ]),
      ...SIGNATURE_FIELDS,
    ],
  },
  {
    key: 'health-statement',
    name: 'Employee Health Statement',
    shortName: 'Health Statement',
    description: 'Annual statement of health and work restrictions.',
    sensitive: true,
    version: 'preview-sample',
    contentStatus: 'draft-pending-approval',
    fields: [
      { key: 'DOB', label: 'Date of birth', type: 'date', required: true, options: [] },
      { key: 'StatementDate', label: 'Statement date', type: 'date', required: true, options: [] },
      yesno('Q01_ConditionPreventsDuties', 'A condition that prevents you from safely performing your duties'),
      yesno('Q02_CommunicableIllness', 'A communicable illness or symptoms of one'),
      {
        key: 'Q06_Explanation',
        label: 'Explanation for any Yes answer',
        type: 'textarea',
        required: false,
        options: [],
        maxLength: 2000,
        requiredWhen: {
          anyOf: [
            { field: 'Q01_ConditionPreventsDuties', equals: 'Yes' },
            { field: 'Q02_CommunicableIllness', equals: 'Yes' },
          ],
        },
      },
      choice('Q07_Understanding', 'Understanding acknowledgment', [
        'I understand and acknowledge the statements above.',
      ]),
      ...SIGNATURE_FIELDS,
    ],
  },
  {
    key: 'hep-b',
    name: 'Hepatitis B Vaccine Acknowledgment',
    shortName: 'Hepatitis B',
    description: 'Vaccination status, request, or declination.',
    sensitive: true,
    version: 'preview-sample',
    contentStatus: 'draft-pending-approval',
    fields: [
      { key: 'DOB', label: 'Date of birth', type: 'date', required: true, options: [] },
      { key: 'FormDate', label: 'Form date', type: 'date', required: true, options: [] },
      choice('Q01_Status', 'Hepatitis B vaccination status', [
        'Completed',
        'Currently receiving',
        'Request',
        'Decline',
        'Unsure',
      ]),
      {
        key: 'Q02_SeriesCompletedDate',
        label: 'Date the series was completed',
        type: 'date',
        required: false,
        options: [],
        requiredWhen: { field: 'Q01_Status', equals: 'Completed' },
        visibleWhen: { field: 'Q01_Status', equals: 'Completed' },
      },
      {
        key: 'Q06_RequestAck',
        label: 'Vaccination request acknowledgment',
        type: 'choice',
        required: false,
        options: [{ value: 'I request the Hepatitis B vaccination series.', label: 'I request the Hepatitis B vaccination series.' }],
        requiredWhen: { field: 'Q01_Status', equals: 'Request' },
        visibleWhen: { field: 'Q01_Status', equals: 'Request' },
      },
      {
        key: 'Q07_DeclineAck',
        label: 'Vaccination declination acknowledgment',
        type: 'choice',
        required: false,
        options: [{ value: 'I decline the Hepatitis B vaccination series.', label: 'I decline the Hepatitis B vaccination series.' }],
        requiredWhen: { field: 'Q01_Status', equals: 'Decline' },
        visibleWhen: { field: 'Q01_Status', equals: 'Decline' },
      },
      choice('Q08_Attestation', 'Attestation', [
        'I certify that the information above is accurate.',
      ]),
      ...SIGNATURE_FIELDS,
    ],
  },
  {
    key: 'acknowledgment',
    name: 'Annual Training Acknowledgment and Signature',
    shortName: 'Annual Acknowledgment',
    description: 'Confirm the six training topics and sign the annual acknowledgment.',
    sensitive: false,
    version: 'preview-sample',
    contentStatus: 'approved',
    fields: [
      { ...choice('Q00_TrainingYear', 'Training year', ['2026']), mustEqual: '2026' },
      ...ACKNOWLEDGMENT_TOPICS,
      { ...choice('Q02_Acknowledgment', 'Acknowledgment', ['I acknowledge and agree']), mustEqual: 'I acknowledge and agree' },
      {
        key: 'Q03_Comments',
        label: 'Comments (optional)',
        type: 'textarea',
        required: false,
        options: [],
        maxLength: 2000,
      },
      ...SIGNATURE_FIELDS,
    ],
  },
];

interface DemoFormState {
  status: 'Draft' | 'Submitted';
  answers: FormAnswers;
  submittedAt: string | null;
}

type DemoFormStore = Record<string, DemoFormState>;

function readStore(): DemoFormStore {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const store: DemoFormStore = {};
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (!value || typeof value !== 'object') continue;
      const entry = value as Partial<DemoFormState>;
      const answers: FormAnswers = {};
      if (entry.answers && typeof entry.answers === 'object') {
        for (const [field, answer] of Object.entries(entry.answers)) {
          if (typeof answer === 'string') answers[field] = answer;
          else if (Array.isArray(answer)) {
            answers[field] = answer.filter((item): item is string => typeof item === 'string');
          }
        }
      }
      store[key] = {
        status: entry.status === 'Submitted' ? 'Submitted' : 'Draft',
        answers,
        submittedAt: typeof entry.submittedAt === 'string' ? entry.submittedAt : null,
      };
    }
    return store;
  } catch {
    return {};
  }
}

function writeStore(store: DemoFormStore): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  window.dispatchEvent(new CustomEvent(DEMO_EVENT));
}

export function getDemoFormTemplate(key: string): FormTemplate | null {
  return DEMO_FORM_TEMPLATES.find((form) => form.key === key) ?? null;
}

function templateFor(key: string): FormTemplate {
  const template = getDemoFormTemplate(key);
  if (!template) throw new Error('That sample form was not found.');
  return template;
}

function recordFor(template: FormTemplate, state: DemoFormState | undefined): FormRecord | null {
  if (!state || state.status !== 'Submitted') return null;
  return {
    recordId: `demo-${template.key}`,
    formKey: template.key,
    status: 'Submitted',
    submittedAt: state.submittedAt,
    validatedAt: null,
    signatureName:
      typeof state.answers.signatureName === 'string' ? state.answers.signatureName : null,
    signatureDate:
      typeof state.answers.signatureDate === 'string' ? state.answers.signatureDate : null,
    pdfLink: null,
    reviewFlags: [],
    rejectionReason: null,
    contentHash: null,
  };
}

export function demoFormsComplete(): boolean {
  const store = readStore();
  return ['tb-screening', 'tb-risk', 'health-statement', 'hep-b'].every(
    (key) => store[key]?.status === 'Submitted',
  );
}

export function demoAcknowledgmentComplete(): boolean {
  return readStore().acknowledgment?.status === 'Submitted';
}

export function demoAllFormsComplete(): boolean {
  return demoFormsComplete() && demoAcknowledgmentComplete();
}

export function buildDemoFormList(): FormsResponse {
  const store = readStore();
  const healthComplete = demoFormsComplete();
  const acknowledgmentComplete = demoAcknowledgmentComplete();

  return {
    forms: DEMO_FORM_TEMPLATES.map((template) => {
      const state = store[template.key];
      return {
        ...template,
        status: state ? (state.status === 'Submitted' ? 'submitted' : 'draft') : 'not_started',
        provisioned: true,
        submittedAt: state?.submittedAt ?? null,
        validatedAt: null,
        reviewFlags: [],
      };
    }),
    unlocked: true,
    quizPassed: true,
    healthComplete,
    acknowledgmentComplete,
    allComplete: healthComplete && acknowledgmentComplete,
    provisionedCount: DEMO_FORM_TEMPLATES.length,
    totalCount: DEMO_FORM_TEMPLATES.length,
    contentStatus: 'draft-pending-approval',
    note: 'Preview mode: answers stay in this browser. No SharePoint list is read or written.',
  };
}

export function getDemoFormDetail(key: string): FormDetailResponse {
  const template = templateFor(key);
  const state = readStore()[key];
  const status = state ? (state.status === 'Submitted' ? 'submitted' : 'draft') : 'not_started';
  const healthComplete = demoFormsComplete();

  return {
    form: template,
    status,
    provisioned: true,
    unlocked: key !== 'acknowledgment' || healthComplete,
    quizPassed: true,
    readOnly: state?.status === 'Submitted',
    answers: state?.answers ?? {},
    record: recordFor(template, state),
    reviewFlags: [],
    rejectionReason: null,
    healthComplete,
    acknowledgmentComplete: demoAcknowledgmentComplete(),
    note: 'Preview mode: this sample form never touches SharePoint.',
  };
}

export function saveDemoFormDraft(key: string, answers: FormAnswers): void {
  templateFor(key);
  const store = readStore();
  if (store[key]?.status === 'Submitted') {
    throw new Error('This sample form is already submitted. Reset the preview to edit it.');
  }
  store[key] = {
    status: 'Draft',
    answers,
    submittedAt: null,
  };
  writeStore(store);
}

export function submitDemoForm(key: string, answers: FormAnswers): FormSubmitResult {
  const template = templateFor(key);
  const store = readStore();
  if (store[key]?.status === 'Submitted') {
    return {
      record: recordFor(template, store[key])!,
      status: 'submitted',
      healthComplete: demoFormsComplete(),
      acknowledgmentComplete: demoAcknowledgmentComplete(),
      allComplete: demoAllFormsComplete(),
    };
  }

  store[key] = {
    status: 'Submitted',
    answers,
    submittedAt: new Date().toISOString(),
  };
  writeStore(store);

  return {
    record: recordFor(template, store[key])!,
    status: 'submitted',
    healthComplete: demoFormsComplete(),
    acknowledgmentComplete: demoAcknowledgmentComplete(),
    allComplete: demoAllFormsComplete(),
  };
}

export function resetDemoForms(): void {
  localStorage.removeItem(STORAGE_KEY);
  window.dispatchEvent(new CustomEvent(DEMO_EVENT));
}
