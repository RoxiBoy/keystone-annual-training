import { randomInt, timingSafeEqual } from 'node:crypto';
import { env } from '../config/env.js';
import type { GraphClient } from '../graph/client.js';
import type { ListItem, SiteService } from '../graph/site.js';
import { NotProvisionedError } from '../lib/errors.js';
import { asDateString, asNumber, asString, normalizeEmployeeId, type RosterEmployee } from './roster.js';
import type { AuditService } from './audit.js';

export type AccessCodeStatus = 'Active' | 'Revoked' | 'Used';

export interface AccessCodeRecord {
  itemId: string;
  employeeId: string;
  employeeName: string;
  email: string | null;
  trainingYear: number;
  code: string;
  status: AccessCodeStatus;
  issuedAt: string | null;
  issuedBy: string | null;
  lastUsedAt: string | null;
  emailSentAt: string | null;
  notes: string | null;
}

interface AccessCodeFields {
  Title?: unknown;
  EmployeeID?: unknown;
  EmployeeName?: unknown;
  EmployeeEmail?: unknown;
  TrainingYear?: unknown;
  AccessCode?: unknown;
  Status?: unknown;
  IssuedAt?: unknown;
  IssuedBy?: unknown;
  LastUsedAt?: unknown;
  EmailSentAt?: unknown;
  Notes?: unknown;
}

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 10;

export function generateAccessCode(length = CODE_LENGTH): string {
  let code = '';
  for (let index = 0; index < length; index += 1) {
    code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  }
  return code;
}

