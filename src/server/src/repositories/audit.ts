import { createHash, randomUUID } from 'node:crypto';
import { env } from '../config/env.js';
import type { GraphClient } from '../graph/client.js';
import type { SiteService } from '../graph/site.js';
import { logger } from '../lib/logger.js';

export type AuditActorType = 'Employee' | 'Admin' | 'System';

export interface AuditRecordInput {
  eventType: string;
  actorType: AuditActorType;
  actorId?: string | null;
  targetEmployeeId?: string | null;
  trainingYear?: number;
  ip?: string | null;
  userAgent?: string | null;
  /** Safe, non-secret context. Never include codes, answers, or health data. */
  details?: Record<string, unknown> | null;
  correlationId?: string | null;
}

/**
 * Writes append-only events to `AT Audit`. A failed audit write must never lose
 * the authoritative training data, so callers get a boolean instead of an
 * exception and the failure is logged.
 */
export class AuditService {
  constructor(
    private readonly graph: GraphClient,
    private readonly site: SiteService,
  ) {}

  async record(input: AuditRecordInput): Promise<boolean> {
    try {
      const list = await this.site.getListByName(env.AUDIT_LIST_NAME);
      await this.site.createListItem(list.id, {
        Title: randomUUID(),
        EventType: input.eventType,
        ActorType: input.actorType,
        ActorID: input.actorId ?? '',
        TargetEmployeeID: input.targetEmployeeId ?? '',
        TrainingYear: input.trainingYear ?? env.TRAINING_YEAR,
        Timestamp: new Date().toISOString(),
        IPHash: hashValue(input.ip),
        UserAgentHash: hashValue(input.userAgent),
        DetailsJSON: input.details ? JSON.stringify(input.details) : '',
        CorrelationID: input.correlationId ?? '',
      });
      return true;
    } catch (error) {
      logger.warn(
        { err: error, eventType: input.eventType, targetEmployeeId: input.targetEmployeeId },
        'Audit event could not be written',
      );
      return false;
    }
  }
}

function hashValue(value: string | null | undefined): string {
  if (!value) return '';
  return createHash('sha256').update(`${value}:${env.SESSION_SECRET}`).digest('hex').slice(0, 32);
}
