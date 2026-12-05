/**
 * Annual form definitions and validation.
 *
 * The wording is a draft pending management approval. Each field maps to a real
 * SharePoint column so responses stay typed and readable in Excel/Power BI.
 * Answer keys are not involved here; form content is not secret, but it is
 * versioned so a live change is deliberate.
 *
 * The four health forms are sensitive. Only the annual acknowledgment is
 * non-sensitive.
 */

import { TRAINING_TOPICS } from './constants.js';

export type FormFieldType =
  | 'yesno'
  | 'date'
  | 'text'
  | 'textarea'
  | 'choice'
  | 'multichoice'
  | 'signature';

export interface FormFieldOption {
  value: string;
  label: string;
}

export type FormCondition =
  | { field: string; equals?: string; notEquals?: string; in?: string[] }
  | { anyOf: FormCondition[] }
  | { allOf: FormCondition[] };

export interface FormFieldDefinition {
  /** Stable app key used by the renderer and validator. */
  key: string;
  /** Exact SharePoint internal column name. */
  column: string;
  label: string;
  type: FormFieldType;
  required?: boolean;
  /** Stored in the shared metadata columns instead of a question column. */
  common?: boolean;
  options?: FormFieldOption[];
  requiredWhen?: FormCondition;
  visibleWhen?: FormCondition;
  help?: string;
  maxLength?: number;
  /** For multichoice: every option must be selected. */
  requireAll?: boolean;
  /** A value that must be selected exactly (for required acknowledgments). */
  mustEqual?: string;
  /** Add this review flag when the answer matches one of these values. */
  flagOnValues?: string[];
  reviewFlag?: string;
  /** Dates reject future values by default. */
  noFuture?: boolean;
}

export interface FormDefinition {
  key: string;
  name: string;
  shortName: string;
  description: string;
  listName: string;
  version: string;
  contentStatus: 'draft-pending-approval' | 'approved';
  sensitive: boolean;
  fields: FormFieldDefinition[];
}

export type FormAnswerValue = string | string[] | undefined;
export type FormAnswers = Record<string, FormAnswerValue>;

export interface FormValidationContext {
  fullName: string;
  employeeId: string;
  dueDate?: string | null;
  submittedAt?: Date;
  isResubmission?: boolean;
}

export interface FormValidationResult {
  ok: boolean;
  errors: Record<string, string>;
  flags: string[];
  /** Visible, trimmed answers in the shape the renderer expects. */
  answers: FormAnswers;
}

const YES_NO: FormFieldOption[] = [
  { value: 'Yes', label: 'Yes' },
  { value: 'No', label: 'No' },
];

const SIGNATURE_FIELDS: FormFieldDefinition[] = [
  {
    key: 'signatureName',
    column: 'SignatureName',
    label: 'Typed signature (full legal name)',
    type: 'signature',
    required: true,
    common: true,
    maxLength: 120,
    help: 'Type your full legal name exactly as it appears on your employee record.',
  },
  {
    key: 'signatureDate',
    column: 'SignatureDate',
    label: 'Signature date',
    type: 'date',
    required: true,
    common: true,
  },
];

function yesno(
  key: string,
  column: string,
  label: string,
  extra: Partial<FormFieldDefinition> = {},
): FormFieldDefinition {
  return {
    key,
    column,
    label,
    type: 'yesno',
    options: YES_NO,
    required: true,
    ...extra,
  };
}

function anyYes(fields: FormFieldDefinition[]): FormCondition {
  return { anyOf: fields.map((field) => ({ field: field.key, equals: 'Yes' })) };
}

function choice(
  key: string,
  column: string,
  label: string,
  values: string[],
  extra: Partial<FormFieldDefinition> = {},
): FormFieldDefinition {
  return {
    key,
    column,
    label,
    type: 'choice',
    required: true,
    options: values.map((value) => ({ value, label: value })),
    ...extra,
  };
}

// ---- Annual TB Screening & Symptoms Evaluation ----