export function accessCodesMatch(expected: string, provided: string): boolean {
  const left = Buffer.from(expected.trim().toUpperCase(), 'utf8');
  const right = Buffer.from(provided.trim().toUpperCase(), 'utf8');
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

function mapRecord(item: ListItem<AccessCodeFields>): AccessCodeRecord {
  const fields = item.fields ?? {};
  return {
    itemId: item.id,
    employeeId: normalizeEmployeeId(asString(fields.EmployeeID)),
    employeeName: asString(fields.EmployeeName),
    email: asString(fields.EmployeeEmail) || null,
    trainingYear: asNumber(fields.TrainingYear) ?? env.TRAINING_YEAR,
    code: asString(fields.AccessCode),
    status: (asString(fields.Status) as AccessCodeStatus) || 'Active',
    issuedAt: asDateString(fields.IssuedAt),
    issuedBy: asString(fields.IssuedBy) || null,
    lastUsedAt: asDateString(fields.LastUsedAt),
    emailSentAt: asDateString(fields.EmailSentAt),
    notes: asString(fields.Notes) || null,
  };
}

export class AccessCodeService {
  constructor(
    private readonly graph: GraphClient,
    private readonly site: SiteService,
    private readonly audit: AuditService,
  ) {}

  private async listId(): Promise<string | null> {
    const list = await this.site.findListByName(env.ACCESS_CODES_LIST_NAME);
    return list?.id ?? null;
  }

  async list(year: number = env.TRAINING_YEAR): Promise<AccessCodeRecord[]> {
    const list = await this.site.findListByName(env.ACCESS_CODES_LIST_NAME);
    if (!list) {
      throw new NotProvisionedError(
        `The ${env.ACCESS_CODES_LIST_NAME} list has not been provisioned yet.`,
      );
    }

    const records: AccessCodeRecord[] = [];
    for await (const item of this.graph.paginate<ListItem<AccessCodeFields>>(
      `/sites/${env.SITE_ID}/lists/${list.id}/items`,
      { $expand: 'fields', $top: 999 },
    )) {
      const record = mapRecord(item);
      if (record.employeeId && record.trainingYear === year) records.push(record);
    }
    records.sort((a, b) => a.employeeId.localeCompare(b.employeeId, undefined, { numeric: true }));
    return records;
  }

  async find(
    employeeId: string,
    year: number = env.TRAINING_YEAR,
  ): Promise<AccessCodeRecord | null> {
    const normalized = normalizeEmployeeId(employeeId);
    const list = await this.site.findListByName(env.ACCESS_CODES_LIST_NAME);
    if (!list) return null;

    for await (const item of this.graph.paginate<ListItem<AccessCodeFields>>(
      `/sites/${env.SITE_ID}/lists/${list.id}/items`,
      { $expand: 'fields', $top: 999 },
    )) {
      const record = mapRecord(item);
      if (record.employeeId === normalized && record.trainingYear === year) return record;
    }
    return null;
  }

  /**
   * Returns the active code for login. `Used` stays valid because it only means
   * the employee has signed in at least once.
   */
  async getCode(employeeId: string, year: number = env.TRAINING_YEAR): Promise<string | null> {
    const record = await this.find(employeeId, year);
    if (!record || record.status === 'Revoked') return null;
    return record.code || null;
  }

  async upsert(
    employee: Pick<RosterEmployee, 'employeeId' | 'fullName' | 'email'>,
    year: number,
    code: string,
    issuedBy: string,
  ): Promise<AccessCodeRecord> {
    const list = await this.site.findListByName(env.ACCESS_CODES_LIST_NAME);
    if (!list) {
      throw new NotProvisionedError(
        `The ${env.ACCESS_CODES_LIST_NAME} list has not been provisioned yet.`,
      );
    }

    const normalized = normalizeEmployeeId(employee.employeeId);
    const existing = await this.find(normalized, year);
    const now = new Date().toISOString();
    const fields: AccessCodeFields = {
      Title: normalized,
      EmployeeID: normalized,
      EmployeeName: employee.fullName,
      EmployeeEmail: employee.email,
      TrainingYear: year,
      AccessCode: code.trim().toUpperCase(),
      Status: 'Active',
      IssuedAt: now,
      IssuedBy: issuedBy,
      EmailSentAt: null,
    };

    if (existing) {
      await this.site.updateListItemFields(
        list.id,
        existing.itemId,
        fields as Record<string, unknown>,
      );
      await this.audit.record({
        eventType: 'Access Code Issued',
        actorType: 'Admin',
        actorId: issuedBy,
        targetEmployeeId: normalized,
        trainingYear: year,
        details: { regenerated: true },
      });
      return { ...existing, ...mapRecord({ id: existing.itemId, fields }) };
    }

    const created = await this.site.createListItem(list.id, fields);
    await this.audit.record({
      eventType: 'Access Code Issued',
      actorType: 'Admin',
      actorId: issuedBy,
      targetEmployeeId: normalized,
      trainingYear: year,
      details: { regenerated: false },
    });
    return mapRecord({ id: created.id, fields });
  }

  async ensureForEmployees(
    employees: Array<Pick<RosterEmployee, 'employeeId' | 'fullName' | 'email'>>,
    year: number,
    issuedBy: string,
    options: { regenerate?: boolean } = {},
  ): Promise<{ created: number; updated: number; skipped: number; codes: AccessCodeRecord[] }> {
    const existing = new Map((await this.list(year)).map((record) => [record.employeeId, record]));
    const used = new Set(Array.from(existing.values()).map((record) => record.code));
    const codes: AccessCodeRecord[] = [];
    let created = 0;
    let updated = 0;
    let skipped = 0;

    for (const employee of employees) {
      const normalized = normalizeEmployeeId(employee.employeeId);
      const current = existing.get(normalized);
      if (current && !options.regenerate && current.code) {
        skipped += 1;
        codes.push(current);
        continue;
      }

      let code = generateAccessCode();
      while (used.has(code)) code = generateAccessCode();
      used.add(code);

      const record = await this.upsert(employee, year, code, issuedBy);
      if (current) updated += 1;
      else created += 1;
      codes.push(record);
    }

    return { created, updated, skipped, codes };
  }

  async markUsed(record: AccessCodeRecord): Promise<void> {
    const listId = await this.listId();
    if (!listId) return;
    await this.site.updateListItemFields(listId, record.itemId, {
      LastUsedAt: new Date().toISOString(),
      Status: 'Used',
    });
  }

  async markEmailSent(record: AccessCodeRecord): Promise<void> {
    const listId = await this.listId();
    if (!listId) return;
    await this.site.updateListItemFields(listId, record.itemId, {
      EmailSentAt: new Date().toISOString(),
    });
  }

  async revoke(employeeId: string, year: number, actorId: string): Promise<boolean> {
    const record = await this.find(employeeId, year);
    const listId = await this.listId();
    if (!record || !listId) return false;
    await this.site.updateListItemFields(listId, record.itemId, {
      Status: 'Revoked',
      Notes: `Revoked by ${actorId} at ${new Date().toISOString()}`,
    });
    await this.audit.record({
      eventType: 'Access Code Revoked',
      actorType: 'Admin',
      actorId,
      targetEmployeeId: record.employeeId,
      trainingYear: year,
      details: {},
    });
    return true;
  }
}
