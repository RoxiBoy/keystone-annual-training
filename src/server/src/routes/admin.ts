import type { FastifyInstance, FastifyReply } from 'fastify';
import { z } from 'zod';
import { currentAdmin, requireAdmin } from '../auth/admin-guard.js';
import { createAdminSessionToken } from '../auth/admin-session.js';
import {
  ACKNOWLEDGMENT_FORM_KEY,
  FORM_DEFINITIONS,
  HEALTH_FORM_KEYS,
} from '../config/forms.js';
import { QUIZ_SETTINGS, listQuizQuestions } from '../config/quiz.js';
import { env } from '../config/env.js';
import { AppError, ForbiddenError, NotProvisionedError, NotFoundError } from '../lib/errors.js';
import { toPublicAdmin, type AdminRole } from '../repositories/admins.js';
import { isCompleteStatus } from '../repositories/forms.js';
import { toPublicEmployee } from '../repositories/roster.js';
import { buildCertificatePdf } from '../services/certificate.js';
import type { ColumnDefinition } from '../graph/site.js';
import type { Services } from '../services.js';

const HISTORY_LIST_NAME = '2026 Quiz Attempt History';

const loginSchema = z.object({
  username: z.string().trim().min(1).max(80),
  password: z.string().min(1).max(200),
});

const employeeIdsSchema = z.object({
  employeeIds: z.array(z.string().trim().min(1).max(32)).max(500).optional(),
  regenerate: z.boolean().optional(),
});

const emailCodesSchema = z.object({
  employeeIds: z.array(z.string().trim().min(1).max(32)).max(500).optional(),
});

const testEmailSchema = z.object({
  to: z.string().trim().email().max(200),
});

const reviewSchema = z.object({
  action: z.enum(['validate', 'reject']),
  notes: z.string().trim().max(2000).optional(),
});

const createAdminSchema = z.object({
  username: z.string().trim().min(3).max(80),
  password: z.string().min(10).max(200),
  displayName: z.string().trim().min(1).max(120),
  email: z.string().trim().email().max(200).optional(),
  role: z.enum(['Training Admin', 'Supervisor', 'IT Admin']),
  notes: z.string().trim().max(2000).optional(),
});

const updateAdminSchema = z.object({
  displayName: z.string().trim().min(1).max(120).optional(),
  email: z.string().trim().email().max(200).nullable().optional(),
  role: z.enum(['Training Admin', 'Supervisor', 'IT Admin']).optional(),
  active: z.boolean().optional(),
  password: z.string().min(10).max(200).optional(),
  notes: z.string().trim().max(2000).nullable().optional(),
});

function columnType(column: ColumnDefinition): string {
  const types: Array<keyof ColumnDefinition> = [
    'text',
    'choice',
    'boolean',
    'dateTime',
    'number',
    'personOrGroup',
    'lookup',
    'calculated',
    'currency',
    'hyperlinkOrPicture',
  ];
  for (const type of types) {
    if (column[type]) return type;
  }
  return 'unknown';
}

function serializeColumn(column: ColumnDefinition) {
  return {
    name: column.name,
    displayName: column.displayName,
    type: columnType(column),
    required: Boolean(column.required),
    hidden: Boolean(column.hidden),
    readOnly: Boolean(column.readOnly),
    choices: column.choice?.choices ?? null,
  };
}

function assertRole(role: AdminRole, allowed: AdminRole[]): void {
  if (!allowed.includes(role)) {
    throw new ForbiddenError('Your administrator role does not allow this action.');
  }
}

function uniqueIds(values: string[] | undefined): Set<string> | null {
  if (!values || values.length === 0) return null;
  return new Set(values.map((value) => value.trim().toUpperCase()));
}

async function activeEmployees(services: Services) {
  const employees = await services.roster.listEmployeesWithFolders();
  return employees.filter((employee) => employee.status.toLowerCase() === 'active');
}