const TB_SCREENING_YES_FIELDS: FormFieldDefinition[] = [
  yesno('Q01_Cough3Weeks', 'Q01_Cough3Weeks', 'Cough lasting 3 weeks or longer', {
    flagOnValues: ['Yes'],
    reviewFlag: 'Positive TB',
  }),
  yesno('Q02_CoughBlood', 'Q02_CoughBlood', 'Coughed up blood', {
    flagOnValues: ['Yes'],
    reviewFlag: 'Positive TB',
  }),
  yesno('Q03_WeightLoss', 'Q03_WeightLoss', 'Unexplained weight loss', {
    flagOnValues: ['Yes'],
    reviewFlag: 'Positive TB',
  }),
  yesno('Q04_Fever', 'Q04_Fever', 'Unexplained fever', {
    flagOnValues: ['Yes'],
    reviewFlag: 'Positive TB',
  }),
  yesno('Q05_NightSweats', 'Q05_NightSweats', 'Night sweats', {
    flagOnValues: ['Yes'],
    reviewFlag: 'Positive TB',
  }),
  yesno('Q06_Fatigue', 'Q06_Fatigue', 'Unusual fatigue or weakness', {
    flagOnValues: ['Yes'],
    reviewFlag: 'Positive TB',
  }),
  yesno('Q07_ChestPain', 'Q07_ChestPain', 'Chest pain', {
    flagOnValues: ['Yes'],
    reviewFlag: 'Positive TB',
  }),
  yesno('Q08_CloseContact', 'Q08_CloseContact', 'Close contact with someone who has active TB', {
    flagOnValues: ['Yes'],
    reviewFlag: 'Positive TB',
  }),
  yesno('Q09_ProviderToldTB', 'Q09_ProviderToldTB', 'Told by a provider that you have TB or a positive test', {
    flagOnValues: ['Yes'],
    reviewFlag: 'Positive TB',
  }),
  yesno('Q10_TravelHighTB', 'Q10_TravelHighTB', 'Traveled to or lived in a higher-TB country', {
    flagOnValues: ['Yes'],
    reviewFlag: 'Positive TB',
  }),
];

const TB_SCREENING: FormDefinition = {
  key: 'tb-screening',
  name: 'Annual TB Screening & Symptoms Evaluation',
  shortName: 'TB Screening',
  description: 'Symptom and exposure screening required each year.',
  listName: 'AT TB Screening',
  version: 'annual-2026-v1',
  contentStatus: 'draft-pending-approval',
  sensitive: true,
  fields: [
    { key: 'DOB', column: 'DOB', label: 'Date of birth', type: 'date', required: true },
    { key: 'ScreeningDate', column: 'ScreeningDate', label: 'Screening date', type: 'date', required: true },
    ...TB_SCREENING_YES_FIELDS,
    {
      key: 'Q11_Explanation',
      column: 'Q11_Explanation',
      label: 'Explanation for any Yes answer',
      type: 'textarea',
      requiredWhen: anyYes(TB_SCREENING_YES_FIELDS),
      maxLength: 2000,
      help: 'Explain each Yes answer. This is required when any symptom or exposure question is Yes.',
    },
    choice('Q12_TestStatus', 'Q12_TestStatus', 'TB testing status', [
      'No test required',
      'PPD/TST',
      'Blood test',
      'Chest X-ray',
      'Pending',
      'Other',
    ]),
    {
      key: 'Q13_TestDate',
      column: 'Q13_TestDate',
      label: 'Most recent test date',
      type: 'date',
      requiredWhen: { field: 'Q12_TestStatus', in: ['PPD/TST', 'Blood test', 'Chest X-ray', 'Other'] },
      visibleWhen: { field: 'Q12_TestStatus', in: ['PPD/TST', 'Blood test', 'Chest X-ray', 'Other'] },
    },
    choice(
      'Q14_TestResult',
      'Q14_TestResult',
      'Most recent test result',
      ['Negative', 'Positive', 'Pending', 'Not Applicable'],
      {
        requiredWhen: { field: 'Q12_TestStatus', in: ['PPD/TST', 'Blood test', 'Chest X-ray', 'Other'] },
        visibleWhen: { field: 'Q12_TestStatus', in: ['PPD/TST', 'Blood test', 'Chest X-ray', 'Other'] },
        flagOnValues: ['Positive'],
        reviewFlag: 'Positive TB',
      },
    ),
    choice('Q15_Attestation', 'Q15_Attestation', 'Attestation', [
      'I certify that the information above is accurate.',
    ]),
    ...SIGNATURE_FIELDS,
  ],
};

// ---- Baseline TB Risk Assessment ----

