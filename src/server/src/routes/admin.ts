import type { FastifyInstance } from 'fastify';
import { env } from '../config/env.js';
import { NotFoundError } from '../lib/errors.js';
import { toPublicEmployee } from '../repositories/roster.js';
import type { ColumnDefinition } from '../graph/site.js';
import type { Services } from '../services.js';

const HISTORY_LIST_NAME = '2026 Quiz Attempt History';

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

export function adminRoutes(services: Services) {
  return async function registerAdminRoutes(app: FastifyInstance): Promise<void> {
    app.addHook('preHandler', async () => {
      // Admin OIDC is not wired yet. These endpoints are read-only and are
      // disabled in production unless explicitly allowed.
      if (env.IS_PRODUCTION && !env.ALLOW_INSECURE_ADMIN) {
        throw new NotFoundError();
      }
    });

    app.get('/admin/site', async () => {
      const site = await services.site.getSite();
      return { site };
    });

    app.get('/admin/lists', async () => {
      const lists = await services.site.getLists();
      return { lists };
    });

    app.get('/admin/dashboard', async () => {
      const [employees, folders, tracker, videos, questions] = await Promise.all([
        services.roster.listEmployeesWithFolders(),
        services.roster.listEmployeeFolders(),
        services.tracker.listRecords(),
        services.videos.listVideos(),
        services.quiz.listQuestions(),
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
      return {
        employees: employees.map((employee) => ({
          ...toPublicEmployee(employee),
          folderMatched: Boolean(employee.folderId),
          codeSource: employee.accessCode ? 'roster' : null,
        })),
      };
    });

    app.get('/admin/employees/readiness', async () => {
      const [employees, folders] = await Promise.all([
        services.roster.listEmployeesWithFolders(),
        services.roster.listEmployeeFolders(),
      ]);
      const employeeIds = new Set(employees.map((employee) => employee.employeeId));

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
      const questions = await services.quiz.listQuestions();
      return {
        questions,
        note: 'CorrectAnswer is never included in this response.',
        version: questions[0]?.version ?? null,
      };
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
      return {
        employee: toPublicEmployee(employee),
        tracker,
        folderMatched: Boolean(employee.folderId),
        codeSource: employee.accessCode ? 'roster' : null,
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
        note: 'Read-only health view. Jobs and email are not implemented yet.',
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
