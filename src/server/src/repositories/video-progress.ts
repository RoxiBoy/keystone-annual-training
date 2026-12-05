import { env } from '../config/env.js';
import {
  VIDEO_COMPLETION_THRESHOLD_PERCENT,
  VIDEO_PROGRESS_VERSION,
} from '../config/constants.js';
import type { GraphClient } from '../graph/client.js';
import type { ListItem, SiteService } from '../graph/site.js';
import { asBoolean, asDateString, asNumber, asString } from './roster.js';
import type { AuditService } from './audit.js';

export interface VideoProgressRecord {
  itemId: string;
  employeeId: string;
  trainingYear: number;
  videoKey: string;
  videoVersion: string | null;
  positionSeconds: number;
  watchedSeconds: number;
  progressPercent: number;
  completed: boolean;
  completedAt: string | null;
  lastWatchedAt: string | null;
  playCount: number;
  deviceClass: string | null;
}

export interface VideoProgressUpdate {
  positionSeconds: number;
  durationSeconds?: number;
  watchedSeconds?: number;
  progressPercent?: number;
  completed?: boolean;
  playCount?: number;
  deviceClass?: 'mobile' | 'tablet' | 'desktop';
}

export interface VideoProgressUpsertOptions {
  /** Tests and probes can disable the audit row. Production calls leave this on. */
  recordAudit?: boolean;
  ip?: string;
  userAgent?: string;
  correlationId?: string;
  videoVersion?: string;
}

export interface VideoProgressUpsertResult {
  progress: VideoProgressRecord;
  newlyCompleted: boolean;
}

interface ProgressFields {
  Title?: unknown;
  EmployeeID?: unknown;
  TrainingYear?: unknown;
  VideoKey?: unknown;
  VideoVersion?: unknown;
  PositionSeconds?: unknown;
  WatchedSeconds?: unknown;
  ProgressPercent?: unknown;
  Completed?: unknown;
  CompletedAt?: unknown;
  LastWatchedAt?: unknown;
  PlayCount?: unknown;
  DeviceClass?: unknown;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function mapProgress(item: ListItem<ProgressFields>): VideoProgressRecord {
  const fields = item.fields ?? {};
  return {
    itemId: item.id,
    employeeId: asString(fields.EmployeeID).toUpperCase(),
    trainingYear: asNumber(fields.TrainingYear) ?? env.TRAINING_YEAR,
    videoKey: asString(fields.VideoKey),
    videoVersion: asString(fields.VideoVersion) || null,
    positionSeconds: asNumber(fields.PositionSeconds) ?? 0,
    watchedSeconds: asNumber(fields.WatchedSeconds) ?? 0,
    progressPercent: asNumber(fields.ProgressPercent) ?? 0,
    completed: asBoolean(fields.Completed),
    completedAt: asDateString(fields.CompletedAt),
    lastWatchedAt: asDateString(fields.LastWatchedAt),
    playCount: asNumber(fields.PlayCount) ?? 0,
    deviceClass: asString(fields.DeviceClass) || null,
  };
}

export class VideoProgressService {
  /** Serializes upserts per employee/video within this process to avoid duplicate rows. */
  private readonly locks = new Map<string, Promise<unknown>>();

  constructor(
    private readonly graph: GraphClient,
    private readonly site: SiteService,
    private readonly audit: AuditService,
  ) {}

  async listForEmployee(
    employeeId: string,
    year: number = env.TRAINING_YEAR,
  ): Promise<VideoProgressRecord[]> {
    const normalized = employeeId.trim().toUpperCase();
    const list = await this.site.getListByName(env.VIDEO_PROGRESS_LIST_NAME);
    const records: VideoProgressRecord[] = [];

    for await (const item of this.graph.paginate<ListItem<ProgressFields>>(
      `/sites/${env.SITE_ID}/lists/${list.id}/items`,
      { $expand: 'fields', $top: 999 },
    )) {
      const fields = item.fields ?? {};
      if (
        asString(fields.EmployeeID).toUpperCase() === normalized &&
        (asNumber(fields.TrainingYear) ?? env.TRAINING_YEAR) === year
      ) {
        records.push(mapProgress(item));
      }
    }

    return records;
  }

  async getMap(
    employeeId: string,
    year: number = env.TRAINING_YEAR,
  ): Promise<Record<string, VideoProgressRecord>> {
    const records = await this.listForEmployee(employeeId, year);
    return Object.fromEntries(records.map((record) => [record.videoKey, record]));
  }