const TB_RISK_YES_FIELDS: FormFieldDefinition[] = [
  yesno('Q01_BornHighTB', 'Q01_BornHighTB', 'Born in a higher-TB country', {
    flagOnValues: ['Yes'],
    reviewFlag: 'Positive TB',
  }),
  yesno('Q02_LivedHighTB', 'Q02_LivedHighTB', 'Lived in a higher-TB country for an extended period', {
    flagOnValues: ['Yes'],
    reviewFlag: 'Positive TB',
  }),
  yesno('Q03_CloseContact', 'Q03_CloseContact', 'Close contact with someone who has active TB', {
    flagOnValues: ['Yes'],
    reviewFlag: 'Positive TB',
  }),
  yesno('Q04_WorkExposure', 'Q04_WorkExposure', 'Worked or volunteered where TB exposure may occur', {
    flagOnValues: ['Yes'],
    reviewFlag: 'Positive TB',
  }),
  yesno('Q05_PositiveTest', 'Q05_PositiveTest', 'Positive TB skin or blood test', {
    flagOnValues: ['Yes'],
    reviewFlag: 'Positive TB',
  }),
  yesno('Q06_LatentTB', 'Q06_LatentTB', 'Diagnosed with latent TB', {
    flagOnValues: ['Yes'],
    reviewFlag: 'Positive TB',
  }),
  yesno('Q07_ActiveTB', 'Q07_ActiveTB', 'Diagnosed with active TB', {
    flagOnValues: ['Yes'],
    reviewFlag: 'Positive TB',
  }),
  yesno('Q08_Treatment', 'Q08_Treatment', 'Treated for latent or active TB', {
    flagOnValues: ['Yes'],
    reviewFlag: 'Positive TB',
  }),
  yesno('Q09_Symptoms', 'Q09_Symptoms', 'Current TB symptoms', {
    flagOnValues: ['Yes'],
    reviewFlag: 'Positive TB',
  }),
];

const TB_RISK: FormDefinition = {
  key: 'tb-risk',
  name: 'Baseline TB Risk Assessment',
  shortName: 'TB Risk Assessment',
  description: 'Baseline risk questions reviewed annually.',
  listName: 'AT TB Risk',
  version: 'annual-2026-v1',
  contentStatus: 'draft-pending-approval',
  sensitive: true,
  fields: [
    { key: 'DOB', column: 'DOB', label: 'Date of birth', type: 'date', required: true },
    { key: 'AssessmentDate', column: 'AssessmentDate', label: 'Assessment date', type: 'date', required: true },
    ...TB_RISK_YES_FIELDS,
    {
      key: 'Q10_Explanation',
      column: 'Q10_Explanation',
      label: 'Explanation for any Yes answer',
      type: 'textarea',
      requiredWhen: anyYes(TB_RISK_YES_FIELDS),
      maxLength: 2000,
      help: 'Explain each Yes answer. This is required when any risk question is Yes.',
    },
    choice('Q11_TestMethod', 'Q11_TestMethod', 'Testing method', [
      'PPD/TST',
      'Blood test',
      'Chest X-ray',
      'No prior test',
      'Other',
    ]),
    {
      key: 'Q12_TestDate',
      column: 'Q12_TestDate',
      label: 'Most recent test date',
      type: 'date',
      requiredWhen: { field: 'Q11_TestMethod', in: ['PPD/TST', 'Blood test', 'Chest X-ray', 'Other'] },
      visibleWhen: { field: 'Q11_TestMethod', in: ['PPD/TST', 'Blood test', 'Chest X-ray', 'Other'] },
    },
    choice(
      'Q13_TestResult',
      'Q13_TestResult',
      'Most recent test result',
      ['Negative', 'Positive', 'Pending', 'Not Applicable', 'Unknown'],
      {
        requiredWhen: { field: 'Q11_TestMethod', in: ['PPD/TST', 'Blood test', 'Chest X-ray', 'Other'] },
        visibleWhen: { field: 'Q11_TestMethod', in: ['PPD/TST', 'Blood test', 'Chest X-ray', 'Other'] },
        flagOnValues: ['Positive'],
        reviewFlag: 'Positive TB',
      },
    ),
    choice('Q14_Attestation', 'Q14_Attestation', 'Attestation', [
      'I certify that the information above is accurate.',
    ]),
    ...SIGNATURE_FIELDS,
  ],
};

// ---- Employee Health Statement ----

