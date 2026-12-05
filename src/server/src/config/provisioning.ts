import type { ColumnDefinitionInput } from '../graph/site.js';
import { FORM_DEFINITIONS, questionColumns, type FormDefinition, type FormFieldDefinition } from './forms.js';

export interface TrainingListDefinition {
  name: string;
  description: string;
  template: string;
  columns: ColumnDefinitionInput[];
}

const AUDIT_EVENT_TYPES = [
  'Login',
  'Login Failed',
  'Logout',
  'Lockout Cleared',
  'Code Regenerated',
  'Session Revoked',
  'Video Token Issued',
  'Video Completed',
  'Quiz Started',
  'Quiz Submitted',
  'Quiz Passed',
  'Quiz Failed',
  'Quiz Unlocked',
  'Quiz Voided',
  'Form Draft Saved',
  'Form Submitted',
  'Form Validated',
  'Form Rejected',
  'Form Reopened',
  'Packet Submitted',
  'Certificate Requested',
  'Certificate Generated',
  'Certificate Reissued',
  'Certificate Revoked',
  'Admin Override',
  'Kiosk Session Started',
  'Reminder Sent',
  'Data Export',
  'Settings Changed',
  'Job Run',
  'Access Code Issued',
  'Access Code Revoked',
  'Admin Login',
  'Admin Login Failed',
  'Admin Logout',
  'Email Sent',
  'Certificate Downloaded',
];

export const VIDEO_PROGRESS_LIST: TrainingListDefinition = {
  name: 'AT Video Progress',
  description: 'Per-employee, per-video annual training progress. Written only by the training app.',
  template: 'genericList',
  columns: [
    { name: 'EmployeeID', text: {}, indexed: true },
    { name: 'TrainingYear', number: { decimalPlaces: 0 }, indexed: true },
    { name: 'VideoKey', text: {} },
    { name: 'VideoVersion', text: {} },
    { name: 'PositionSeconds', number: { decimalPlaces: 0 } },
    { name: 'WatchedSeconds', number: { decimalPlaces: 0 } },
    { name: 'ProgressPercent', number: { decimalPlaces: 0 } },
    { name: 'Completed', boolean: {} },
    { name: 'CompletedAt', dateTime: { format: 'dateTime' } },
    { name: 'LastWatchedAt', dateTime: { format: 'dateTime' } },
    { name: 'PlayCount', number: { decimalPlaces: 0 } },
    { name: 'DeviceClass', text: {} },
  ],
};

export const AUDIT_LIST: TrainingListDefinition = {
  name: 'AT Audit',
  description: 'Append-only audit trail for the annual training application.',
  template: 'genericList',
  columns: [
    { name: 'EventType', choice: { choices: AUDIT_EVENT_TYPES, allowTextEntry: false } },
    { name: 'ActorType', choice: { choices: ['Employee', 'Admin', 'System'], allowTextEntry: false } },
    { name: 'ActorID', text: {} },
    { name: 'TargetEmployeeID', text: {}, indexed: true },
    { name: 'TrainingYear', number: { decimalPlaces: 0 } },
    { name: 'Timestamp', dateTime: { format: 'dateTime' }, indexed: true },
    { name: 'IPHash', text: {} },
    { name: 'UserAgentHash', text: {} },
    { name: 'DetailsJSON', text: { allowMultipleLines: true } },
    { name: 'CorrelationID', text: {} },
  ],
};

export const QUIZ_ATTEMPTS_LIST: TrainingListDefinition = {
  name: 'AT Quiz Attempts',
  description: 'One row per Knowledge Check attempt. Written only by the training app.',
  template: 'genericList',
  columns: [
    { name: 'EmployeeID', text: {}, indexed: true },
    { name: 'TrainingYear', number: { decimalPlaces: 0 }, indexed: true },
    { name: 'QuizVersion', text: {} },
    { name: 'AttemptNumber', number: { decimalPlaces: 0 } },
    {
      name: 'Status',
      choice: { choices: ['In Progress', 'Submitted', 'Expired', 'Voided'], allowTextEntry: false },
    },
    { name: 'StartedAt', dateTime: { format: 'dateTime' } },
    { name: 'SubmittedAt', dateTime: { format: 'dateTime' } },
    { name: 'ExpiresAt', dateTime: { format: 'dateTime' } },
    { name: 'Score', number: { decimalPlaces: 0 } },
    { name: 'TotalPoints', number: { decimalPlaces: 0 } },
    { name: 'CorrectCount', number: { decimalPlaces: 0 } },
    { name: 'PassingScore', number: { decimalPlaces: 0 } },
    { name: 'Passed', boolean: {} },
    { name: 'DurationSeconds', number: { decimalPlaces: 0 } },
    { name: 'DraftAnswersJSON', text: { allowMultipleLines: true } },
    { name: 'IPHash', text: {} },
    { name: 'UserAgentHash', text: {} },
    { name: 'VoidReason', text: { allowMultipleLines: true } },
  ],
};

export const QUIZ_ANSWERS_LIST: TrainingListDefinition = {
  name: 'AT Quiz Answers',
  description: 'One row per question per Knowledge Check attempt, for reporting.',
  template: 'genericList',
  columns: [
    { name: 'AttemptID', text: {}, indexed: true },
    { name: 'EmployeeID', text: {}, indexed: true },
    { name: 'TrainingYear', number: { decimalPlaces: 0 }, indexed: true },
    { name: 'QuestionID', text: {} },
    { name: 'Topic', text: {} },
    { name: 'SelectedOption', text: {} },
    { name: 'IsCorrect', choice: { choices: ['Yes', 'No'], allowTextEntry: false } },
    { name: 'PointsAwarded', number: { decimalPlaces: 0 } },
  ],
};