  async upsert(
    employeeId: string,
    year: number,
    videoKey: string,
    update: VideoProgressUpdate,
    options: VideoProgressUpsertOptions = {},
  ): Promise<VideoProgressUpsertResult> {
    const normalized = employeeId.trim().toUpperCase();
    return this.withLock(`${normalized}:${year}:${videoKey}`, async () => {
      const list = await this.site.getListByName(env.VIDEO_PROGRESS_LIST_NAME);
      const existing = await this.findItem(list.id, normalized, year, videoKey);
      const previous = existing ? mapProgress(existing) : null;
      const now = new Date().toISOString();

      const computedPercent =
        update.durationSeconds && update.durationSeconds > 0
          ? (update.positionSeconds / update.durationSeconds) * 100
          : (update.progressPercent ?? previous?.progressPercent ?? 0);
      const rawPercent = clamp(Math.round(computedPercent), 0, 100);

      const completed =
        Boolean(previous?.completed) ||
        update.completed === true ||
        rawPercent >= VIDEO_COMPLETION_THRESHOLD_PERCENT;
      // A completed module keeps its highest observed percentage and never falls
      // below the completion threshold, even if the employee rewinds later.
      const progressPercent = completed
        ? Math.max(rawPercent, previous?.progressPercent ?? 0, VIDEO_COMPLETION_THRESHOLD_PERCENT)
        : rawPercent;
      const completedAt = completed ? (previous?.completedAt ?? now) : null;

      const watchedSeconds = Math.round(
        Math.max(
          previous?.watchedSeconds ?? 0,
          update.watchedSeconds ?? update.positionSeconds,
          0,
        ),
      );
      const playCount = Math.max(previous?.playCount ?? 0, update.playCount ?? 0);

      const fields: ProgressFields = {
        Title: `${normalized}-${year}-${videoKey}`,
        EmployeeID: normalized,
        TrainingYear: year,
        VideoKey: videoKey,
        VideoVersion: options.videoVersion ?? VIDEO_PROGRESS_VERSION,
        PositionSeconds: Math.round(Math.max(update.positionSeconds, 0)),
        WatchedSeconds: watchedSeconds,
        ProgressPercent: progressPercent,
        Completed: completed,
        CompletedAt: completedAt,
        LastWatchedAt: now,
        PlayCount: playCount,
        DeviceClass: update.deviceClass ?? previous?.deviceClass ?? '',
      };

      let itemId: string;
      if (existing) {
        await this.site.updateListItemFields(list.id, existing.id, fields as Record<string, unknown>);
        itemId = existing.id;
      } else {
        const created = await this.site.createListItem<ProgressFields>(list.id, fields);
        itemId = created.id;
      }

      const progress = mapProgress({ id: itemId, fields });
      const newlyCompleted = completed && !previous?.completed;

      if (newlyCompleted && options.recordAudit !== false) {
        await this.audit.record({
          eventType: 'Video Completed',
          actorType: 'Employee',
          actorId: normalized,
          targetEmployeeId: normalized,
          trainingYear: year,
          ip: options.ip,
          userAgent: options.userAgent,
          correlationId: options.correlationId,
          details: { videoKey, progressPercent },
        });
      }

      return { progress, newlyCompleted };
    });
  }

  private async findItem(
    listId: string,
    employeeId: string,
    year: number,
    videoKey: string,
  ): Promise<ListItem<ProgressFields> | null> {
    for await (const item of this.graph.paginate<ListItem<ProgressFields>>(
      `/sites/${env.SITE_ID}/lists/${listId}/items`,
      { $expand: 'fields', $top: 999 },
    )) {
      const fields = item.fields ?? {};
      if (
        asString(fields.EmployeeID).toUpperCase() === employeeId &&
        (asNumber(fields.TrainingYear) ?? env.TRAINING_YEAR) === year &&
        asString(fields.VideoKey) === videoKey
      ) {
        return item;
      }
    }
    return null;
  }

  private async withLock<T>(key: string, work: () => Promise<T>): Promise<T> {
    const previous = this.locks.get(key) ?? Promise.resolve();
    const next = previous.catch(() => undefined).then(work);
    this.locks.set(key, next);
    try {
      return await next;
    } finally {
      if (this.locks.get(key) === next) this.locks.delete(key);
    }
  }
}
