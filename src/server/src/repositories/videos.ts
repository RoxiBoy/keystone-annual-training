import { env } from '../config/env.js';
import { VIDEO_MODULE_DEFINITIONS } from '../config/constants.js';
import { AppError, NotFoundError } from '../lib/errors.js';
import type { DriveItem, SiteService } from '../graph/site.js';

export interface TrainingVideo {
  key: string;
  title: string;
  topic: string;
  sequence: number;
  required: boolean;
  fileName: string;
  sizeBytes: number | null;
  mimeType: string | null;
  itemId: string;
  webUrl: string | null;
}

export interface PlaybackGrant {
  key: string;
  title: string;
  fileName: string;
  url: string;
  expiresAt: string;
  mimeType: string | null;
}

export class VideoService {
  private cache?: { at: number; videos: TrainingVideo[] };

  constructor(private readonly site: SiteService) {}

  async listVideos(force = false): Promise<TrainingVideo[]> {
    if (!force && this.cache && Date.now() - this.cache.at < 60_000) {
      return this.cache.videos;
    }

    const items = await this.site.getRootChildren(env.VIDEO_FOLDER_PATH);
    const files = items
      .filter((item: DriveItem) => Boolean(item.file))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));

    const videos: TrainingVideo[] = [];

    for (const definition of VIDEO_MODULE_DEFINITIONS) {
      const file =
        files.find((candidate) => candidate.name.toLowerCase() === definition.fileName.toLowerCase()) ??
        files[definition.sequence - 1];

      if (!file) continue;

      videos.push({
        key: definition.key,
        title: definition.title,
        topic: definition.topic,
        sequence: definition.sequence,
        required: true,
        fileName: file.name,
        sizeBytes: typeof file.size === 'number' ? file.size : null,
        mimeType: file.file?.mimeType ?? null,
        itemId: file.id,
        webUrl: file.webUrl ?? null,
      });
    }

    this.cache = { at: Date.now(), videos };
    return videos;
  }

  async getVideoByKey(key: string): Promise<TrainingVideo> {
    const videos = await this.listVideos();
    const video = videos.find((candidate) => candidate.key === key);
    if (!video) throw new NotFoundError(`Training video "${key}" was not found.`);
    return video;
  }

  async getPlaybackGrant(key: string): Promise<PlaybackGrant> {
    const video = await this.getVideoByKey(key);
    // Do not project with $select here: Graph only attaches the short-lived
    // @microsoft.graph.downloadUrl annotation to the full driveItem response.
    const item = await this.site.getItemById(video.itemId, '');

    const url = item['@microsoft.graph.downloadUrl'];
    if (!url) {
      throw new AppError(
        502,
        'VIDEO_URL_UNAVAILABLE',
        'SharePoint did not return a playback URL for this video. Please try again or contact the office.',
      );
    }

    // Graph download URLs are short-lived. Advertise a conservative 55-minute window.
    return {
      key: video.key,
      title: video.title,
      fileName: video.fileName,
      url,
      expiresAt: new Date(Date.now() + 55 * 60_000).toISOString(),
      mimeType: video.mimeType,
    };
  }
}
