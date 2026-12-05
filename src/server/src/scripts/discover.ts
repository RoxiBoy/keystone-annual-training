import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServices } from '../services.js';
import { env } from '../config/env.js';
import type { ColumnDefinition } from '../graph/site.js';

const here = dirname(fileURLToPath(import.meta.url));

function findProjectRoot(): string {
  const candidates = [
    process.cwd(),
    resolve(process.cwd(), '../..'),
    resolve(here, '../../../..'),
  ];
  return candidates.find((candidate) => existsSync(resolve(candidate, 'notes'))) ?? process.cwd();
}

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

async function main(): Promise<void> {
  const services = createServices();
  const site = await services.site.getSite();
  const lists = await services.site.getLists();
  const drive = await services.site.getDrive();

  const wantedLists = [
    env.TRACKER_LIST_NAME,
    '2026 Quiz Attempt History',
    env.ROSTER_LIST_NAME,
    env.QUIZ_LIST_NAME,
    env.VIDEO_PROGRESS_LIST_NAME,
    env.AUDIT_LIST_NAME,
    env.QUIZ_ATTEMPTS_LIST_NAME,
    env.QUIZ_ANSWERS_LIST_NAME,
    'Keystone DCW Policy Master',
    'Keystone DCW Policy Acknowledgements',
  ];

  const listSchemas = [];
  for (const name of wantedLists) {
    const list = lists.find((candidate) => candidate.name === name);
    if (!list) {
      listSchemas.push({ name, found: false });
      continue;
    }
    const columns = await services.site.getListColumns(list.id);
    listSchemas.push({
      name: list.name,
      found: true,
      id: list.id,
      template: list.list?.template ?? null,
      webUrl: list.webUrl ?? null,
      columns: columns.map((column) => ({
        name: column.name,
        displayName: column.displayName,
        type: columnType(column),
        required: Boolean(column.required),
        hidden: Boolean(column.hidden),
        readOnly: Boolean(column.readOnly),
        choices: column.choice?.choices ?? null,
      })),
    });
  }

  const [employees, folders, tracker, videos, questions] = await Promise.all([
    services.roster.listEmployeesWithFolders(),
    services.roster.listEmployeeFolders(),
    services.tracker.listRecords(),
    services.videos.listVideos(),
    services.quiz.listQuestions(),
  ]);

  const snapshot = {
    capturedAt: new Date().toISOString(),
    readOnly: true,
    site: {
      id: site.id,
      displayName: site.displayName,
      webUrl: site.webUrl,
    },
    drive: {
      id: drive.id,
      name: drive.name,
      driveType: drive.driveType,
    },
    // Keep the saved report limited to annual-training resources; the site also
    // contains unrelated payroll, billing, and hiring data.
    lists: lists.filter((list) => wantedLists.includes(list.name)).map((list) => ({
      id: list.id,
      name: list.name,
      displayName: list.displayName ?? null,
      template: list.list?.template ?? null,
      webUrl: list.webUrl ?? null,
    })),
    listSchemas,
    counts: {
      lists: lists.length,
      roster: employees.length,
      employeeFolders: folders.length,
      tracker: tracker.length,
      videos: videos.length,
      quizQuestions: questions.length,
    },
    roster: {
      // Deliberately no names, emails, phone numbers, or codes.
      employeesWithFolder: employees.filter((employee) => employee.folderId).length,
      employeesWithoutFolder: employees.filter((employee) => !employee.folderId).length,
      employeesWithEmail: employees.filter((employee) => Boolean(employee.email)).length,
      employeesWithRosterCode: employees.filter((employee) => Boolean(employee.accessCode)).length,
    },
    employeeFolders: {
      count: folders.length,
      matchedToRoster: folders.filter((folder) => folder.employeeId).length,
      note: 'Folder names and employee identifiers are omitted from this report.',
    },
    trackerStatusCounts: Object.fromEntries(
      [...new Set(tracker.map((record) => record.trainingStatus))].map((status) => [
        status,
        tracker.filter((record) => record.trainingStatus === status).length,
      ]),
    ),
    videos,
    quiz: {
      version: questions[0]?.version ?? null,
      questionCount: questions.length,
      // No correct answers are included.
      questions: questions.map((question) => ({
        id: question.id,
        sequence: question.sequence,
        text: question.text,
        choices: question.choices,
        active: question.active,
      })),
    },
  };

  const projectRoot = findProjectRoot();
  const notesDir = resolve(projectRoot, 'notes');
  await mkdir(notesDir, { recursive: true });
  const outputPath = resolve(notesDir, 'sharepoint-discovery.json');
  await writeFile(outputPath, `${JSON.stringify(snapshot, null, 2)}\n`, 'utf8');

  console.log(`Discovery written to ${outputPath}`);
  console.log(`Lists: ${lists.length}`);
  console.log(`Roster: ${employees.length} employees, ${folders.length} folders`);
  console.log(`Tracker: ${tracker.length} records`);
  console.log(`Videos: ${videos.length}`);
  console.log(`Quiz: ${questions.length} questions (answers excluded)`);
}

main().catch((error) => {
  console.error('Discovery failed.');
  console.error(error);
  process.exit(1);
});