const HEALTH_YES_FIELDS: FormFieldDefinition[] = [
  yesno(
    'Q01_ConditionPreventsDuties',
    'Q01_ConditionPreventsDuties',
    'A condition that prevents you from safely performing your duties',
    { flagOnValues: ['Yes'], reviewFlag: 'Work Restriction' },
  ),
  yesno(
    'Q02_CommunicableIllness',
    'Q02_CommunicableIllness',
    'A communicable illness or symptoms of one',
    { flagOnValues: ['Yes'], reviewFlag: 'Work Restriction' },
  ),
  yesno(
    'Q03_WorkRestrictions',
    'Q03_WorkRestrictions',
    'Work restrictions from a provider',
    { flagOnValues: ['Yes'], reviewFlag: 'Work Restriction' },
  ),
  yesno(
    'Q04_HealthChange',
    'Q04_HealthChange',
    'A significant health change since your last statement',
    { flagOnValues: ['Yes'], reviewFlag: 'Work Restriction' },
  ),
  yesno(
    'Q05_AccommodationNeeded',
    'Q05_AccommodationNeeded',
    'An accommodation or restriction review is needed',
    { flagOnValues: ['Yes'], reviewFlag: 'Work Restriction' },
  ),
];

const HEALTH_STATEMENT: FormDefinition = {
  key: 'health-statement',
  name: 'Employee Health Statement',
  shortName: 'Health Statement',
  description: 'Annual statement of health and work restrictions.',
  listName: 'AT Health Statement',
  version: 'annual-2026-v1',
  contentStatus: 'draft-pending-approval',
  sensitive: true,
  fields: [
    { key: 'DOB', column: 'DOB', label: 'Date of birth', type: 'date', required: true },
    { key: 'StatementDate', column: 'StatementDate', label: 'Statement date', type: 'date', required: true },
    ...HEALTH_YES_FIELDS,
    {
      key: 'Q06_Explanation',
      column: 'Q06_Explanation',
      label: 'Explanation for any Yes answer',
      type: 'textarea',
      requiredWhen: anyYes(HEALTH_YES_FIELDS),
      maxLength: 2000,
      help: 'Explain each Yes answer. This is required when any health question is Yes.',
    },
    choice('Q07_Understanding', 'Q07_Understanding', 'Understanding acknowledgment', [
      'I understand and acknowledge the statements above.',
    ]),
    choice('Q08_Attestation', 'Q08_Attestation', 'Attestation', [
      'I certify that the information above is accurate.',
    ]),
    ...SIGNATURE_FIELDS,
  ],
};

// ---- Hepatitis B Vaccine Acknowledgment ----

const HEP_B_STATUS = [
  'Completed',
  'Currently receiving',
  'Request',
  'Decline',
  'Documentation of immunity',
  'Unsure',
] as const;

const HEP_B: FormDefinition = {
  key: 'hep-b',
  name: 'Hepatitis B Vaccine Acknowledgment',
  shortName: 'Hepatitis B',
  description: 'Vaccination status, request, or declination.',
  listName: 'AT Hep B',
  version: 'annual-2026-v1',
  contentStatus: 'draft-pending-approval',
  sensitive: true,
  fields: [
    { key: 'DOB', column: 'DOB', label: 'Date of birth', type: 'date', required: true },
    { key: 'FormDate', column: 'FormDate', label: 'Form date', type: 'date', required: true },
    choice('Q01_Status', 'Q01_Status', 'Hepatitis B vaccination status', [...HEP_B_STATUS]),
    {
      key: 'Q02_SeriesCompletedDate',
      column: 'Q02_SeriesCompletedDate',
      label: 'Date the series was completed',
      type: 'date',
      requiredWhen: { field: 'Q01_Status', in: ['Completed', 'Documentation of immunity'] },
      visibleWhen: { field: 'Q01_Status', in: ['Completed', 'Documentation of immunity'] },
    },
    {
      ...choice('Q03_DocumentationAvailable', 'Q03_DocumentationAvailable', 'Documentation available', [
        'Yes',
        'No',
      ]),
      requiredWhen: { field: 'Q01_Status', in: ['Completed', 'Documentation of immunity'] },
      visibleWhen: { field: 'Q01_Status', in: ['Completed', 'Documentation of immunity'] },
    },
    {
      key: 'Q04_LastDoseDate',
      column: 'Q04_LastDoseDate',
      label: 'Date of the most recent dose',
      type: 'date',
      requiredWhen: { field: 'Q01_Status', equals: 'Currently receiving' },
      visibleWhen: { field: 'Q01_Status', equals: 'Currently receiving' },
    },
    {
      ...choice('Q05_AdditionalDosesNeeded', 'Q05_AdditionalDosesNeeded', 'Additional doses needed', [
        'Yes',
        'No',
      ]),
      requiredWhen: { field: 'Q01_Status', equals: 'Currently receiving' },
      visibleWhen: { field: 'Q01_Status', equals: 'Currently receiving' },
    },
    {
      ...choice('Q06_RequestAck', 'Q06_RequestAck', 'Vaccination request acknowledgment', [
        'I request the Hepatitis B vaccination series.',
      ]),
      requiredWhen: { field: 'Q01_Status', equals: 'Request' },
      visibleWhen: { field: 'Q01_Status', equals: 'Request' },
    },
    {
      ...choice('Q07_DeclineAck', 'Q07_DeclineAck', 'Vaccination declination acknowledgment', [
        'I decline the Hepatitis B vaccination series.',
      ]),
      requiredWhen: { field: 'Q01_Status', equals: 'Decline' },
      visibleWhen: { field: 'Q01_Status', equals: 'Decline' },
    },
    choice('Q08_Attestation', 'Q08_Attestation', 'Attestation', [
      'I certify that the information above is accurate.',
    ]),
    ...SIGNATURE_FIELDS,
  ],
};

