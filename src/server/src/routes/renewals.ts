import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { env } from '../config/env.js';
import { AppError, NotFoundError } from '../lib/errors.js';
import type { Services } from '../services.js';

const RENEWAL_TYPES = ['employee', 'consumer'] as const;

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB
const ALLOWED_CONTENT_TYPES = new Map<string, string>([
  ['application/pdf', '.pdf'],
  ['image/jpeg', '.jpg'],
  ['image/png', '.png'],
  ['image/heic', '.heic'],
  ['image/heif', '.heif'],
]);

const EMPLOYEE_DOC_TYPES = new Set([
  'Photo ID',
  'Social Security',
  'Employment Application',
  'I-9',
  'W-4',
  'PA state police clearance',
  'PA Child Abuse Clearance',
  'FBI Fingerprint Clearance',
  'FBI Child Abuse Clearance',
  'TB skin Test PPD',
  'TB blood Test',
  'Chest X-ray',
  'Annual Training',
  'Driver License',
  'Proof of Citizenship',
  'Other',
  'TB Treatment/Medication Proof',
]);

const lookupQuerySchema = z.object({
  type: z.enum(RENEWAL_TYPES),
  id: z.string().trim().min(1).max(64),
  documentType: z.string().trim().max(120).optional().default(''),
  rowId: z.string().trim().max(64).optional().default(''),
  token: z.string().trim().max(256).optional().default(''),
});

const submitSchema = z.object({
  type: z.enum(RENEWAL_TYPES),
  id: z.string().trim().min(1).max(64),
  documentType: z.string().trim().min(1).max(120),
  rowId: z.string().trim().max(64).optional().default(''),
  token: z.string().trim().max(256).optional().default(''),
  submittedByName: z.string().trim().min(2).max(120),
  submittedByEmail: z.string().trim().email().max(200).optional().or(z.literal('')).default(''),
  issueDate: z.string().trim().max(40).optional().default(''),
  expirationDate: z.string().trim().max(40).optional().default(''),
  notes: z.string().trim().max(2000).optional().default(''),
  fileName: z.string().trim().min(1).max(200),
  contentType: z.string().trim().min(1).max(120),
  fileBase64: z.string().min(1).max(Math.ceil((MAX_UPLOAD_BYTES * 4) / 3) + 100),
});

function clean(value: unknown): string {
  if (value === null || value === undefined) return '';
  return String(value).trim();
}

function normalizeEmployeeId(value: string): string {
  const trimmed = value.trim().toUpperCase();
  if (/^\d+$/.test(trimmed)) return `E${trimmed.padStart(3, '0')}`;
  return trimmed;
}

