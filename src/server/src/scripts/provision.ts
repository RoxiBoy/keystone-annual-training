import { env } from '../config/env.js';
import { TRAINING_LIST_DEFINITIONS, type TrainingListDefinition } from '../config/provisioning.js';
import { createServices, type Services } from '../services.js';

const apply = process.argv.includes('--apply');

interface ListResult {
  name: string;
  action: string;
  columns: string[];
}

async function ensureList(services: Services, definition: TrainingListDefinition): Promise<ListResult> {
  const existing = await services.site.findListByName(definition.name);

  if (!existing) {
    console.log(`[missing] ${definition.name}`);
    if (!apply) {
      return {
        name: definition.name,
        action: 'would create',
        columns: definition.columns.map((column) => column.name),
      };
    }

    const created = await services.site.createList({
      displayName: definition.name,
      description: definition.description,
      template: definition.template,
    });
    console.log(`[created] ${definition.name} (${created.id})`);

    const added: string[] = [];
    for (const column of definition.columns) {
      await services.site.addListColumn(created.id, column);
      added.push(column.name);
    }
    console.log(`[columns] added ${added.length} to ${definition.name}`);
    return { name: definition.name, action: 'created', columns: added };
  }

  const columns = await services.site.getListColumns(existing.id);
  const existingNames = new Set(columns.map((column) => column.name));
  const missing = definition.columns.filter((column) => !existingNames.has(column.name));

  if (missing.length === 0) {
    console.log(`[ok] ${definition.name} already has every expected column`);
    return { name: definition.name, action: 'unchanged', columns: [] };
  }

  console.log(`[columns] ${definition.name} is missing: ${missing.map((column) => column.name).join(', ')}`);
  if (!apply) {
    return {
      name: definition.name,
      action: 'would add columns',
      columns: missing.map((column) => column.name),
    };
  }

  for (const column of missing) {
    await services.site.addListColumn(existing.id, column);
  }
  console.log(`[columns] added ${missing.length} to ${definition.name}`);
  return {
    name: definition.name,
    action: 'added columns',
    columns: missing.map((column) => column.name),
  };
}

async function main(): Promise<void> {
  console.log(`Keystone training list provisioning — ${apply ? 'APPLY' : 'DRY RUN'}`);
  console.log(`Site: ${env.SITE_URL}`);
  console.log(
    'Only the training-app lists below are touched. Existing lists, columns, and rows are never modified.',
  );
  console.log('');

  const services = createServices();
  const results: ListResult[] = [];

  for (const definition of TRAINING_LIST_DEFINITIONS) {
    results.push(await ensureList(services, definition));
  }

  if (apply) {
    // Refresh the cached list collection so the audit write sees the new list.
    await services.site.getLists(true);
    const audited = await services.audit.record({
      eventType: 'Job Run',
      actorType: 'System',
      actorId: 'provision-script',
      details: {
        action: 'provision-training-lists',
        lists: results.map((result) => result.name),
      },
    });
    console.log('');
    console.log(`[audit] ${audited ? 'Job Run event written to AT Audit' : 'AT Audit was unavailable; no audit event written'}`);
  }

  console.log('');
  console.log('Summary');
  for (const result of results) {
    const columns = result.columns.length ? ` — ${result.columns.join(', ')}` : '';
    console.log(`- ${result.name}: ${result.action}${columns}`);
  }

  if (!apply) {
    console.log('');
    console.log('No changes were made. Re-run with --apply to create the lists and columns.');
  }
}

main().catch((error) => {
  console.error('');
  console.error('Provisioning failed.');
  if (error instanceof Error) {
    console.error(`${error.name}: ${error.message}`);
    const maybeGraph = error as { status?: number; code?: string; requestId?: string; body?: unknown };
    if (maybeGraph.status) console.error(`Graph status: ${maybeGraph.status}`);
    if (maybeGraph.code) console.error(`Graph code: ${maybeGraph.code}`);
    if (maybeGraph.requestId) console.error(`Graph request id: ${maybeGraph.requestId}`);
    if (maybeGraph.body) console.error(`Graph body: ${JSON.stringify(maybeGraph.body)}`);
    if (maybeGraph.status === 403) {
      console.error('');
      console.error('The app can read and write existing list items, but its Sites.Selected grant');
      console.error('cannot create lists. Ask IT to change the per-site grant role from "write" to');
      console.error('"manage" (least privilege for list creation), then re-run:');
      console.error('  npm --workspace @keystone/server run provision -- --apply');
      console.error('No existing list, column, or row was modified.');
    }
  } else {
    console.error(error);
  }
  process.exit(1);
});
