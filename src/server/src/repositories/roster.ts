import { env } from '../config/env.js';
import type { GraphClient } from '../graph/client.js';
import type { DriveItem, ListItem, SiteService } from '../graph/site.js';

export interface RosterEmployee {
  employeeId: string;
  fullName: string;
  firstName: string;
  lastName: string;
  status: string;
  email: string | null;
  phone: string | null;
  folderName: string | null;
  folderId: string | null;
  /** Internal only. Never serialized to the browser. */
  accessCode: string | null;
}

export interface PublicEmployee {
  employeeId: string;
  fullName: string;
  firstName: string;
  lastName: string;
  status: string;
  email: string | null;
  phone: string | null;
  folderName: string | null;
  folderId: string | null;
  hasTrainingCode: boolean;
}

export interface EmployeeFolder {
  id: string;
  name: string;
  employeeId: string | null;
}

interface RosterFields {
  Title?: unknown;
  EmployeeID?: unknown;
  EmployeeStatus?: unknown;
  EmployeeEmail?: unknown;
  Phone?: unknown;
  AccessCode?: unknown;
  TrainingCode?: unknown;
}

const CACHE_MS = 5 * 60_000;

export function asString(value: unknown): string {
  if (value === null || value === undefined) return '';
  return String(value).trim();
}

export function asNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export function asBoolean(value: unknown): boolean {
  if (typeof value === 'boolean') return value;
  const normalized = asString(value).toLowerCase();
  return normalized === 'true' || normalized === 'yes' || normalized === '1';
}

export function asDateString(value: unknown): string | null {
  const text = asString(value);
  return text ? text : null;
}

export function normalizeEmployeeId(value: string): string {
  const trimmed = value.trim().toUpperCase();
  if (/^\d+$/.test(trimmed)) return `E${trimmed.padStart(3, '0')}`;
  return trimmed;
}

export function normalizeName(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function nameMatches(fullName: string, typedName: string): boolean {
  const normalizedFull = normalizeName(fullName);
  const normalizedTyped = normalizeName(typedName);
  if (!normalizedFull || !normalizedTyped) return false;
  if (normalizedFull === normalizedTyped) return true;
  return normalizedFull.split(' ').includes(normalizedTyped);
}

function splitName(fullName: string): { firstName: string; lastName: string } {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return { firstName: '', lastName: '' };
  if (parts.length === 1) return { firstName: parts[0]!, lastName: parts[0]! };
  // The roster appears to use "Last First", but we expose both tokens and never
  // rely on this split for authentication.
  return { firstName: parts[0]!, lastName: parts[parts.length - 1]! };
}

export function toPublicEmployee(employee: RosterEmployee): PublicEmployee {
  return {
    employeeId: employee.employeeId,
    fullName: employee.fullName,
    firstName: employee.firstName,
    lastName: employee.lastName,
    status: employee.status,
    email: employee.email,
    phone: employee.phone,
    folderName: employee.folderName,
    folderId: employee.folderId,
    hasTrainingCode: Boolean(employee.accessCode),
  };
}

export class RosterService {
  private rosterCache?: { at: number; employees: RosterEmployee[] };
  private folderCache?: { at: number; folders: EmployeeFolder[] };

  constructor(
    private readonly graph: GraphClient,
    private readonly site: SiteService,
  ) {}

  async listEmployees(force = false): Promise<RosterEmployee[]> {
    if (!force && this.rosterCache && Date.now() - this.rosterCache.at < CACHE_MS) {
      return this.rosterCache.employees;
    }

    const list = await this.site.getListByName(env.ROSTER_LIST_NAME);
    const employees: RosterEmployee[] = [];

    for await (const item of this.graph.paginate<ListItem<RosterFields>>(
      `/sites/${env.SITE_ID}/lists/${list.id}/items`,
      { $expand: 'fields', $top: 999 },
    )) {
      const fields = item.fields ?? {};
      const employeeId = normalizeEmployeeId(asString(fields.EmployeeID));
      if (!employeeId) continue;

      const fullName = asString(fields.Title) || asString((fields as Record<string, unknown>).EmployeeName);
      const { firstName, lastName } = splitName(fullName);

      employees.push({
        employeeId,
        fullName,
        firstName,
        lastName,
        status: asString(fields.EmployeeStatus) || 'Unknown',
        email: asString(fields.EmployeeEmail) || null,
        phone: asString(fields.Phone) || null,
        folderName: null,
        folderId: null,
        accessCode: asString(fields.AccessCode) || asString(fields.TrainingCode) || null,
      });
    }

    employees.sort((a, b) => a.employeeId.localeCompare(b.employeeId, undefined, { numeric: true }));
    this.rosterCache = { at: Date.now(), employees };
    return employees;
  }

  async listEmployeeFolders(force = false): Promise<EmployeeFolder[]> {
    if (!force && this.folderCache && Date.now() - this.folderCache.at < CACHE_MS) {
      return this.folderCache.folders;
    }

    const children = await this.site.getRootChildren(env.EMPLOYEE_FOLDER_ROOT);
    const folders = children
      .filter((item: DriveItem) => Boolean(item.folder))
      .map((item) => {
        const match = item.name.match(/^(E\d+)/i);
        return {
          id: item.id,
          name: item.name,
          employeeId: match?.[1] ? normalizeEmployeeId(match[1]) : null,
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));

    this.folderCache = { at: Date.now(), folders };
    return folders;
  }

  async listEmployeesWithFolders(force = false): Promise<RosterEmployee[]> {
    const [employees, folders] = await Promise.all([
      this.listEmployees(force),
      this.listEmployeeFolders(force),
    ]);
    const folderByEmployee = new Map<string, EmployeeFolder>();
    for (const folder of folders) {
      if (folder.employeeId && !folderByEmployee.has(folder.employeeId)) {
        folderByEmployee.set(folder.employeeId, folder);
      }
    }
    return employees.map((employee) => {
      const folder = folderByEmployee.get(employee.employeeId);
      return { ...employee, folderName: folder?.name ?? null, folderId: folder?.id ?? null };
    });
  }

  async findById(employeeId: string): Promise<RosterEmployee | null> {
    const normalized = normalizeEmployeeId(employeeId);
    const employees = await this.listEmployeesWithFolders();
    return employees.find((employee) => employee.employeeId === normalized) ?? null;
  }

  /**
   * Returns the training code from the roster or the employee folder, if either
   * has been provisioned. This is the only place that reads the code.
   */
  async getTrainingCode(employee: RosterEmployee): Promise<string | null> {
    if (employee.accessCode) return employee.accessCode;
    if (!employee.folderId) return null;

    try {
      const fields = await this.site.getListItemFields(employee.folderId);
      return asString(fields.TrainingCode) || asString(fields.AccessCode) || null;
    } catch {
      return null;
    }
  }
}