interface CertificateEvaluation {
  employee: Awaited<ReturnType<Services['roster']['findById']>>;
  eligible: boolean;
  score: number | null;
  gates: Array<{ key: string; label: string; met: boolean }>;
}

async function evaluateCertificate(
  services: Services,
  employeeId: string,
  year: number,
): Promise<CertificateEvaluation> {
  const employee = await services.roster.findById(employeeId);
  if (!employee) throw new NotFoundError('Employee not found.');

  const [record, videos, quiz, formsSummary] = await Promise.all([
    services.tracker.find(employee.employeeId, year),
    services.videos.listVideos(),
    services.quizAttempts.summary(employee.employeeId, year).catch((error: unknown) => {
      if (error instanceof NotFoundError) return { attempts: [], state: null };
      throw error;
    }),
    services.forms.summary(employee.employeeId, year),
  ]);

  const progress = await services.videoProgress.getMap(employee.employeeId, year).catch((error: unknown) => {
    if (error instanceof NotFoundError) return {};
    throw error;
  });
  const completed = Object.values(progress).filter((entry) => entry.completed).length;
  const videosComplete =
    (record?.videoCompleted ?? false) || (videos.length > 0 && completed >= videos.length);
  const quizPassed = (quiz.state?.passed ?? false) || (record?.finalPassed ?? false);

  const trackerHealth: Record<string, boolean> = {
    'tb-screening': record?.tbScreeningCompleted ?? false,
    'tb-risk': record?.baselineTbRiskAssessmentComplete ?? false,
    'health-statement': record?.healthStatementCompleted ?? false,
    'hep-b': record?.hepBFormCompleted ?? false,
  };
  const perForm: Record<string, boolean> = {};
  for (const key of HEALTH_FORM_KEYS) {
    const status = formsSummary.statuses[key];
    perForm[key] = status?.provisioned ? isCompleteStatus(status.status) : (trackerHealth[key] ?? false);
  }
  const healthComplete = HEALTH_FORM_KEYS.every((key) => perForm[key]);
  const acknowledgmentStatus = formsSummary.statuses[ACKNOWLEDGMENT_FORM_KEY];
  const acknowledgmentComplete = acknowledgmentStatus?.provisioned
    ? isCompleteStatus(acknowledgmentStatus.status)
    : (record?.acknowledgementSigned ?? false);

  const gates = [
    { key: 'videos', label: 'Required videos complete', met: videosComplete },
    { key: 'quiz', label: 'Knowledge Check passed', met: quizPassed },
    { key: 'tb-screening', label: 'TB Screening received', met: perForm['tb-screening'] ?? false },
    { key: 'tb-risk', label: 'TB Risk Assessment received', met: perForm['tb-risk'] ?? false },
    {
      key: 'health-statement',
      label: 'Health Statement received',
      met: perForm['health-statement'] ?? false,
    },
    { key: 'hep-b', label: 'Hepatitis B Acknowledgment received', met: perForm['hep-b'] ?? false },
    {
      key: 'acknowledgment',
      label: 'Annual acknowledgment signed',
      met: acknowledgmentComplete,
    },
  ];

  return {
    employee,
    eligible: gates.every((gate) => gate.met),
    score: quiz.state?.bestScore ?? record?.latestCount ?? null,
    gates,
  };
}

function sendPdf(reply: FastifyReply, bytes: Uint8Array, filename: string) {
  return reply
    .header('content-type', 'application/pdf')
    .header('content-disposition', `attachment; filename="${filename}"`)
    .send(Buffer.from(bytes));
}

