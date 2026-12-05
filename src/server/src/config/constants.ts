import { env } from './env.js';

/**
 * The six required annual-training topics from the Keystone handoff guide.
 * The order matches Module-1 ... Module-6 until Training confirms a different mapping.
 */
export const TRAINING_TOPICS = [
  'Prevention of abuse and exploitation of participants',
  'Reporting critical incidents',
  'Participant complaint resolution',
  'Department-issued policies and procedures',
  'Provider Quality Management Plan',
  'Fraud and financial abuse prevention',
] as const;

export const VIDEO_MODULE_DEFINITIONS = [
  {
    key: 'module-1',
    sequence: 1,
    title: 'Prevention of Abuse and Exploitation',
    topic: TRAINING_TOPICS[0],
    fileName: 'Module-1.mp4',
  },
  {
    key: 'module-2',
    sequence: 2,
    title: 'Reporting Critical Incidents',
    topic: TRAINING_TOPICS[1],
    fileName: 'Module-2.mp4',
  },
  {
    key: 'module-3',
    sequence: 3,
    title: 'Participant Complaint Resolution',
    topic: TRAINING_TOPICS[2],
    fileName: 'Module-3.mp4',
  },
  {
    key: 'module-4',
    sequence: 4,
    title: 'Department-Issued Policies and Procedures',
    topic: TRAINING_TOPICS[3],
    fileName: 'Module-4.mp4',
  },
  {
    key: 'module-5',
    sequence: 5,
    title: 'Provider Quality Management Plan',
    topic: TRAINING_TOPICS[4],
    fileName: 'Module-5.mp4',
  },
  {
    key: 'module-6',
    sequence: 6,
    title: 'Fraud and Financial Abuse Prevention',
    topic: TRAINING_TOPICS[5],
    fileName: 'Module-6.mp4',
  },
] as const;

export const FORM_DEFINITIONS = [
  {
    key: 'tb-screening',
    name: 'Annual TB Screening & Symptoms Evaluation',
    shortName: 'TB Screening',
    description: 'Symptom and exposure screening required each year.',
    sensitive: true,
  },
  {
    key: 'tb-risk',
    name: 'Baseline TB Risk Assessment',
    shortName: 'TB Risk Assessment',
    description: 'Baseline risk questions reviewed annually.',
    sensitive: true,
  },
  {
    key: 'health-statement',
    name: 'Employee Health Statement',
    shortName: 'Health Statement',
    description: 'Confirms fitness for safe duty and any work restrictions.',
    sensitive: true,
  },
  {
    key: 'hep-b',
    name: 'Hepatitis B Vaccine Acknowledgment',
    shortName: 'Hepatitis B',
    description: 'Vaccination status, documentation, or decline acknowledgment.',
    sensitive: true,
  },
  {
    key: 'acknowledgment',
    name: 'Annual Training Acknowledgment and Signature',
    shortName: 'Annual Acknowledgment',
    description: 'Confirms the six training topics and records your signature.',
    sensitive: false,
  },
] as const;

export const TRAINING_YEAR = env.TRAINING_YEAR;
export const SITE_ID = env.SITE_ID;
export const SITE_URL = env.SITE_URL;
export const TRACKER_LIST_NAME = env.TRACKER_LIST_NAME;
export const ROSTER_LIST_NAME = env.ROSTER_LIST_NAME;
export const QUIZ_LIST_NAME = env.QUIZ_LIST_NAME;
export const QUIZ_ATTEMPTS_LIST_NAME = env.QUIZ_ATTEMPTS_LIST_NAME;
export const QUIZ_ANSWERS_LIST_NAME = env.QUIZ_ANSWERS_LIST_NAME;
export const VIDEO_PROGRESS_LIST_NAME = env.VIDEO_PROGRESS_LIST_NAME;
export const AUDIT_LIST_NAME = env.AUDIT_LIST_NAME;
export const DOCUMENTS_LIST_ID = env.DOCUMENTS_LIST_ID;

/** A module counts as complete once the employee has watched this much of it. */
export const VIDEO_COMPLETION_THRESHOLD_PERCENT = 90;

/** Stamped on progress rows so a replaced video can be told apart later. */
export const VIDEO_PROGRESS_VERSION = `${env.TRAINING_YEAR}-v1`;
