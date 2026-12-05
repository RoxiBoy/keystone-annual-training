import { createServices, type Services } from '../services.js';
import { env } from '../config/env.js';
import { FORM_DEFINITIONS } from '../config/forms.js';

function line(label: string, value: unknown): void {
  console.log(`${label.padEnd(28)} ${String(value)}`);
}

/** Counts list items by paging client-side; `$count` is not supported on this site. */
async function countListItems(services: Services, listId: string): Promise<number> {
  let count = 0;
  for await (const _item of services.graph.paginate(
    `/sites/${env.SITE_ID}/lists/${listId}/items`,
    { $top: 999 },
  )) {
    count += 1;
  }
  return count;
}

async function main(): Promise<void> {
  console.log('Keystone training — read-only smoke test');
  console.log(`Site: ${env.SITE_URL}`);
  console.log(`Year: ${env.TRAINING_YEAR}`);
  console.log('');

  const services = createServices();

  const diagnostics = await services.graph.getTokenDiagnostics();
  line('Token audience', diagnostics.aud ?? '<missing>');
  line('Token tenant', diagnostics.tid ?? '<missing>');
  line('Token app id', diagnostics.appid ?? '<missing>');
  line('Token roles', (diagnostics.roles ?? []).join(', ') || '<none>');
  line('Token expires', diagnostics.expiresAt ?? '<unknown>');

  if (!diagnostics.roles?.includes('Sites.Selected')) {
    throw new Error('The access token does not contain the Sites.Selected role. Check Graph admin consent.');
  }

  const site = await services.site.getSite();
  line('Site', `${site.displayName} (${site.id})`);

  const lists = await services.site.getLists();
  line('Lists and libraries', lists.length);

  const employees = await services.roster.listEmployeesWithFolders();
  line('Roster employees', employees.length);

  const folders = await services.roster.listEmployeeFolders();
  line('Active employee folders', folders.length);

  const tracker = await services.tracker.listRecords();
  line('Tracker records', tracker.length);

  const videos = await services.videos.listVideos();
  line('Training videos', videos.length);

  const questions = await services.quiz.listQuestions();
  line('Quiz questions (no key)', questions.length);

  const progressList = await services.site.findListByName(env.VIDEO_PROGRESS_LIST_NAME);
  line(
    'Video progress list',
    progressList ? `${progressList.name} (${progressList.id})` : 'not provisioned',
  );
  if (progressList) {
    line('Video progress rows', await countListItems(services, progressList.id));
  }

  const auditList = await services.site.findListByName(env.AUDIT_LIST_NAME);
  line('Audit list', auditList ? `${auditList.name} (${auditList.id})` : 'not provisioned');
  if (auditList) {
    line('Audit rows', await countListItems(services, auditList.id));
  }

  const quizAttemptsList = await services.site.findListByName(env.QUIZ_ATTEMPTS_LIST_NAME);
  line(
    'Quiz attempts list',
    quizAttemptsList ? `${quizAttemptsList.name} (${quizAttemptsList.id})` : 'not provisioned',
  );
  if (quizAttemptsList) {
    line('Quiz attempt rows', await countListItems(services, quizAttemptsList.id));
  }

  const quizAnswersList = await services.site.findListByName(env.QUIZ_ANSWERS_LIST_NAME);
  line(
    'Quiz answers list',
    quizAnswersList ? `${quizAnswersList.name} (${quizAnswersList.id})` : 'not provisioned',
  );
  if (quizAnswersList) {
    line('Quiz answer rows', await countListItems(services, quizAnswersList.id));
  }

  for (const form of FORM_DEFINITIONS) {
    const list = await services.site.findListByName(form.listName);
    line(
      `Form: ${form.shortName}`,
      list ? `${list.name} (${list.id})` : 'not provisioned',
    );
    if (list) {
      line('  response rows', await countListItems(services, list.id));
    }
  }

  const accessCodesList = await services.site.findListByName(env.ACCESS_CODES_LIST_NAME);
  line(
    'Access codes list',
    accessCodesList ? `${accessCodesList.name} (${accessCodesList.id})` : 'not provisioned',
  );
  if (accessCodesList) {
    line('Access code rows', await countListItems(services, accessCodesList.id));
  }

  const adminsList = await services.site.findListByName(env.ADMINS_LIST_NAME);
  line('Admins list', adminsList ? `${adminsList.name} (${adminsList.id})` : 'not provisioned');
  if (adminsList) {
    line('Admin rows', await countListItems(services, adminsList.id));
  }

  line(
    'Email (Brevo)',
    services.email.configured ? 'configured' : 'not configured',
  );

  const sample = employees.find((employee) => employee.folderId);
  if (!sample) throw new Error('No roster employee matched an employee folder.');

  line('Sample employee', sample.employeeId);
  line('Sample folder', sample.folderName ?? '<none>');
  line('Sample code source', sample.accessCode ? 'roster' : 'none (expected)');

  const children = await services.site.getChildrenByItemId(sample.folderId!);
  line('Sample folder children', children.map((child) => child.name).join(', ') || '<empty>');

  const playback = videos[0] ? await services.videos.getPlaybackGrant(videos[0].key) : null;
  line('Playback grant', playback ? `issued for ${playback.fileName}` : '<no video>');

  console.log('');
  console.log('Smoke test passed. No writes were performed.');
}

main().catch((error) => {
  console.error('');
  console.error('Smoke test failed.');
  if (error instanceof Error) {
    console.error(`${error.name}: ${error.message}`);
    const maybeGraph = error as { status?: number; code?: string; requestId?: string; body?: unknown };
    if (maybeGraph.status) console.error(`Graph status: ${maybeGraph.status}`);
    if (maybeGraph.code) console.error(`Graph code: ${maybeGraph.code}`);
    if (maybeGraph.requestId) console.error(`Graph request id: ${maybeGraph.requestId}`);
    if (maybeGraph.body) console.error(`Graph body: ${JSON.stringify(maybeGraph.body)}`);
  } else {
    console.error(error);
  }
  process.exit(1);
});