export function adminRoutes(services: Services) {
  return async function registerAdminRoutes(app: FastifyInstance): Promise<void> {
    app.addHook('preHandler', async (request, reply) => {
      const path = (request.url.split('?')[0] ?? '').toLowerCase();
      if (path.endsWith('/admin/auth/login') || path.endsWith('/admin/auth/logout')) return;
      await requireAdmin(request, reply);
    });

    app.post(
      '/admin/auth/login',
      { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } },
      async (request, reply) => {
        const body = loginSchema.parse(request.body ?? {});
        const account = await services.admins.authenticate(body.username, body.password);
        const token = await createAdminSessionToken({
          username: account.username,
          displayName: account.displayName,
          role: account.role,
          bootstrap: account.bootstrap,
        });
        reply.setCookie(env.ADMIN_SESSION_COOKIE_NAME, token, {
          httpOnly: true,
          secure: env.IS_PRODUCTION,
          sameSite: 'lax',
          path: '/',
          maxAge: env.ADMIN_SESSION_TTL_HOURS * 60 * 60,
        });
        return { admin: toPublicAdmin(account) };
      },
    );

    app.post('/admin/auth/logout', async (request, reply) => {
      const admin = request.admin;
      reply.clearCookie(env.ADMIN_SESSION_COOKIE_NAME, { path: '/' });
      if (admin) {
        void services.audit.record({
          eventType: 'Admin Logout',
          actorType: 'Admin',
          actorId: admin.username,
          trainingYear: env.TRAINING_YEAR,
          details: {},
        });
      }
      return { ok: true };
    });

    app.get('/admin/auth/me', async (request) => ({ admin: currentAdmin(request) }));

    app.get('/admin/site', async () => {
      const site = await services.site.getSite();
      return { site };
    });

    app.get('/admin/lists', async () => {
      const lists = await services.site.getLists();
      return { lists };
    });

    app.get('/admin/dashboard', async () => {
      const questions = listQuizQuestions();
      const [employees, folders, tracker, videos, formLists] = await Promise.all([
        services.roster.listEmployeesWithFolders(),
        services.roster.listEmployeeFolders(),
        services.tracker.listRecords(),
        services.videos.listVideos(),
        Promise.all(FORM_DEFINITIONS.map((form) => services.site.findListByName(form.listName))),
      ]);

      const [codesResult, formsResult] = await Promise.allSettled([
        services.accessCodes.list(env.TRAINING_YEAR),
        services.forms.listAll(env.TRAINING_YEAR),
      ]);

      const activeEmployees = employees.filter((employee) => employee.status.toLowerCase() === 'active');
      const employeeIds = new Set(employees.map((employee) => employee.employeeId));
      const now = Date.now();
      const complete = tracker.filter((record) => record.trainingStatus.toLowerCase() === 'complete').length;
      const overdue = tracker.filter(
        (record) =>
          record.dueDate !== null &&
          new Date(record.dueDate).getTime() < now &&
          record.trainingStatus.toLowerCase() !== 'complete',
      ).length;
      const codes = codesResult.status === 'fulfilled' ? codesResult.value : [];
      const formRecords = formsResult.status === 'fulfilled' ? formsResult.value : [];
      const activeCodes = codes.filter((code) => code.status !== 'Revoked' && code.code);

      return {
        year: env.TRAINING_YEAR,
        rosterCount: employees.length,
        activeCount: activeEmployees.length,
        folderCount: folders.length,
        matchedFolderCount: employees.filter((employee) => employee.folderId).length,
        unmatchedFolderCount: folders.filter(
          (folder) => !folder.employeeId || !employeeIds.has(folder.employeeId),
        ).length,
        missingEmailCount: employees.filter((employee) => !employee.email).length,
        missingRosterCodeCount: employees.filter((employee) => !employee.accessCode).length,
        accessCodeCount: activeCodes.length,
        missingAccessCodeCount: activeEmployees.filter(
          (employee) => !activeCodes.some((code) => code.employeeId === employee.employeeId),
        ).length,
        formResponseCount: formRecords.length,
        pendingFormReviewCount: formRecords.filter((record) => record.status === 'Submitted').length,
        accessCodesProvisioned: codesResult.status === 'fulfilled',
        formsProvisioned: formLists.every(Boolean),
        emailConfigured: services.email.configured,
        trackerCount: tracker.length,
        completeCount: complete,
        overdueCount: overdue,
        videoCount: videos.length,
        quizQuestionCount: questions.length,
        writesPerformed: false,
      };
    });

    app.get('/admin/employees', async () => {
      const employees = await services.roster.listEmployeesWithFolders();
      const codes = await services.accessCodes.list(env.TRAINING_YEAR).catch((error: unknown) => {
        if (error instanceof NotProvisionedError) return [];
        throw error;
      });
      const codeMap = new Map(codes.map((code) => [code.employeeId, code]));

      return {
        employees: employees.map((employee) => {
          const code = codeMap.get(employee.employeeId);
          return {
            ...toPublicEmployee(employee),
            folderMatched: Boolean(employee.folderId),
            codeSource: code ? 'access-codes' : employee.accessCode ? 'roster' : null,
            accessCodeStatus: code?.status ?? null,
            accessCodeIssuedAt: code?.issuedAt ?? null,
            accessCodeEmailSentAt: code?.emailSentAt ?? null,
          };
        }),
      };
    });

    app.get('/admin/employees/readiness', async () => {
      const [employees, folders] = await Promise.all([
        services.roster.listEmployeesWithFolders(),
        services.roster.listEmployeeFolders(),
      ]);
      const employeeIds = new Set(employees.map((employee) => employee.employeeId));
      const codes = await services.accessCodes.list(env.TRAINING_YEAR).catch((error: unknown) => {
        if (error instanceof NotProvisionedError) return [];
        throw error;
      });
      const codeIds = new Set(codes.filter((code) => code.code).map((code) => code.employeeId));

      return {
        rosterCount: employees.length,
        folderCount: folders.length,
        missingEmail: employees.filter((employee) => !employee.email).map((employee) => employee.employeeId),
        missingFolder: employees
          .filter((employee) => !employee.folderId)
          .map((employee) => employee.employeeId),
        missingRosterCode: employees
          .filter((employee) => !employee.accessCode)
          .map((employee) => employee.employeeId),
        missingAccessCode: employees
          .filter((employee) => !codeIds.has(employee.employeeId))
          .map((employee) => employee.employeeId),
        unmatchedFolders: folders
          .filter((folder) => !folder.employeeId || !employeeIds.has(folder.employeeId))
          .map((folder) => folder.name),
      };
    });

    app.get('/admin/tracker', async () => {
      const records = await services.tracker.listRecords();
      return { records };
    });

    app.get('/admin/videos', async () => {
      const videos = await services.videos.listVideos();
      return { videos };
    });

    app.get('/admin/quiz/questions', async () => {
      const questions = listQuizQuestions().map((question) => ({
        id: question.id,
        sequence: question.sequence,
        text: question.text,
        type: question.scored ? 'single choice' : 'acknowledgment',
        choices: question.choices,
        active: true,
        version: QUIZ_SETTINGS.version,
      }));
      return {
        questions,
        note: 'The annual question bank lives in server code. Correct answers and explanations are never included.',
        version: QUIZ_SETTINGS.version,
      };
    });

    app.get('/admin/forms', async () => {
      const records = await services.forms.listAll(env.TRAINING_YEAR);
      return {
        records,
        year: env.TRAINING_YEAR,
        note: 'Only submitted, validated, rejected, and draft rows are returned. Health answers are not included.',
      };
    });

    app.post('/admin/forms/:employeeId/:formKey/review', async (request) => {
      const admin = currentAdmin(request);
      assertRole(admin.role, ['Training Admin', 'Supervisor', 'IT Admin']);
      const { employeeId, formKey } = request.params as { employeeId: string; formKey: string };
      const body = reviewSchema.parse(request.body ?? {});
      const record = await services.forms.review(
        formKey,
        employeeId,
        env.TRAINING_YEAR,
        body.action,
        admin.username,
        body.notes ?? null,
      );

      let emailSent = false;
      if (body.action === 'reject') {
        const employee = await services.roster.findById(employeeId);
        if (employee?.email && services.email.configured) {
          try {
            const message = services.email.rejection({
              name: employee.fullName,
              formName: record.formKey,
              reason: body.notes ?? 'Please correct this form and submit it again.',
            });
            message.to = [{ email: employee.email, name: employee.fullName }];
            await services.email.send(message);
            emailSent = true;
            void services.audit.record({
              eventType: 'Email Sent',
              actorType: 'Admin',
              actorId: admin.username,
              targetEmployeeId: employee.employeeId,
              trainingYear: env.TRAINING_YEAR,
              details: { kind: 'form-rejection', formKey },
            });
          } catch {
            emailSent = false;
          }
        }
      }

      return { record, emailSent };
    });

    app.get('/admin/access-codes', async () => {
      const codes = await services.accessCodes.list(env.TRAINING_YEAR);
      return { codes, year: env.TRAINING_YEAR };
    });

    app.post('/admin/access-codes/generate', async (request) => {
      const admin = currentAdmin(request);
      assertRole(admin.role, ['Training Admin', 'IT Admin']);
      const body = employeeIdsSchema.parse(request.body ?? {});
      const filter = uniqueIds(body.employeeIds);
      const employees = (await activeEmployees(services)).filter(
        (employee) => !filter || filter.has(employee.employeeId),
      );

      const result = await services.accessCodes.ensureForEmployees(
        employees,
        env.TRAINING_YEAR,
        admin.username,
        { regenerate: body.regenerate },
      );
      return {
        created: result.created,
        updated: result.updated,
        skipped: result.skipped,
        codes: result.codes,
      };
    });

    app.post('/admin/access-codes/revoke', async (request) => {
      const admin = currentAdmin(request);
      assertRole(admin.role, ['Training Admin', 'IT Admin']);
      const body = z.object({ employeeId: z.string().trim().min(1).max(32) }).parse(request.body ?? {});
      const revoked = await services.accessCodes.revoke(body.employeeId, env.TRAINING_YEAR, admin.username);
      return { revoked };
    });

    app.post('/admin/access-codes/email', async (request) => {
      const admin = currentAdmin(request);
      assertRole(admin.role, ['Training Admin', 'IT Admin']);
      const body = emailCodesSchema.parse(request.body ?? {});
      const filter = uniqueIds(body.employeeIds);
      const codes = (await services.accessCodes.list(env.TRAINING_YEAR)).filter(
        (code) => code.code && (!filter || filter.has(code.employeeId)),
      );

      let sent = 0;
      let skipped = 0;
      let failed = 0;
      for (const code of codes) {
        if (!code.email) {
          skipped += 1;
          continue;
        }
        try {
          const message = services.email.accessCode({
            name: code.employeeName,
            employeeId: code.employeeId,
            accessCode: code.code,
          });
          message.to = [{ email: code.email, name: code.employeeName }];
          await services.email.send(message);
          await services.accessCodes.markEmailSent(code);
          sent += 1;
          void services.audit.record({
            eventType: 'Email Sent',
            actorType: 'Admin',
            actorId: admin.username,
            targetEmployeeId: code.employeeId,
            trainingYear: env.TRAINING_YEAR,
            details: { kind: 'access-code' },
          });
        } catch {
          failed += 1;
        }
      }

      return { sent, skipped, failed, total: codes.length };
    });

    app.post('/admin/email/test', async (request) => {
      const admin = currentAdmin(request);
      assertRole(admin.role, ['Training Admin', 'IT Admin']);
      const body = testEmailSchema.parse(request.body ?? {});
      const message = services.email.test();
      message.to = [{ email: body.to, name: admin.displayName }];
      const result = await services.email.send(message);
      return { ...result, to: body.to };
    });

    app.post('/admin/email/assignments', async (request) => {
      const admin = currentAdmin(request);
      assertRole(admin.role, ['Training Admin', 'IT Admin']);
      const body = employeeIdsSchema.parse(request.body ?? {});
      const filter = uniqueIds(body.employeeIds);
      const employees = (await activeEmployees(services)).filter(
        (employee) => !filter || filter.has(employee.employeeId),
      );
      const codes = await services.accessCodes.list(env.TRAINING_YEAR).catch(() => []);
      const codeMap = new Map(codes.map((code) => [code.employeeId, code]));
      const tracker = await services.tracker.listRecords();
      const trackerMap = new Map(tracker.map((record) => [record.employeeId, record]));

      let sent = 0;
      let skipped = 0;
      let failed = 0;
      for (const employee of employees) {
        if (!employee.email) {
          skipped += 1;
          continue;
        }
        try {
          const message = services.email.assignment({
            name: employee.fullName,
            employeeId: employee.employeeId,
            accessCode: codeMap.get(employee.employeeId)?.code ?? null,
            dueDate: trackerMap.get(employee.employeeId)?.dueDate ?? null,
          });
          message.to = [{ email: employee.email, name: employee.fullName }];
          await services.email.send(message);
          sent += 1;
        } catch {
          failed += 1;
        }
      }
      return { sent, skipped, failed, total: employees.length };
    });

    app.post('/admin/email/reminders', async (request) => {
      const admin = currentAdmin(request);
      assertRole(admin.role, ['Training Admin', 'IT Admin']);
      const body = employeeIdsSchema.parse(request.body ?? {});
      const filter = uniqueIds(body.employeeIds);
      const employees = (await activeEmployees(services)).filter(
        (employee) => !filter || filter.has(employee.employeeId),
      );
      const tracker = await services.tracker.listRecords();
      const trackerMap = new Map(tracker.map((record) => [record.employeeId, record]));

      let sent = 0;
      let skipped = 0;
      let failed = 0;
      for (const employee of employees) {
        const record = trackerMap.get(employee.employeeId);
        if (record?.trainingStatus.toLowerCase() === 'complete') {
          skipped += 1;
          continue;
        }
        if (!employee.email) {
          skipped += 1;
          continue;
        }
        try {
          const message = services.email.reminder({
            name: employee.fullName,
            dueDate: record?.dueDate ?? null,
            nextStep: 'Sign in to see your next step',
          });
          message.to = [{ email: employee.email, name: employee.fullName }];
          await services.email.send(message);
          sent += 1;
          void services.audit.record({
            eventType: 'Reminder Sent',
            actorType: 'Admin',
            actorId: admin.username,
            targetEmployeeId: employee.employeeId,
            trainingYear: env.TRAINING_YEAR,
            details: {},
          });
        } catch {
          failed += 1;
        }
      }
      return { sent, skipped, failed, total: employees.length };
    });

    app.get('/admin/certificates/:employeeId/pdf', async (request, reply) => {
      const admin = currentAdmin(request);
      assertRole(admin.role, ['Training Admin', 'Supervisor', 'IT Admin']);
      const { employeeId } = request.params as { employeeId: string };
      const evaluation = await evaluateCertificate(services, employeeId, env.TRAINING_YEAR);
      if (!evaluation.employee) throw new NotFoundError('Employee not found.');
      if (!evaluation.eligible) {
        throw new AppError(
          409,
          'CERTIFICATE_NOT_ELIGIBLE',
          'This employee has not completed every certificate gate.',
          { gates: evaluation.gates },
        );
      }

      const { bytes, details } = await buildCertificatePdf({
        employeeName: evaluation.employee.fullName,
        employeeId: evaluation.employee.employeeId,
        trainingYear: env.TRAINING_YEAR,
        score: evaluation.score,
        completedAt: new Date().toISOString(),
      });
      void services.audit.record({
        eventType: 'Certificate Downloaded',
        actorType: 'Admin',
        actorId: admin.username,
        targetEmployeeId: evaluation.employee.employeeId,
        trainingYear: env.TRAINING_YEAR,
        details: { certificateId: details.certificateId, templateVersion: details.templateVersion },
      });
      return sendPdf(reply, bytes, `${details.certificateId}.pdf`);
    });

    app.get('/admin/admins', async (request) => {
      const admin = currentAdmin(request);
      assertRole(admin.role, ['IT Admin']);
      try {
        const accounts = await services.admins.list();
        return { admins: accounts.map(toPublicAdmin), provisioned: true };
      } catch (error) {
        if (error instanceof NotProvisionedError) {
          return { admins: [], provisioned: false, note: error.message };
        }
        throw error;
      }
    });

    app.post('/admin/admins', async (request) => {
      const admin = currentAdmin(request);
      assertRole(admin.role, ['IT Admin']);
      const body = createAdminSchema.parse(request.body ?? {});
      const account = await services.admins.create({
        username: body.username,
        password: body.password,
        displayName: body.displayName,
        email: body.email ?? null,
        role: body.role,
        notes: body.notes ?? null,
      });
      return { admin: toPublicAdmin(account) };
    });

    app.patch('/admin/admins/:username', async (request) => {
      const admin = currentAdmin(request);
      assertRole(admin.role, ['IT Admin']);
      const { username } = request.params as { username: string };
      const body = updateAdminSchema.parse(request.body ?? {});
      const account = await services.admins.update(username, body);
      return { admin: toPublicAdmin(account) };
    });

    app.get('/admin/schema', async () => {
      const lists = await services.site.getLists();
      const wanted = [
        env.TRACKER_LIST_NAME,
        HISTORY_LIST_NAME,
        env.ROSTER_LIST_NAME,
        env.QUIZ_LIST_NAME,
        'Keystone DCW Policy Master',
        'Keystone DCW Policy Acknowledgements',
      ];

      const output: Array<{ name: string; id: string; template: string | undefined; columns: unknown[] }> = [];

      for (const name of wanted) {
        const list = lists.find((candidate) => candidate.name === name);
        if (!list) continue;
        const columns = await services.site.getListColumns(list.id);
        output.push({
          name: list.name,
          id: list.id,
          template: list.list?.template,
          columns: columns.filter((column) => !column.hidden).map(serializeColumn),
        });
      }

      return { lists: output };
    });

    app.get('/admin/employees/:employeeId', async (request) => {
      const { employeeId } = request.params as { employeeId: string };
      const employee = await services.roster.findById(employeeId);
      if (!employee) throw new NotFoundError('Employee not found.');
      const tracker = await services.tracker.find(employee.employeeId, env.TRAINING_YEAR);
      const code = await services.accessCodes.find(employee.employeeId, env.TRAINING_YEAR);
      return {
        employee: toPublicEmployee(employee),
        tracker,
        folderMatched: Boolean(employee.folderId),
        codeSource: code ? 'access-codes' : employee.accessCode ? 'roster' : null,
        accessCode: code,
      };
    });

    // Kept for parity with the plan's admin health page.
    app.get('/admin/health', async () => {
      const diagnostics = await services.graph.getTokenDiagnostics();
      const site = await services.site.getSite();
      return {
        graph: {
          ok: Boolean(diagnostics.roles?.includes('Sites.Selected')),
          roles: diagnostics.roles ?? [],
          expiresAt: diagnostics.expiresAt ?? null,
        },
        site: { id: site.id, name: site.displayName },
        year: env.TRAINING_YEAR,
        emailConfigured: services.email.configured,
        note: 'Administrator session is required. Writes are limited to the training-project lists.',
      };
    });

    // Small helper endpoint used by the discovery script/UI.
    app.get('/admin/counts', async () => {
      const lists = await services.site.getLists();
      const counts: Record<string, number | string> = {};
      for (const list of lists.filter((candidate) => candidate.list?.template === 'genericList')) {
        let count = 0;
        try {
          for await (const _item of services.graph.paginate<{ id: string }>(
            `/sites/${env.SITE_ID}/lists/${list.id}/items`,
            { $select: 'id', $top: 999 },
          )) {
            count += 1;
            if (count > 10_000) break;
          }
          counts[list.name] = count;
        } catch (error) {
          counts[list.name] = error instanceof Error ? `error: ${error.message}` : 'error';
        }
      }
      return { counts, note: 'Item counts are read by paging; $count is unsupported in this tenant.' };
    });
  };
}