// ---- Annual Training Acknowledgment and Signature ----

const TOPIC_FIELDS: FormFieldDefinition[] = TRAINING_TOPICS.map((topic, index) => ({
  key: `Q01${String.fromCharCode(97 + index)}_Topic`,
  column: `Q01${String.fromCharCode(97 + index)}_Topic`,
  label: topic,
  type: 'yesno' as const,
  options: YES_NO,
  required: true,
  mustEqual: 'Yes',
}));

const ACKNOWLEDGMENT: FormDefinition = {
  key: 'acknowledgment',
  name: 'Annual Training Acknowledgment and Signature',
  shortName: 'Annual Acknowledgment',
  description: 'Confirm the six training topics and sign the annual acknowledgment.',
  listName: 'AT Annual Acknowledgment',
  version: 'annual-2026-v1',
  contentStatus: 'draft-pending-approval',
  sensitive: false,
  fields: [
    ...TOPIC_FIELDS,
    choice('Q02_Acknowledgment', 'Q02_Acknowledgment', 'Acknowledgment', ['I acknowledge and agree.']),
    {
      key: 'Q03_Comments',
      column: 'Q03_Comments',
      label: 'Comments (optional)',
      type: 'textarea',
      maxLength: 2000,
    },
    ...SIGNATURE_FIELDS,
  ],
};

export const FORM_DEFINITIONS: FormDefinition[] = [
  TB_SCREENING,
  TB_RISK,
  HEALTH_STATEMENT,
  HEP_B,
  ACKNOWLEDGMENT,
];

export const HEALTH_FORM_KEYS = ['tb-screening', 'tb-risk', 'health-statement', 'hep-b'] as const;
export const ACKNOWLEDGMENT_FORM_KEY = 'acknowledgment';

export function getFormDefinition(key: string): FormDefinition | null {
  return FORM_DEFINITIONS.find((form) => form.key === key) ?? null;
}

export function isKnownFormKey(key: string): boolean {
  return Boolean(getFormDefinition(key));
}

function matchesCondition(condition: FormCondition, answers: FormAnswers): boolean {
  if ('anyOf' in condition) {
    return condition.anyOf.some((nested) => matchesCondition(nested, answers));
  }
  if ('allOf' in condition) {
    return condition.allOf.every((nested) => matchesCondition(nested, answers));
  }

  const value = answers[condition.field];
  if (condition.in) {
    return typeof value === 'string' && condition.in.includes(value);
  }
  if (condition.equals !== undefined) return value === condition.equals;
  if (condition.notEquals !== undefined) return value !== condition.notEquals;
  return false;
}

export function isFieldVisible(field: FormFieldDefinition, answers: FormAnswers): boolean {
  if (!field.visibleWhen) return true;
  return matchesCondition(field.visibleWhen, answers);
}

export function isFieldRequired(field: FormFieldDefinition, answers: FormAnswers): boolean {
  if (!isFieldVisible(field, answers)) return false;
  if (field.required) return true;
  if (!field.requiredWhen) return false;
  return matchesCondition(field.requiredWhen, answers);
}

