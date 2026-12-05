import assert from 'node:assert/strict';
import { env } from '../config/env.js';
import type { GraphClient } from '../graph/client.js';
import type { SiteService } from '../graph/site.js';
import type { AuditRecordInput, AuditService } from '../repositories/audit.js';
import { VideoProgressService } from '../repositories/video-progress.js';
import { createServices } from '../services.js';

const live = process.argv.includes('--live');

interface FakeItem {
  id: string;
  fields: Record<string, unknown>;
}

class FakeGraph {
  readonly items: FakeItem[] = [];
  private nextId = 1;

  async *paginate<T>(): AsyncGenerator<T> {
    for (const item of this.items) yield item as T;
  }

  async post<T>(path: string, body: { fields?: Record<string, unknown> }): Promise<T> {
    if (!path.endsWith('/items')) throw new Error(`Unexpected POST ${path}`);
    const item: FakeItem = { id: `item-${this.nextId++}`, fields: { ...(body.fields ?? {}) } };
    this.items.push(item);
    return item as T;
  }

  async patch<T>(path: string, body: Record<string, unknown>): Promise<T> {
    const match = path.match(/\/items\/([^/]+)\/fields$/);
    const item = match ? this.items.find((candidate) => candidate.id === match[1]) : undefined;
    if (!item) throw new Error(`No item for ${path}`);
    Object.assign(item.fields, body);
    return undefined as T;
  }

  async request<T>(): Promise<T> {
    return undefined as T;
  }
}

class FakeSite {
  constructor(private readonly graph: FakeGraph) {}

  async getListByName(name: string) {
    return { id: 'progress-list', name };
  }

  async createListItem<T>(listId: string, fields: Record<string, unknown>): Promise<T> {
    return this.graph.post<T>(`/sites/test/lists/${listId}/items`, { fields });
  }

  async updateListItemFields(
    listId: string,
    itemId: string,
    fields: Record<string, unknown>,
  ): Promise<void> {
    await this.graph.patch(`/sites/test/lists/${listId}/items/${itemId}/fields`, fields);
  }
}

class FakeAudit {
  readonly events: AuditRecordInput[] = [];

  async record(input: AuditRecordInput): Promise<boolean> {
    this.events.push(input);
    return true;
  }
}

async function runInMemoryTests(): Promise<void> {
  const graph = new FakeGraph();
  const site = new FakeSite(graph);
  const audit = new FakeAudit();
  const service = new VideoProgressService(
    graph as unknown as GraphClient,
    site as unknown as SiteService,
    audit as unknown as AuditService,
  );

  const first = await service.upsert('E001', 2026, 'module-1', {
    positionSeconds: 10,
    durationSeconds: 100,
  });
  assert.equal(first.progress.progressPercent, 10, '10% should be stored');
  assert.equal(first.progress.completed, false, '10% is not complete');
  assert.equal(first.newlyCompleted, false);
  assert.equal(graph.items.length, 1, 'first save creates one row');

  const second = await service.upsert('E001', 2026, 'module-1', {
    positionSeconds: 50,
    durationSeconds: 100,
    playCount: 1,
  });
  assert.equal(second.progress.progressPercent, 50);
  assert.equal(second.progress.itemId, first.progress.itemId, 'second save reuses the row');
  assert.equal(graph.items.length, 1, 'upsert never duplicates');
  assert.equal(second.progress.playCount, 1);

  const third = await service.upsert('E001', 2026, 'module-1', {
    positionSeconds: 95,
    durationSeconds: 100,
  });
  assert.equal(third.progress.completed, true, '95% crosses the completion threshold');
  assert.equal(third.progress.progressPercent, 95);
  assert.equal(third.newlyCompleted, true);
  assert.equal(audit.events.length, 1, 'completion writes one audit event');
  assert.equal(audit.events[0]?.eventType, 'Video Completed');

  const completedAt = third.progress.completedAt;
  assert.ok(completedAt, 'completion timestamp is set');

  const fourth = await service.upsert('E001', 2026, 'module-1', {
    positionSeconds: 10,
    durationSeconds: 100,
  });
  assert.equal(fourth.progress.completed, true, 'completion is never downgraded');
  assert.equal(fourth.progress.progressPercent, 95, 'completed percentage never falls after a rewind');
  assert.equal(fourth.progress.completedAt, completedAt, 'completion time is stable');
  assert.equal(fourth.newlyCompleted, false);
  assert.equal(audit.events.length, 1, 're-watching does not duplicate the audit event');

  const map = await service.getMap('E001', 2026);
  assert.equal(map['module-1']?.completed, true, 'map is keyed by video key');

  const other = await service.upsert('E002', 2026, 'module-1', {
    positionSeconds: 100,
    durationSeconds: 100,
  });
  assert.equal(other.progress.completed, true);
  assert.equal(graph.items.length, 2, 'different employees get separate rows');

  console.log('PASS in-memory progress upsert, threshold, idempotency, and audit tests');
}

async function runLiveProbe(): Promise<void> {
  const services = createServices();
  const list = await services.site.findListByName(env.VIDEO_PROGRESS_LIST_NAME);
  if (!list) {
    throw new Error(
      `"${env.VIDEO_PROGRESS_LIST_NAME}" does not exist. Run "npm run provision -- --apply" first.`,
    );
  }

  const employeeId = 'TEST-PROBE';
  const year = 2099;

  try {
    const created = await services.videoProgress.upsert(
      employeeId,
      year,
      'module-1',
      { positionSeconds: 5, durationSeconds: 100 },
      { recordAudit: false, videoVersion: 'probe' },
    );
    assert.equal(created.progress.progressPercent, 5, 'live create stores 5%');

    const updated = await services.videoProgress.upsert(
      employeeId,
      year,
      'module-1',
      { positionSeconds: 95, durationSeconds: 100 },
      { recordAudit: false, videoVersion: 'probe' },
    );
    assert.equal(updated.progress.itemId, created.progress.itemId, 'live update reuses the row');
    assert.equal(updated.progress.completed, true, 'live update crosses the threshold');

    const map = await services.videoProgress.getMap(employeeId, year);
    assert.equal(map['module-1']?.completed, true, 'live read returns the completed row');

    console.log('PASS live probe create/update/read against AT Video Progress');
  } finally {
    const rows = await services.videoProgress.listForEmployee(employeeId, year);
    for (const row of rows) {
      await services.site.deleteListItem(list.id, row.itemId);
    }
    console.log(`Cleaned up ${rows.length} probe row(s); no employee data was touched.`);
  }
}

async function main(): Promise<void> {
  await runInMemoryTests();
  if (live) {
    await runLiveProbe();
  } else {
    console.log('Skipped the live probe. Re-run with --live to exercise the real AT Video Progress list.');
  }
}

main().catch((error) => {
  console.error('Progress verification failed.');
  console.error(error);
  process.exit(1);
});
