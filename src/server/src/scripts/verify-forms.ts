import assert from 'node:assert/strict';
import {
  ACKNOWLEDGMENT_FORM_KEY,
  FORM_DEFINITIONS,
  HEALTH_FORM_KEYS,
  getFormDefinition,
  questionColumns,
  validateForm,
  type FormAnswers,
  type FormDefinition,
} from '../config/forms.js';

const FULL_NAME = 'Test Employee';

function day(offset = 0): string {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

function form(key: string): FormDefinition {
  const definition = getFormDefinition(key);
  assert.ok(definition, `form ${key} exists`);
  return definition;
}

function validAnswers(definition: FormDefinition): FormAnswers {
  const answers: FormAnswers = {};

  for (const field of definition.fields) {
    if (field.key === 'signatureName') {
      answers[field.key] = FULL_NAME;
      continue;
    }
    if (field.key === 'signatureDate') {
      answers[field.key] = day();
      continue;
    }
    if (field.mustEqual) {
      answers[field.key] = field.mustEqual;
      continue;
    }
    if (field.type === 'yesno') {
      answers[field.key] = 'No';
      continue;
    }
    if (field.type === 'date') {
      answers[field.key] = day();
      continue;
    }
    if (field.type === 'choice') {
      if (definition.key === 'hep-b' && field.key === 'Q01_Status') {
        answers[field.key] = 'I am unsure and need to speak with Keystone Home Care';
      } else if (definition.key === 'tb-risk' && field.key === 'Q11_TestMethod') {
        answers[field.key] = 'No prior test known';
      } else if (definition.key === 'tb-screening' && field.key === 'Q12_TestStatus') {
        answers[field.key] = 'No TB test currently required';
      } else {
        answers[field.key] = field.options?.[0]?.value ?? '';
      }
      continue;
    }
    if (field.type === 'multichoice') {
      answers[field.key] = (field.options ?? []).map((option) => option.value);
      continue;
    }
    answers[field.key] = field.required ? 'Test answer' : '';
  }

  return answers;
}

function validate(
  definition: FormDefinition,
  answers: FormAnswers,
  extra: { dueDate?: string; isResubmission?: boolean } = {},
) {
  return validateForm(definition, answers, {
    fullName: FULL_NAME,
    employeeId: 'E001',
    dueDate: extra.dueDate ?? null,
    submittedAt: new Date(),
    isResubmission: extra.isResubmission ?? false,
  });
}

function main(): void {
  // ---- Definitions ----
  assert.equal(FORM_DEFINITIONS.length, 5, 'five annual forms');
  assert.equal(HEALTH_FORM_KEYS.length, 4, 'four health forms');
  assert.equal(ACKNOWLEDGMENT_FORM_KEY, 'acknowledgment');
  for (const definition of FORM_DEFINITIONS) {
    assert.equal(definition.contentStatus, 'approved');
    assert.ok(definition.fields.length > 0);
    assert.ok(definition.fields.some((field) => field.key === 'signatureName'));
    assert.ok(definition.fields.some((field) => field.key === 'signatureDate'));
  }

  // ---- Every form accepts a complete, conditional-safe response ----
  for (const definition of FORM_DEFINITIONS) {
    const result = validate(definition, validAnswers(definition));
    assert.equal(result.ok, true, `${definition.key} accepts a complete response`);
    assert.deepEqual(result.errors, {});
    assert.equal(result.flags.includes('Name Mismatch'), false);
  }

  // ---- Signature and common fields ----
  const tbScreening = form('tb-screening');
  const noSignature = validAnswers(tbScreening);
  noSignature.signatureName = '';
  const noSignatureResult = validate(tbScreening, noSignature);
  assert.equal(noSignatureResult.ok, false);
  assert.ok(noSignatureResult.errors.signatureName);

  const mismatch = validAnswers(tbScreening);
  mismatch.signatureName = 'Different Person';
  const mismatchResult = validate(tbScreening, mismatch);
  assert.equal(mismatchResult.ok, true, 'a mismatch is a review flag, not a validation error');
  assert.ok(mismatchResult.flags.includes('Name Mismatch'));

  const future = validAnswers(tbScreening);
  future.signatureDate = day(1);
  const futureResult = validate(tbScreening, future);
  assert.equal(futureResult.ok, false);
  assert.ok(futureResult.errors.signatureDate);

  // ---- TB screening conditionals and flags ----
  const positiveTb = validAnswers(tbScreening);
  positiveTb.Q01_Cough3Weeks = 'Yes';
  positiveTb.Q11_Explanation = '';
  const positiveTbResult = validate(tbScreening, positiveTb);
  assert.equal(positiveTbResult.ok, false);
  assert.ok(positiveTbResult.errors.Q11_Explanation, 'explanation is required for any Yes');
  assert.ok(positiveTbResult.flags.includes('Positive TB'));

  positiveTb.Q11_Explanation = 'Cough for four weeks; provider evaluation scheduled.';
  const positiveTbComplete = validate(tbScreening, positiveTb);
  assert.equal(positiveTbComplete.ok, true);
  assert.ok(positiveTbComplete.flags.includes('Positive TB'));

  const positiveResult = validAnswers(tbScreening);
  positiveResult.Q14_TestResult = 'Positive';
  const positiveResultFlags = validate(tbScreening, positiveResult);
  assert.ok(positiveResultFlags.flags.includes('Positive TB'));

  // ---- TB risk explanation and positive test flag ----
  const tbRisk = form('tb-risk');
  const tbRiskYes = validAnswers(tbRisk);
  tbRiskYes.Q01_BornHighTB = 'Yes';
  tbRiskYes.Q10_Explanation = '';
  const tbRiskResult = validate(tbRisk, tbRiskYes);
  assert.equal(tbRiskResult.ok, false);
  assert.ok(tbRiskResult.errors.Q10_Explanation);

  tbRiskYes.Q10_Explanation = 'Born in a higher-TB country.';
  const tbRiskComplete = validate(tbRisk, tbRiskYes);
  assert.equal(tbRiskComplete.ok, true);
  assert.ok(tbRiskComplete.flags.includes('Positive TB'));

  const tbRiskPositive = validAnswers(tbRisk);
  tbRiskPositive.Q13_TestResult = 'Positive';
  assert.ok(validate(tbRisk, tbRiskPositive).flags.includes('Positive TB'));

  // ---- Health statement conditionals and flags ----
  const health = form('health-statement');
  const restricted = validAnswers(health);
  restricted.Q01_ConditionPreventsDuties = 'Yes';
  restricted.Q06_Explanation = '';
  const restrictedResult = validate(health, restricted);
  assert.equal(restrictedResult.ok, false);
  assert.ok(restrictedResult.errors.Q06_Explanation);
  assert.ok(restrictedResult.flags.includes('Work Restriction'));

  restricted.Q06_Explanation = 'Light duty until follow-up.';
  assert.equal(validate(health, restricted).ok, true);

  // ---- Hepatitis B conditional branches ----
  const hepB = form('hep-b');
  const completed = validAnswers(hepB);
  completed.Q01_Status = 'I have already completed the Hepatitis B vaccination series';
  completed.Q02_SeriesCompletedDate = '';
  completed.Q03_DocumentationAvailable = '';
  const completedResult = validate(hepB, completed);
  assert.equal(completedResult.ok, false);
  assert.ok(completedResult.errors.Q02_SeriesCompletedDate);
  assert.ok(completedResult.errors.Q03_DocumentationAvailable);

  completed.Q02_SeriesCompletedDate = day();
  completed.Q03_DocumentationAvailable = 'Yes';
  assert.equal(validate(hepB, completed).ok, true);

  const request = validAnswers(hepB);
  request.Q01_Status = 'I would like to request the Hepatitis B vaccination';
  request.Q06_RequestAck = '';
  assert.ok(validate(hepB, request).errors.Q06_RequestAck);

  const decline = validAnswers(hepB);
  decline.Q01_Status = 'I decline the Hepatitis B vaccination at this time';
  decline.Q07_DeclineAck = '';
  assert.ok(validate(hepB, decline).errors.Q07_DeclineAck);

  // ---- Acknowledgment: training year, six topics, and statement are required ----
  const acknowledgment = form('acknowledgment');
  const acknowledgmentAnswers = validAnswers(acknowledgment);
  assert.equal(acknowledgmentAnswers.Q00_TrainingYear, '2026');
  assert.equal(acknowledgmentAnswers.Q02_Acknowledgment, 'I acknowledge and agree');

  const topicKeys = [
    'Q01a_Topic',
    'Q01b_Topic',
    'Q01c_Topic',
    'Q01d_Topic',
    'Q01e_Topic',
    'Q01f_Topic',
  ] as const;
  for (const key of topicKeys) {
    const field = acknowledgment.fields.find((entry) => entry.key === key);
    assert.ok(field, `${key} exists on acknowledgment`);
    assert.equal(field?.mustEqual, 'Yes');
    assert.equal(acknowledgmentAnswers[key], 'Yes');
  }

  const wrongYear = validAnswers(acknowledgment);
  wrongYear.Q00_TrainingYear = '2025';
  assert.ok(validate(acknowledgment, wrongYear).errors.Q00_TrainingYear);

  const noAcknowledgment = validAnswers(acknowledgment);
  noAcknowledgment.Q02_Acknowledgment = '';
  assert.ok(validate(acknowledgment, noAcknowledgment).errors.Q02_Acknowledgment);

  for (const key of topicKeys) {
    const missingTopic = validAnswers(acknowledgment);
    missingTopic[key] = 'No';
    const result = validate(acknowledgment, missingTopic);
    assert.equal(result.ok, false, `${key} must be Yes`);
    assert.ok(result.errors[key], `${key} reports an error when not acknowledged`);
  }

  const acknowledgmentComplete = validate(acknowledgment, validAnswers(acknowledgment));
  assert.equal(acknowledgmentComplete.ok, true);
  assert.equal(acknowledgmentComplete.flags.includes('Positive TB'), false);

  // ---- Length and review flags ----
  const tooLong = validAnswers(acknowledgment);
  tooLong.Q03_Comments = 'x'.repeat(2001);
  assert.ok(validate(acknowledgment, tooLong).errors.Q03_Comments);

  const late = validate(tbScreening, validAnswers(tbScreening), {
    dueDate: day(-2),
  });
  assert.ok(late.flags.includes('Late'));

  const resubmission = validate(tbScreening, validAnswers(tbScreening), {
    isResubmission: true,
  });
  assert.ok(resubmission.flags.includes('Resubmission'));

  // ---- Question columns exclude shared metadata fields ----
  for (const definition of FORM_DEFINITIONS) {
    const columns = questionColumns(definition).map((entry) => entry.name);
    assert.equal(columns.includes('SignatureName'), false);
    assert.equal(columns.includes('SignatureDate'), false);
    assert.equal(new Set(columns).size, columns.length, `${definition.key} columns are unique`);
  }

  console.log(
    'PASS form logic: five approved forms, conditional fields, review flags, signature checks, and acknowledgments',
  );
}

main();