function safeFileName(name: string): string {
  const stripped = name.replace(/[\\/:*?"<>|#%\u0000-\u001f]/g, '-').replace(/\s+/g, ' ').trim();
  return stripped.slice(0, 180) || 'renewal-document';
}

function parseIsoDate(label: string, value: string): string | null {
  const text = value.trim();
  if (!text) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    throw new AppError(400, 'INVALID_DATE', `${label} must be in YYYY-MM-DD format.`, { field: label });
  }
  const date = new Date(`${text}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) {
    throw new AppError(400, 'INVALID_DATE', `${label} is not a valid date.`, { field: label });
  }
  return text;
}

function decodeBase64File(fileBase64: string, contentType: string): Buffer {
  const normalized = fileBase64.includes(',') ? fileBase64.split(',').pop()! : fileBase64;
  let buffer: Buffer;
  try {
    buffer = Buffer.from(normalized, 'base64');
  } catch {
    throw new AppError(400, 'INVALID_FILE', 'The uploaded file could not be read.');
  }
  if (!buffer.length) {
    throw new AppError(400, 'INVALID_FILE', 'The uploaded file is empty.');
  }
  if (buffer.length > MAX_UPLOAD_BYTES) {
    throw new AppError(400, 'FILE_TOO_LARGE', `The file is too large. Maximum size is ${MAX_UPLOAD_BYTES / (1024 * 1024)} MB.`);
  }
  if (!ALLOWED_CONTENT_TYPES.has(contentType.toLowerCase())) {
    throw new AppError(400, 'UNSUPPORTED_FILE_TYPE', 'Only PDF, JPG, PNG, HEIC, or HEIF files are accepted.');
  }
  return buffer;
}

function extensionFor(contentType: string, fileName: string): string {
  const byType = ALLOWED_CONTENT_TYPES.get(contentType.toLowerCase());
  if (byType) return byType;
  const match = /\.([a-z0-9]{2,5})$/i.exec(fileName);
  return match ? `.${match[1].toLowerCase()}` : '';
}

async function findEmployee(services: Services, rawId: string) {
  const employeeId = normalizeEmployeeId(rawId);
  const employees = await services.roster.listEmployeesWithFolders();
  const employee = employees.find((entry) => entry.employeeId.toUpperCase() === employeeId);
  if (!employee) throw new NotFoundError(`No employee record was found for ${employeeId}.`);
  return { employee, employeeId };
}

async function findConsumerRows(services: Services, consumerId: string) {
  const list = await services.site.findListByName('Keystone Consumer Compliance Tracker');
  if (!list) throw new NotFoundError('The consumer compliance tracker was not found.');
  const rows: Array<{ id: string; fields: Record<string, unknown> }> = [];
  for await (const item of services.graph.paginate<Record<string, unknown>>(
    `/sites/${env.SITE_ID}/lists/${list.id}/items`,
    { $expand: 'fields', $top: 999 },
  )) {
    const fields = ((item as any).fields ?? {}) as Record<string, unknown>;
    if (clean(fields.ConsumerID).toUpperCase() === consumerId.toUpperCase()) {
      rows.push({ id: clean((item as any).id), fields });
    }
  }
  return { list, rows };
}

function publicEmployeeContext(employee: Awaited<ReturnType<typeof findEmployee>>['employee']) {
  return {
    type: 'employee' as const,
    id: employee.employeeId,
    name: employee.fullName,
    status: employee.status,
    email: employee.email,
    folderName: employee.folderName,
    hasFolder: !!employee.folderId,
  };
}

function publicConsumerContext(row: { id: string; fields: Record<string, unknown> }) {
  const f = row.fields;
  const evidence = f.SharePointEvidenceLink as any;
  return {
    type: 'consumer' as const,
    rowId: row.id,
    id: clean(f.ConsumerID),
    name: clean(f.Title),
    status: clean(f.ConsumerStatus),
    documentType: clean(f.DocumentType),
    expirationDate: clean(f.ExpirationDate).slice(0, 10) || null,
    issueDate: clean(f.IssueDate).slice(0, 10) || null,
    documentStatus: clean(f.DocumentStatus),
    evidenceLink: typeof evidence === 'object' && evidence !== null ? clean(evidence.Url) : clean(evidence),
  };
}

function getDocLibraryName() {
  return 'DCW and Employee Records';
}

function encodeDrivePath(path: string): string {
  return path
    .split('/')
    .filter(Boolean)
    .map((segment) => encodeURIComponent(segment))
    .join('/');
}

async function ensureDriveFolder(services: Services, driveId: string, folderName: string): Promise<void> {
  try {
    await services.graph.request(`/drives/${driveId}/root:/${encodeDrivePath(folderName)}`, {
      method: 'GET',
      query: { $select: 'id,name,folder' },
    });
  } catch (error: any) {
    if (error?.status !== 404) throw error;
    await services.graph.request(`/drives/${driveId}/root/children`, {
      method: 'POST',
      body: {
        name: folderName,
        folder: {},
        '@microsoft.graph.conflictBehavior': 'replace',
      },
    });
  }
}

export function renewalRoutes(services: Services) {
  return async function registerRenewalRoutes(app: FastifyInstance): Promise<void> {
    app.get(
      '/renewals/context',
      { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } },
      async (request) => {
        const query = lookupQuerySchema.parse(request.query);

        if (query.type === 'employee') {
          const { employee } = await findEmployee(services, query.id);
          return {
            context: publicEmployeeContext(employee),
            documentType: query.documentType || null,
            documentTypes: Array.from(EMPLOYEE_DOC_TYPES),
            saveLocation: {
              library: getDocLibraryName(),
              note: 'The renewed file is saved to the DCW and Employee Records library with employee metadata.',
            },
          };
        }

        const consumerId = query.id.trim();
        const { rows } = await findConsumerRows(services, consumerId);
        if (rows.length === 0) {
          throw new NotFoundError(`No consumer compliance record was found for ${consumerId}.`);
        }

        const selected = query.rowId
          ? rows.find((row) => row.id === query.rowId)
          : query.documentType
            ? rows.find((row) => clean(row.fields.DocumentType).toLowerCase() === query.documentType.toLowerCase())
            : rows[0];

        return {
          context: publicConsumerContext(selected ?? rows[0]),
          matches: rows.map(publicConsumerContext),
          documentType: query.documentType || (selected ? clean(selected.fields.DocumentType) : null),
          saveLocation: {
            library: 'Shared Documents',
            folder: `Keystone Consumers/${consumerId}`,
            note: 'The renewed file is saved to the consumer folder and the compliance tracker row is updated with the new evidence link and dates.',
          },
        };
      },
    );

    app.post(
      '/renewals/submit',
      {
        config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
        bodyLimit: 15 * 1024 * 1024,
      },
      async (request) => {
        const body = submitSchema.parse(request.body);
        const issueDate = parseIsoDate('Issue date', body.issueDate);
        const expirationDate = parseIsoDate('Expiration date', body.expirationDate);
        const buffer = decodeBase64File(body.fileBase64, body.contentType);
        const ext = extensionFor(body.contentType, body.fileName);
        const stamp = new Date().toISOString().slice(0, 10);

        if (body.type === 'employee') {
          const { employee, employeeId } = await findEmployee(services, body.id);
          const documentType = body.documentType.trim();
          if (!EMPLOYEE_DOC_TYPES.has(documentType)) {
            throw new AppError(400, 'INVALID_DOCUMENT_TYPE', 'Select a valid employee document type.');
          }

          const baseName = safeFileName(body.fileName.replace(/\.[^.]+$/, ''));
          const fileName = `${employeeId} - ${documentType} - ${stamp} - ${baseName}${ext}`;

          // Upload into DCW and Employee Records library drive.
          const library = await services.site.getListByName(getDocLibraryName());
          const drive = await services.graph.request<{ id: string }>(`/sites/${env.SITE_ID}/lists/${library.id}/drive?$select=id`);
          await ensureDriveFolder(services, drive.id, 'Renewals');

          const safePathName = safeFileName(fileName);
          const uploadPath = `Renewals/${safePathName}`;
          const uploaded = await services.graph.requestBuffer<any>(
            `/drives/${drive.id}/root:/${encodeDrivePath(uploadPath)}:/content`,
            { method: 'PUT', body: buffer, contentType: body.contentType.toLowerCase() },
          );

          const fields: Record<string, unknown> = {
            Employee_x002f_DCWName: employee.fullName,
            DocumentType: documentType,
            DocumentStatus: 'Current',
            EmployeeStatus: employee.status || 'Active',
          };
          if (employee.email) fields.DCWEmail = employee.email;
          if (issueDate) fields.Issue_x002f_CompletionDate = issueDate;
          if (expirationDate) fields.ExpirationDates = expirationDate;
          if (body.notes) fields.LastReminderLevel = `Renewed via portal ${stamp}`;

          await services.graph.patch(
            `/drives/${drive.id}/items/${uploaded.id}/listItem/fields`,
            fields,
          );

          await services.audit.record({
            eventType: 'renewal.employee.submitted',
            actorType: 'Employee',
            actorId: body.submittedByName,
            targetEmployeeId: employeeId,
            trainingYear: env.TRAINING_YEAR,
            details: {
              employeeId,
              documentType,
              fileName: safePathName,
              issueDate,
              expirationDate,
              tokenPresent: !!body.token,
            },
          });

          return {
            ok: true,
            type: 'employee',
            employeeId,
            documentType,
            fileName: safePathName,
            webUrl: uploaded.webUrl ?? null,
            message: 'Document uploaded successfully. The office can review the renewed document in SharePoint.',
          };
        }

        // Consumer
        const consumerId = body.id.trim();
        const { list, rows } = await findConsumerRows(services, consumerId);
        if (rows.length === 0) {
          throw new NotFoundError(`No consumer compliance record was found for ${consumerId}.`);
        }
        const selected = body.rowId
          ? rows.find((row) => row.id === body.rowId)
          : rows.find((row) => clean(row.fields.DocumentType).toLowerCase() === body.documentType.toLowerCase()) || rows[0];
        if (!selected) {
          throw new NotFoundError('The selected consumer document record was not found.');
        }

        const documentType = body.documentType.trim() || clean(selected.fields.DocumentType) || 'Document';
        const consumerName = clean(selected.fields.Title) || consumerId;
        const folderName = `${consumerId} - ${safeFileName(consumerName)}`.slice(0, 100);
        const consumerFolderPath = `Keystone Consumers/${folderName}`;
        await services.site.ensureFolderPath(consumerFolderPath);

        const baseName = safeFileName(body.fileName.replace(/\.[^.]+$/, ''));
        const fileName = `${consumerId} - ${documentType} - ${stamp} - ${baseName}${ext}`;
        const uploaded = await services.site.uploadSmallFileToPath(
          consumerFolderPath,
          fileName,
          buffer,
          body.contentType.toLowerCase(),
        );

        const patch: Record<string, unknown> = {
          DocumentStatus: 'Current',
          IssueDate: issueDate ?? null,
          ExpirationDate: expirationDate ?? null,
          LastReminderDate: new Date().toISOString(),
          LastReminderLevel: 'RenewedViaPortal',
        };
        if (uploaded.webUrl) {
          patch.SharePointEvidenceLink = { Url: uploaded.webUrl, Description: fileName };
        }
        if (body.notes) {
          const existing = clean(selected.fields.Notes);
          patch.Notes = [existing, `[${stamp}] Renewal submitted by ${body.submittedByName}: ${body.notes}`].filter(Boolean).join('\n');
        }

        await services.graph.patch(`/sites/${env.SITE_ID}/lists/${list.id}/items/${selected.id}/fields`, patch);

        await services.audit.record({
          eventType: 'renewal.consumer.submitted',
          actorType: 'Employee',
          actorId: body.submittedByName,
          targetEmployeeId: null,
          trainingYear: env.TRAINING_YEAR,
          details: {
            consumerId,
            rowId: selected.id,
            documentType,
            fileName,
            issueDate,
            expirationDate,
            tokenPresent: !!body.token,
          },
        });

        return {
          ok: true,
          type: 'consumer',
          consumerId,
          rowId: selected.id,
          documentType,
          fileName,
          webUrl: uploaded.webUrl ?? null,
          message: 'Document uploaded successfully. The compliance tracker was updated.',
        };
      },
    );
  };
}
