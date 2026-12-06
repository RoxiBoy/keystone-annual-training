/**
 * Annual form definitions and validation.
 *
 * The wording in this file is taken from `ignore/forms wordings.txt`, which is
 * the client-supplied source of truth. Each field maps to a real SharePoint
 * column so responses stay typed and readable in Excel/Power BI.
 *
 * The four health forms are sensitive. Only the annual acknowledgment is
 * non-sensitive. Employee name and Employee ID are stored in the shared
 * metadata columns and are filled from the signed-in employee record.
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
    label: 'Employee typed signature',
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
  yesno(
    'Q01_Cough3Weeks',
    'Q01_Cough3Weeks',
    'Have you had a cough lasting 3 weeks or longer?',
    { flagOnValues: ['Yes'], reviewFlag: 'Positive TB' },
  ),
  yesno('Q02_CoughBlood', 'Q02_CoughBlood', 'Have you coughed up blood?', {
    flagOnValues: ['Yes'],
    reviewFlag: 'Positive TB',
  }),
  yesno('Q03_WeightLoss', 'Q03_WeightLoss', 'Have you had unexplained weight loss?', {
    flagOnValues: ['Yes'],
    reviewFlag: 'Positive TB',
  }),
  yesno('Q04_Fever', 'Q04_Fever', 'Have you had unexplained fever?', {
    flagOnValues: ['Yes'],
    reviewFlag: 'Positive TB',
  }),
  yesno('Q05_NightSweats', 'Q05_NightSweats', 'Have you had night sweats?', {
    flagOnValues: ['Yes'],
    reviewFlag: 'Positive TB',
  }),
  yesno('Q06_Fatigue', 'Q06_Fatigue', 'Have you had unusual fatigue or weakness?', {
    flagOnValues: ['Yes'],
    reviewFlag: 'Positive TB',
  }),
  yesno('Q07_ChestPain', 'Q07_ChestPain', 'Have you had chest pain?', {
    flagOnValues: ['Yes'],
    reviewFlag: 'Positive TB',
  }),
  yesno(
    'Q08_CloseContact',
    'Q08_CloseContact',
    'Have you had close contact with someone diagnosed with active tuberculosis?',
    { flagOnValues: ['Yes'], reviewFlag: 'Positive TB' },
  ),
  yesno(
    'Q09_ProviderToldTB',
    'Q09_ProviderToldTB',
    'Have you been told by a healthcare provider that you have TB or a positive TB test?',
    { flagOnValues: ['Yes'], reviewFlag: 'Positive TB' },
  ),
  yesno(
    'Q10_TravelHighTB',
    'Q10_TravelHighTB',
    'Have you traveled to or lived in a country with a higher rate of tuberculosis since your last screening?',
    { flagOnValues: ['Yes'], reviewFlag: 'Positive TB' },
  ),
];

const TB_SCREENING: FormDefinition = {
  key: 'tb-screening',
  name: 'Keystone Home Care – Annual TB Screening & Symptoms Evaluation',
  shortName: 'TB Screening',
  description:
    'Please complete this annual tuberculosis screening and symptoms evaluation accurately and completely. Required questions must be answered before submission.',
  listName: 'AT TB Screening',
  version: 'annual-2026-v1',
  contentStatus: 'approved',
  sensitive: true,
  fields: [
    { key: 'DOB', column: 'DOB', label: 'Date of birth', type: 'date', required: true },
    {
      key: 'ScreeningDate',
      column: 'ScreeningDate',
      label: 'Screening date',
      type: 'date',
      required: true,
    },
    ...TB_SCREENING_YES_FIELDS,
    {
      key: 'Q11_Explanation',
      column: 'Q11_Explanation',
      label: 'If Yes, please explain',
      type: 'textarea',
      requiredWhen: anyYes(TB_SCREENING_YES_FIELDS),
      maxLength: 2000,
      help: 'Explain each Yes answer. This is required when any symptom or exposure question is Yes.',
    },
    choice('Q12_TestStatus', 'Q12_TestStatus', 'TB testing status', [
      'No TB test currently required',
      'PPD/TST completed',
      'TB blood test completed',
      'Chest X-ray completed',
      'Test scheduled / pending',
      'Other',
    ]),
    {
      key: 'Q13_TestDate',
      column: 'Q13_TestDate',
      label: 'Most recent TB test date',
      type: 'date',
    },
    choice(
      'Q14_TestResult',
      'Q14_TestResult',
      'Most recent TB test result',
      ['Negative', 'Positive', 'Pending', 'Not Applicable'],
      { required: false, flagOnValues: ['Positive'], reviewFlag: 'Positive TB' },
    ),
    choice('Q15_Attestation', 'Q15_Attestation', 'Employee attestation', [
      'I certify that the information I provided is true and complete to the best of my knowledge.',
    ]),
    ...SIGNATURE_FIELDS,
  ],
};

// ---- Baseline TB Risk Assessment ----

const TB_RISK_YES_FIELDS: FormFieldDefinition[] = [
  yesno(
    'Q01_BornHighTB',
    'Q01_BornHighTB',
    'Were you born in a country where tuberculosis is more common?',
    { flagOnValues: ['Yes'], reviewFlag: 'Positive TB' },
  ),
  yesno(
    'Q02_LivedHighTB',
    'Q02_LivedHighTB',
    'Have you lived for an extended period in a country where tuberculosis is more common?',
    { flagOnValues: ['Yes'], reviewFlag: 'Positive TB' },
  ),
  yesno(
    'Q03_CloseContact',
    'Q03_CloseContact',
    'Have you had close contact with anyone known or suspected to have active TB disease?',
    { flagOnValues: ['Yes'], reviewFlag: 'Positive TB' },
  ),
  yesno(
    'Q04_WorkExposure',
    'Q04_WorkExposure',
    'Have you ever worked or volunteered in a setting where TB exposure may have occurred?',
    { flagOnValues: ['Yes'], reviewFlag: 'Positive TB' },
  ),
  yesno(
    'Q05_PositiveTest',
    'Q05_PositiveTest',
    'Have you ever had a positive TB skin test or positive TB blood test?',
    { flagOnValues: ['Yes'], reviewFlag: 'Positive TB' },
  ),
  yesno(
    'Q06_LatentTB',
    'Q06_LatentTB',
    'Have you ever been diagnosed with latent TB infection?',
    { flagOnValues: ['Yes'], reviewFlag: 'Positive TB' },
  ),
  yesno(
    'Q07_ActiveTB',
    'Q07_ActiveTB',
    'Have you ever been diagnosed with active TB disease?',
    { flagOnValues: ['Yes'], reviewFlag: 'Positive TB' },
  ),
  yesno(
    'Q08_Treatment',
    'Q08_Treatment',
    'Have you ever received treatment for latent TB infection or active TB disease?',
    { flagOnValues: ['Yes'], reviewFlag: 'Positive TB' },
  ),
  yesno(
    'Q09_Symptoms',
    'Q09_Symptoms',
    'Do you currently have any symptoms concerning for TB, such as prolonged cough, fever, night sweats, unexplained weight loss, or coughing up blood?',
    { flagOnValues: ['Yes'], reviewFlag: 'Positive TB' },
  ),
];

const TB_RISK: FormDefinition = {
  key: 'tb-risk',
  name: 'Keystone Home Care – Baseline TB Risk Assessment',
  shortName: 'TB Risk Assessment',
  description:
    'Please complete this Baseline TB Risk Assessment accurately and completely. Your responses will help identify whether additional follow-up may be needed.',
  listName: 'AT TB Risk',
  version: 'annual-2026-v1',
  contentStatus: 'approved',
  sensitive: true,
  fields: [
    { key: 'DOB', column: 'DOB', label: 'Date of birth', type: 'date', required: true },
    {
      key: 'AssessmentDate',
      column: 'AssessmentDate',
      label: 'Assessment date',
      type: 'date',
      required: true,
    },
    ...TB_RISK_YES_FIELDS,
    {
      key: 'Q10_Explanation',
      column: 'Q10_Explanation',
      label: 'If Yes to any of the questions above, please explain',
      type: 'textarea',
      requiredWhen: anyYes(TB_RISK_YES_FIELDS),
      maxLength: 2000,
      help: 'Explain each Yes answer. This is required when any risk question is Yes.',
    },
    choice(
      'Q11_TestMethod',
      'Q11_TestMethod',
      'Most recent TB testing method',
      ['PPD / TST', 'TB blood test', 'Chest X-ray', 'No prior test known', 'Other'],
      { required: false },
    ),
    {
      key: 'Q12_TestDate',
      column: 'Q12_TestDate',
      label: 'Most recent TB test date',
      type: 'date',
    },
    choice(
      'Q13_TestResult',
      'Q13_TestResult',
      'Most recent TB test result',
      ['Negative', 'Positive', 'Pending', 'Not Applicable', 'Unknown'],
      { required: false, flagOnValues: ['Positive'], reviewFlag: 'Positive TB' },
    ),
    ...SIGNATURE_FIELDS,
  ],
};

// ---- Employee Health Statement ----

const HEALTH_YES_FIELDS: FormFieldDefinition[] = [
  yesno(
    'Q01_ConditionPreventsDuties',
    'Q01_ConditionPreventsDuties',
    'Do you currently have any illness or condition that could prevent you from safely performing your assigned job duties?',
    { flagOnValues: ['Yes'], reviewFlag: 'Work Restriction' },
  ),
  yesno(
    'Q02_CommunicableIllness',
    'Q02_CommunicableIllness',
    'Do you currently have any communicable illness or symptoms that could place a participant or coworker at risk?',
    { flagOnValues: ['Yes'], reviewFlag: 'Work Restriction' },
  ),
  yesno(
    'Q03_WorkRestrictions',
    'Q03_WorkRestrictions',
    'Are you currently under any work restrictions from a healthcare provider?',
    { flagOnValues: ['Yes'], reviewFlag: 'Work Restriction' },
  ),
  yesno(
    'Q04_HealthChange',
    'Q04_HealthChange',
    'Have you had any significant change in your health since your last health statement?',
    { flagOnValues: ['Yes'], reviewFlag: 'Work Restriction' },
  ),
  yesno(
    'Q05_AccommodationNeeded',
    'Q05_AccommodationNeeded',
    'Do you need any workplace accommodation or restriction reviewed by Keystone Home Care?',
    { flagOnValues: ['Yes'], reviewFlag: 'Work Restriction' },
  ),
];

const HEALTH_STATEMENT: FormDefinition = {
  key: 'health-statement',
  name: 'Keystone Home Care – Employee Health Statement',
  shortName: 'Health Statement',
  description:
    'Please complete this health statement accurately and provide all required information.',
  listName: 'AT Health Statement',
  version: 'annual-2026-v1',
  contentStatus: 'approved',
  sensitive: true,
  fields: [
    { key: 'DOB', column: 'DOB', label: 'Date of birth', type: 'date', required: true },
    {
      key: 'StatementDate',
      column: 'StatementDate',
      label: 'Statement date',
      type: 'date',
      required: true,
    },
    ...HEALTH_YES_FIELDS,
    {
      key: 'Q06_Explanation',
      column: 'Q06_Explanation',
      label: 'If you answered Yes to any question above, please explain',
      type: 'textarea',
      requiredWhen: anyYes(HEALTH_YES_FIELDS),
      maxLength: 2000,
      help: 'Explain each Yes answer. This is required when any health question is Yes.',
    },
    choice(
      'Q07_Understanding',
      'Q07_Understanding',
      'I understand that I am responsible for promptly notifying Keystone Home Care if a health condition, communicable illness, or work restriction may affect my ability to safely provide services.',
      ['I understand and acknowledge'],
      { mustEqual: 'I understand and acknowledge' },
    ),
    choice(
      'Q08_Attestation',
      'Q08_Attestation',
      'Employee attestation',
      ['I certify that the information provided in this Health Statement is true and complete to the best of my knowledge.'],
      {
        mustEqual:
          'I certify that the information provided in this Health Statement is true and complete to the best of my knowledge.',
      },
    ),
    ...SIGNATURE_FIELDS,
  ],
};

// ---- Hepatitis B Vaccine Acknowledgment ----

const HEP_B_STATUS = [
  'I have already completed the Hepatitis B vaccination series',
  'I am currently receiving the Hepatitis B vaccination series',
  'I would like to request the Hepatitis B vaccination',
  'I decline the Hepatitis B vaccination at this time',
  'I have documentation of immunity / prior vaccination',
  'I am unsure and need to speak with Keystone Home Care',
] as const;

const HEP_B: FormDefinition = {
  key: 'hep-b',
  name: 'Keystone Home Care – Hepatitis B Vaccine Acknowledgment',
  shortName: 'Hepatitis B',
  description:
    'Keystone Home Care provides this form to document the employee’s Hepatitis B vaccination status and acknowledgment.',
  listName: 'AT Hep B',
  version: 'annual-2026-v1',
  contentStatus: 'approved',
  sensitive: true,
  fields: [
    { key: 'DOB', column: 'DOB', label: 'Date of birth', type: 'date', required: true },
    { key: 'FormDate', column: 'FormDate', label: 'Form date', type: 'date', required: true },
    choice(
      'Q01_Status',
      'Q01_Status',
      'Please select the option that applies to you',
      [...HEP_B_STATUS],
    ),
    {
      key: 'Q02_SeriesCompletedDate',
      column: 'Q02_SeriesCompletedDate',
      label: 'Date vaccination series was completed',
      type: 'date',
      requiredWhen: {
        field: 'Q01_Status',
        in: [
          'I have already completed the Hepatitis B vaccination series',
          'I have documentation of immunity / prior vaccination',
        ],
      },
      visibleWhen: {
        field: 'Q01_Status',
        in: [
          'I have already completed the Hepatitis B vaccination series',
          'I have documentation of immunity / prior vaccination',
        ],
      },
      help: 'Complete if you have already completed the vaccination series or have documentation of immunity / prior vaccination.',
    },
    {
      ...choice(
        'Q03_DocumentationAvailable',
        'Q03_DocumentationAvailable',
        'Do you have documentation available?',
        ['Yes', 'No'],
      ),
      requiredWhen: {
        field: 'Q01_Status',
        in: [
          'I have already completed the Hepatitis B vaccination series',
          'I have documentation of immunity / prior vaccination',
        ],
      },
      visibleWhen: {
        field: 'Q01_Status',
        in: [
          'I have already completed the Hepatitis B vaccination series',
          'I have documentation of immunity / prior vaccination',
        ],
      },
      help: 'Complete if you have already completed the vaccination series or have documentation of immunity / prior vaccination.',
    },
    {
      key: 'Q04_LastDoseDate',
      column: 'Q04_LastDoseDate',
      label: 'Date of most recent dose',
      type: 'date',
      requiredWhen: {
        field: 'Q01_Status',
        equals: 'I am currently receiving the Hepatitis B vaccination series',
      },
      visibleWhen: {
        field: 'Q01_Status',
        equals: 'I am currently receiving the Hepatitis B vaccination series',
      },
      help: 'Complete if you are currently receiving the Hepatitis B vaccination series.',
    },
    {
      ...choice(
        'Q05_AdditionalDosesNeeded',
        'Q05_AdditionalDosesNeeded',
        'Additional dose(s) still needed?',
        ['Yes', 'No'],
      ),
      requiredWhen: {
        field: 'Q01_Status',
        equals: 'I am currently receiving the Hepatitis B vaccination series',
      },
      visibleWhen: {
        field: 'Q01_Status',
        equals: 'I am currently receiving the Hepatitis B vaccination series',
      },
      help: 'Complete if you are currently receiving the Hepatitis B vaccination series.',
    },
    {
      ...choice(
        'Q06_RequestAck',
        'Q06_RequestAck',
        'I am requesting information and assistance regarding Hepatitis B vaccination.',
        ['I acknowledge'],
      ),
      requiredWhen: {
        field: 'Q01_Status',
        equals: 'I would like to request the Hepatitis B vaccination',
      },
      visibleWhen: {
        field: 'Q01_Status',
        equals: 'I would like to request the Hepatitis B vaccination',
      },
      help: 'Complete if you would like to request the Hepatitis B vaccination.',
      mustEqual: 'I acknowledge',
    },
    {
      ...choice(
        'Q07_DeclineAck',
        'Q07_DeclineAck',
        'I understand that Hepatitis B vaccination may be available to eligible employees based on occupational exposure requirements. I am declining vaccination at this time and understand that I may request additional information or reconsider later.',
        ['I acknowledge and decline vaccination at this time'],
      ),
      requiredWhen: {
        field: 'Q01_Status',
        equals: 'I decline the Hepatitis B vaccination at this time',
      },
      visibleWhen: {
        field: 'Q01_Status',
        equals: 'I decline the Hepatitis B vaccination at this time',
      },
      help: 'Complete if you are declining the Hepatitis B vaccination at this time.',
      mustEqual: 'I acknowledge and decline vaccination at this time',
    },
    choice(
      'Q08_Attestation',
      'Q08_Attestation',
      'Employee attestation',
      ['I certify that the information provided above is accurate to the best of my knowledge.'],
      {
        mustEqual:
          'I certify that the information provided above is accurate to the best of my knowledge.',
      },
    ),
    ...SIGNATURE_FIELDS,
  ],
};

// ---- Annual Training Acknowledgment and Signature ----

const ACKNOWLEDGMENT_TOPICS: FormFieldDefinition[] = TRAINING_TOPICS.map((topic, index) => ({
  ...yesno(
    `Q01${String.fromCharCode(97 + index)}_Topic`,
    `Q01${String.fromCharCode(97 + index)}_Topic`,
    topic,
    { mustEqual: 'Yes' },
  ),
  help: 'This topic must be acknowledged with Yes.',
}));

const ACKNOWLEDGMENT: FormDefinition = {
  key: 'acknowledgment',
  name: 'Annual Training Acknowledgment and Signature',
  shortName: 'Annual Acknowledgment',
  description:
    'Confirm your annual training and record your typed signature. This form unlocks after the four health forms are complete.',
  listName: 'AT Annual Acknowledgment',
  version: 'annual-2026-v1',
  contentStatus: 'approved',
  sensitive: false,
  fields: [
    choice('Q00_TrainingYear', 'Q00_TrainingYear', 'Training year', ['2026'], {
      mustEqual: '2026',
    }),
    ...ACKNOWLEDGMENT_TOPICS,
    choice(
      'Q02_Acknowledgment',
      'Q02_Acknowledgment',
      'Annual Training Acknowledgment',
      ['I acknowledge and agree'],
      { mustEqual: 'I acknowledge and agree' },
    ),
    {
      key: 'Q03_Comments',
      column: 'Q03_Comments',
      label: 'Comments',
      type: 'textarea',
      required: false,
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
