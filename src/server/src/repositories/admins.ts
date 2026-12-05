import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { env } from '../config/env.js';
import type { GraphClient } from '../graph/client.js';
import type { ListItem, SiteService } from '../graph/site.js';
import { AppError, NotProvisionedError, UnauthorizedError } from '../lib/errors.js';
import { asBoolean, asDateString, asString } from './roster.js';
import type { AuditService } from './audit.js';

export type AdminRole = 'Training Admin' | 'Supervisor' | 'IT Admin';

export interface AdminAccount {
  itemId: string;
  username: string;
  displayName: string;
  email: string | null;
  passwordHash: string;
  role: AdminRole;
  active: boolean;
  lastLoginAt: string | null;
  createdAt: string | null;
  notes: string | null;
  bootstrap: boolean;
}

interface AdminFields {
  Title?: unknown;
  Username?: unknown;
  DisplayName?: unknown;
  Email?: unknown;
  PasswordHash?: unknown;
  Role?: unknown;
  Active?: unknown;
  LastLoginAt?: unknown;
  CreatedAt?: unknown;
  Notes?: unknown;
}

const SCRYPT_KEY_LENGTH = 64;

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  const hash = scryptSync(password, salt, SCRYPT_KEY_LENGTH).toString('hex');
  return `scrypt$${salt}$${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  try {
    const expected = Buffer.from(expectedHex, 'hex');
    const actual = scryptSync(password, salt, expected.length);
    return expected.length === actual.length && timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

function mapRecord(item: ListItem<AdminFields>): AdminAccount {
  const fields = item.fields ?? {};
  const active =
    fields.Active === undefined || fields.Active === null || fields.Active === ''
      ? true
      : asBoolean(fields.Active);
  return {
    itemId: item.id,
    username: asString(fields.Username) || asString(fields.Title),
    displayName: asString(fields.DisplayName) || asString(fields.Username),
    email: asString(fields.Email) || null,
    passwordHash: asString(fields.PasswordHash),
    role: (asString(fields.Role) as AdminRole) || 'Training Admin',
    active,
    lastLoginAt: asDateString(fields.LastLoginAt),
    createdAt: asDateString(fields.CreatedAt),
    notes: asString(fields.Notes) || null,
    bootstrap: false,
  };
}

function bootstrapAccount(): AdminAccount | null {
  if (!env.ADMIN_BOOTSTRAP_USERNAME || !env.ADMIN_BOOTSTRAP_PASSWORD) return null;
  return {
    itemId: 'bootstrap',
    username: env.ADMIN_BOOTSTRAP_USERNAME,
    displayName: env.ADMIN_BOOTSTRAP_NAME,
    email: null,
    passwordHash: '',
    role: 'IT Admin',
    active: true,
    lastLoginAt: null,
    createdAt: null,
    notes: 'Environment bootstrap account. Create an AT Admins row and remove the bootstrap env values.',
    bootstrap: true,
  };
}

export function toPublicAdmin(account: AdminAccount) {
  return {
    username: account.username,
    displayName: account.displayName,
    email: account.email,
    role: account.role,
    active: account.active,
    lastLoginAt: account.lastLoginAt,
    bootstrap: account.bootstrap,
  };
}

export class AdminService {
  constructor(
    private readonly graph: GraphClient,
    private readonly site: SiteService,
    private readonly audit: AuditService,
  ) {}

  private async listId(): Promise<string | null> {
    const list = await this.site.findListByName(env.ADMINS_LIST_NAME);
    return list?.id ?? null;
  }

  async list(): Promise<AdminAccount[]> {
    const list = await this.site.findListByName(env.ADMINS_LIST_NAME);
    if (!list) {
      throw new NotProvisionedError(
        `The ${env.ADMINS_LIST_NAME} list has not been provisioned yet. The bootstrap admin can still sign in.`,
      );
    }

    const accounts: AdminAccount[] = [];
    for await (const item of this.graph.paginate<ListItem<AdminFields>>(
      `/sites/${env.SITE_ID}/lists/${list.id}/items`,
      { $expand: 'fields', $top: 999 },
    )) {
      const account = mapRecord(item);
      if (account.username) accounts.push(account);
    }
    accounts.sort((a, b) => a.username.localeCompare(b.username));
    return accounts;
  }

  async findByUsername(username: string): Promise<AdminAccount | null> {
    const wanted = username.trim().toLowerCase();
    if (!wanted) return null;
    const list = await this.site.findListByName(env.ADMINS_LIST_NAME);
    if (!list) return null;

    for await (const item of this.graph.paginate<ListItem<AdminFields>>(
      `/sites/${env.SITE_ID}/lists/${list.id}/items`,
      { $expand: 'fields', $top: 999 },
    )) {
      const account = mapRecord(item);
      if (account.username.toLowerCase() === wanted) return account;
    }
    return null;
  }

  async authenticate(username: string, password: string): Promise<AdminAccount> {
    const wanted = username.trim();
    const account = await this.findByUsername(wanted);

    if (account) {
      if (!account.active || !verifyPassword(password, account.passwordHash)) {
        await this.auditLoginFailure(wanted);
        throw new UnauthorizedError('The username or password is incorrect.');
      }
      await this.recordLogin(account);
      return account;
    }

    const bootstrap = bootstrapAccount();
    if (bootstrap && bootstrap.username.toLowerCase() === wanted.toLowerCase()) {
      if (!bootstrapPasswordMatches(password)) {
        await this.auditLoginFailure(wanted);
        throw new UnauthorizedError('The username or password is incorrect.');
      }
      await this.audit.record({
        eventType: 'Admin Login',
        actorType: 'Admin',
        actorId: bootstrap.username,
        trainingYear: env.TRAINING_YEAR,
        details: { bootstrap: true },
      });
      return bootstrap;
    }

    await this.auditLoginFailure(wanted);
    if (!account && !bootstrap) {
      throw new AppError(
        503,
        'ADMIN_NOT_CONFIGURED',
        'No administrator account is configured yet. Create the AT Admins list or set ADMIN_BOOTSTRAP_USERNAME and ADMIN_BOOTSTRAP_PASSWORD.',
      );
    }
    throw new UnauthorizedError('The username or password is incorrect.');
  }

  async create(input: {
    username: string;
    password: string;
    displayName: string;
    email?: string | null;
    role: AdminRole;
    notes?: string | null;
  }): Promise<AdminAccount> {
    const list = await this.site.findListByName(env.ADMINS_LIST_NAME);
    if (!list) {
      throw new NotProvisionedError(
        `The ${env.ADMINS_LIST_NAME} list has not been provisioned yet.`,
      );
    }
    const existing = await this.findByUsername(input.username);
    if (existing) {
      throw new AppError(409, 'ADMIN_EXISTS', 'An administrator with that username already exists.');
    }

    const now = new Date().toISOString();
    const fields: AdminFields = {
      Title: input.username.trim(),
      Username: input.username.trim(),
      DisplayName: input.displayName.trim() || input.username.trim(),
      Email: input.email ?? null,
      PasswordHash: hashPassword(input.password),
      Role: input.role,
      Active: true,
      CreatedAt: now,
      Notes: input.notes ?? null,
    };
    const created = await this.site.createListItem(list.id, fields);
    return mapRecord({ id: created.id, fields });
  }

  async update(
    username: string,
    changes: {
      displayName?: string;
      email?: string | null;
      role?: AdminRole;
      active?: boolean;
      password?: string;
      notes?: string | null;
    },
  ): Promise<AdminAccount> {
    const list = await this.site.findListByName(env.ADMINS_LIST_NAME);
    if (!list) {
      throw new NotProvisionedError(
        `The ${env.ADMINS_LIST_NAME} list has not been provisioned yet.`,
      );
    }
    const account = await this.findByUsername(username);
    if (!account) throw new AppError(404, 'ADMIN_NOT_FOUND', 'That administrator was not found.');

    const fields: AdminFields = {};
    if (changes.displayName !== undefined) fields.DisplayName = changes.displayName;
    if (changes.email !== undefined) fields.Email = changes.email;
    if (changes.role !== undefined) fields.Role = changes.role;
    if (changes.active !== undefined) fields.Active = changes.active;
    if (changes.notes !== undefined) fields.Notes = changes.notes;
    if (changes.password) fields.PasswordHash = hashPassword(changes.password);

    await this.site.updateListItemFields(
      list.id,
      account.itemId,
      fields as Record<string, unknown>,
    );
    const updated = await this.findByUsername(account.username);
    if (!updated) throw new AppError(404, 'ADMIN_NOT_FOUND', 'That administrator was not found.');
    return updated;
  }

  async recordLogin(account: AdminAccount): Promise<void> {
    const listId = await this.listId();
    if (listId && !account.bootstrap) {
      await this.site.updateListItemFields(listId, account.itemId, {
        LastLoginAt: new Date().toISOString(),
      });
    }
    await this.audit.record({
      eventType: 'Admin Login',
      actorType: 'Admin',
      actorId: account.username,
      trainingYear: env.TRAINING_YEAR,
      details: { role: account.role },
    });
  }

  private async auditLoginFailure(username: string): Promise<void> {
    await this.audit.record({
      eventType: 'Admin Login Failed',
      actorType: 'Admin',
      actorId: username,
      trainingYear: env.TRAINING_YEAR,
      details: {},
    });
  }
}

/**
 * The bootstrap password lives only in the environment, so compare it directly
 * with a constant-time check. It is never persisted or hashed into the list.
 */
function bootstrapPasswordMatches(provided: string): boolean {
  const expected = Buffer.from(env.ADMIN_BOOTSTRAP_PASSWORD ?? '', 'utf8');
  const actual = Buffer.from(provided, 'utf8');
  if (expected.length === 0 || expected.length !== actual.length) return false;
  return timingSafeEqual(expected, actual);
}