function normalizeValue(field: FormFieldDefinition, raw: FormAnswerValue): string | string[] {
  if (field.type === 'multichoice') {
    if (Array.isArray(raw)) return raw.map((entry) => entry.trim()).filter(Boolean);
    if (typeof raw === 'string' && raw) return [raw];
    return [];
  }
  return typeof raw === 'string' ? raw.trim() : '';
}

function isEmpty(value: string | string[]): boolean {
  return Array.isArray(value) ? value.length === 0 : value.length === 0;
}

function isFutureDate(value: string): boolean {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return false;
  const today = new Date();
  const valueDay = Date.UTC(parsed.getUTCFullYear(), parsed.getUTCMonth(), parsed.getUTCDate());
  const todayDay = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  return valueDay > todayDay;
}

export function validateForm(
  form: FormDefinition,
  rawAnswers: FormAnswers,
  context: FormValidationContext,
): FormValidationResult {
  const errors: Record<string, string> = {};
  const flags = new Set<string>();
  const answers: FormAnswers = {};

  for (const field of form.fields) {
    const visible = isFieldVisible(field, rawAnswers);
    const required = isFieldRequired(field, rawAnswers);
    const value = normalizeValue(field, rawAnswers[field.key]);

    if (visible) answers[field.key] = value;

    if (!visible) continue;

    if (isEmpty(value)) {
      if (required) errors[field.key] = `${field.label} is required.`;
      continue;
    }

    if (field.type === 'date') {
      const text = String(value);
      const parsed = new Date(text);
      if (Number.isNaN(parsed.getTime())) {
        errors[field.key] = `${field.label} must be a valid date.`;
      } else if (field.noFuture !== false && isFutureDate(text)) {
        errors[field.key] = `${field.label} cannot be in the future.`;
      }
    }

    if (field.type === 'yesno') {
      const text = String(value);
      if (!['Yes', 'No'].includes(text)) {
        errors[field.key] = `${field.label} must be Yes or No.`;
      }
    }

    if (field.type === 'choice') {
      const text = String(value);
      const allowed = (field.options ?? []).map((option) => option.value);
      if (!allowed.includes(text)) {
        errors[field.key] = `${field.label} has an invalid selection.`;
      }
    }

    if (field.type === 'multichoice') {
      const selected = Array.isArray(value) ? value : [];
      const allowed = (field.options ?? []).map((option) => option.value);
      if (selected.some((entry) => !allowed.includes(entry))) {
        errors[field.key] = `${field.label} has an invalid selection.`;
      }
      if (field.requireAll && allowed.some((entry) => !selected.includes(entry))) {
        errors[field.key] = `Select every topic under ${field.label}.`;
      }
    }

    if (field.mustEqual && String(value) !== field.mustEqual) {
      errors[field.key] = `${field.label} must be acknowledged.`;
    }

    if (field.type === 'text' || field.type === 'textarea' || field.type === 'signature') {
      const text = String(value);
      const limit = field.maxLength ?? (field.type === 'textarea' ? 2000 : 200);
      if (text.length > limit) {
        errors[field.key] = `${field.label} is too long (maximum ${limit} characters).`;
      }
    }

    if (field.flagOnValues && field.flagOnValues.includes(String(value)) && field.reviewFlag) {
      flags.add(field.reviewFlag);
    }
  }

  const signatureName = answers.signatureName;
  if (typeof signatureName === 'string' && signatureName) {
    const normalize = (text: string) =>
      text
        .normalize('NFKD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, ' ')
        .trim();
    const full = normalize(context.fullName);
    const typed = normalize(signatureName);
    if (full && typed && full !== typed && !full.split(' ').includes(typed)) {
      flags.add('Name Mismatch');
    }
  }

  if (context.dueDate && context.submittedAt) {
    const due = new Date(context.dueDate);
    if (!Number.isNaN(due.getTime()) && context.submittedAt.getTime() > due.getTime()) {
      flags.add('Late');
    }
  }

  if (context.isResubmission) flags.add('Resubmission');

  return {
    ok: Object.keys(errors).length === 0,
    errors,
    flags: Array.from(flags),
    answers,
  };
}

/** Question columns only; common metadata columns are handled by the repository. */
export function questionColumns(form: FormDefinition): Array<{ name: string; field: FormFieldDefinition }> {
  return form.fields
    .filter((field) => !field.common)
    .map((field) => ({ name: field.column, field }));
}