export const ACCESS_CODES_LIST: TrainingListDefinition = {
  name: 'AT Access Codes',
  description:
    'One row per employee per training year. Holds the access code the app compares at login and that Power Automate or Brevo can email. Restrict this list to training administrators.',
  template: 'genericList',
  columns: [
    { name: 'EmployeeID', text: {}, indexed: true },
    { name: 'EmployeeName', text: {} },
    { name: 'EmployeeEmail', text: {} },
    { name: 'TrainingYear', number: { decimalPlaces: 0 }, indexed: true },
    { name: 'AccessCode', text: {} },
    {
      name: 'Status',
      choice: { choices: ['Active', 'Revoked', 'Used'], allowTextEntry: false },
    },
    { name: 'IssuedAt', dateTime: { format: 'dateTime' } },
    { name: 'IssuedBy', text: {} },
    { name: 'LastUsedAt', dateTime: { format: 'dateTime' } },
    { name: 'EmailSentAt', dateTime: { format: 'dateTime' } },
    { name: 'Notes', text: { allowMultipleLines: true } },
  ],
};

export const ADMINS_LIST: TrainingListDefinition = {
  name: 'AT Admins',
  description:
    'Application-managed administrator accounts. Passwords are stored only as scrypt hashes. Restrict this list to IT administrators.',
  template: 'genericList',
  columns: [
    { name: 'Username', text: {}, indexed: true },
    { name: 'DisplayName', text: {} },
    { name: 'Email', text: {} },
    { name: 'PasswordHash', text: {} },
    {
      name: 'Role',
      choice: {
        choices: ['Training Admin', 'Supervisor', 'IT Admin'],
        allowTextEntry: false,
      },
    },
    { name: 'Active', boolean: {} },
    { name: 'LastLoginAt', dateTime: { format: 'dateTime' } },
    { name: 'CreatedAt', dateTime: { format: 'dateTime' } },
    { name: 'Notes', text: { allowMultipleLines: true } },
  ],
};

const FORM_COMMON_COLUMNS: ColumnDefinitionInput[] = [
  { name: 'RecordID', text: {}, indexed: true },
  { name: 'EmployeeID', text: {}, indexed: true },
  { name: 'EmployeeName', text: {} },
  { name: 'TrainingYear', number: { decimalPlaces: 0 }, indexed: true },
  { name: 'FormKey', text: {} },
  { name: 'FormVersion', text: {} },
  {
    name: 'Status',
    choice: {
      choices: ['Draft', 'Submitted', 'Validated', 'Rejected', 'Superseded'],
      allowTextEntry: false,
    },
  },
  { name: 'SubmittedAt', dateTime: { format: 'dateTime' } },
  { name: 'SignatureName', text: {} },
  { name: 'SignatureDate', dateTime: { format: 'dateOnly' } },
  { name: 'PDFLink', text: {} },
  { name: 'ContentHash', text: {} },
  { name: 'DraftAnswersJSON', text: { allowMultipleLines: true } },
  { name: 'AnswersJSON', text: { allowMultipleLines: true } },
  { name: 'IPHash', text: {} },
  { name: 'UserAgentHash', text: {} },
  { name: 'ReviewFlags', text: {} },
  { name: 'ValidatedBy', text: {} },
  { name: 'ValidatedAt', dateTime: { format: 'dateTime' } },
  { name: 'ValidationNotes', text: { allowMultipleLines: true } },
  { name: 'RejectionReason', text: { allowMultipleLines: true } },
  { name: 'SupersedesRecordID', text: {} },
];

function columnForField(field: FormFieldDefinition): ColumnDefinitionInput {
  switch (field.type) {
    case 'date':
      return { name: field.column, dateTime: { format: 'dateOnly' } };
    case 'yesno':
      return {
        name: field.column,
        choice: { choices: ['Yes', 'No'], allowTextEntry: false },
      };
    case 'choice':
      return {
        name: field.column,
        choice: {
          choices: (field.options ?? []).map((option) => option.value),
          allowTextEntry: false,
        },
      };
    case 'textarea':
    case 'multichoice':
      return { name: field.column, text: { allowMultipleLines: true } };
    default:
      return { name: field.column, text: {} };
  }
}

function formListDefinition(form: FormDefinition): TrainingListDefinition {
  return {
    name: form.listName,
    description: `${form.name} responses. Written only by the annual training app.`,
    template: 'genericList',
    columns: [
      ...FORM_COMMON_COLUMNS,
      ...questionColumns(form).map(({ field }) => columnForField(field)),
    ],
  };
}

export const FORM_LIST_DEFINITIONS: TrainingListDefinition[] =
  FORM_DEFINITIONS.map(formListDefinition);

export const TRAINING_LIST_DEFINITIONS: TrainingListDefinition[] = [
  VIDEO_PROGRESS_LIST,
  AUDIT_LIST,
  QUIZ_ATTEMPTS_LIST,
  QUIZ_ANSWERS_LIST,
  ACCESS_CODES_LIST,
  ADMINS_LIST,
  ...FORM_LIST_DEFINITIONS,
];
