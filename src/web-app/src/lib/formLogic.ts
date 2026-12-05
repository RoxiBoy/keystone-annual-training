import type {
  FormAnswers,
  FormCondition,
  FormFieldDefinition,
} from './types';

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

export function visibleFields(
  fields: FormFieldDefinition[],
  answers: FormAnswers,
): FormFieldDefinition[] {
  return fields.filter((field) => isFieldVisible(field, answers));
}

function isEmpty(value: string | string[] | undefined): boolean {
  if (Array.isArray(value)) return value.length === 0;
  return !value || !value.trim();
}

function isFutureDate(value: string): boolean {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return false;
  const today = new Date();
  const valueDay = Date.UTC(parsed.getUTCFullYear(), parsed.getUTCMonth(), parsed.getUTCDate());
  const todayDay = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  return valueDay > todayDay;
}

/** Lightweight client check. The server remains authoritative. */
export function validateFormAnswers(
  fields: FormFieldDefinition[],
  answers: FormAnswers,
): Record<string, string> {
  const errors: Record<string, string> = {};

  for (const field of fields) {
    if (!isFieldVisible(field, answers)) continue;

    const value = answers[field.key];
    const required = isFieldRequired(field, answers);

    if (isEmpty(value)) {
      if (required) errors[field.key] = `${field.label} is required.`;
      continue;
    }

    if (field.type === 'date') {
      const text = String(value);
      const parsed = new Date(text);
      if (Number.isNaN(parsed.getTime())) {
        errors[field.key] = `${field.label} must be a valid date.`;
      } else if (isFutureDate(text)) {
        errors[field.key] = `${field.label} cannot be in the future.`;
      }
    }

    if (field.type === 'yesno') {
      if (!['Yes', 'No'].includes(String(value))) {
        errors[field.key] = `${field.label} must be Yes or No.`;
      }
    }

    if (field.type === 'choice') {
      const allowed = field.options.map((option) => option.value);
      if (!allowed.includes(String(value))) {
        errors[field.key] = `${field.label} has an invalid selection.`;
      }
    }

    if (field.type === 'multichoice') {
      const selected = Array.isArray(value) ? value : [];
      const allowed = field.options.map((option) => option.value);
      if (selected.some((entry) => !allowed.includes(entry))) {
        errors[field.key] = `${field.label} has an invalid selection.`;
      }
      if (field.requireAll && allowed.some((entry) => !selected.includes(entry))) {
        errors[field.key] = `Select every option under ${field.label}.`;
      }
    }

    if (field.mustEqual && String(value) !== field.mustEqual) {
      errors[field.key] = `${field.label} must be acknowledged.`;
    }

    if (field.type === 'text' || field.type === 'textarea' || field.type === 'signature') {
      const limit = field.maxLength ?? (field.type === 'textarea' ? 2000 : 200);
      if (String(value).length > limit) {
        errors[field.key] = `${field.label} is too long (maximum ${limit} characters).`;
      }
    }
  }

  return errors;
}
