import { env } from '../config/env.js';
import { GraphError, NotFoundError } from '../lib/errors.js';
import type { GraphClient, GraphCollection } from './client.js';

export interface SiteInfo {
  id: string;
  displayName: string;
  webUrl: string;
}

export interface SharePointList {
  id: string;
  name: string;
  displayName?: string;
  webUrl?: string;
  list?: { template?: string };
}

export interface DriveInfo {
  id: string;
  name: string;
  driveType: string;
  webUrl: string;
}

export interface DriveItem {
  id: string;
  name: string;
  size?: number;
  webUrl?: string;
  folder?: { childCount: number };
  file?: { mimeType: string };
  '@microsoft.graph.downloadUrl'?: string;
}

export interface ColumnDefinition {
  id: string;
  name: string;
  displayName: string;
  hidden?: boolean;
  readOnly?: boolean;
  required?: boolean;
  text?: unknown;
  choice?: { choices: string[]; allowTextEntry?: boolean };
  boolean?: unknown;
  dateTime?: unknown;
  number?: unknown;
  personOrGroup?: unknown;
  lookup?: unknown;
  calculated?: unknown;
  currency?: unknown;
  hyperlinkOrPicture?: unknown;
}

/** Subset of a Graph columnDefinition used when creating lists/columns. */
export interface ColumnDefinitionInput {
  name: string;
  description?: string;
  indexed?: boolean;
  text?: { allowMultipleLines?: boolean; maxLength?: number };
  choice?: { choices: string[]; allowTextEntry?: boolean };
  boolean?: Record<string, never>;
  dateTime?: { format?: 'dateOnly' | 'dateTime' };
  number?: { decimalPlaces?: number; minimum?: number; maximum?: number };
}

export interface CreateListInput {
  displayName: string;
  description?: string;
  template?: string;
}

export interface ListItem<TFields = Record<string, unknown>> {
  id: string;
  fields?: TFields;
  webUrl?: string;
  createdDateTime?: string;
  lastModifiedDateTime?: string;
}

function listMatches(list: SharePointList, name: string): boolean {
  const wanted = name.trim().toLowerCase();
  return (
    list.name.trim().toLowerCase() === wanted ||
    (list.displayName ?? '').trim().toLowerCase() === wanted
  );
}

export function encodeDrivePath(path: string): string {
  return path
    .split('/')
    .filter(Boolean)
    .map((segment) => encodeURIComponent(segment))
    .join('/');
}

export class SiteService {
  private sitePromise?: Promise<SiteInfo>;
  private listsPromise?: Promise<SharePointList[]>;
  private drivePromise?: Promise<DriveInfo>;

  constructor(private readonly graph: GraphClient) {}

  async getSite(): Promise<SiteInfo> {
    if (!this.sitePromise) {
      this.sitePromise = this.graph
        .get<SiteInfo>(`/sites/${env.SITE_ID}`, { $select: 'id,displayName,webUrl' })
        .catch((error) => {
          this.sitePromise = undefined;
          throw error;
        });
    }
    return this.sitePromise;
  }

  async getLists(force = false): Promise<SharePointList[]> {
    if (!this.listsPromise || force) {
      this.listsPromise = this.graph
        .get<GraphCollection<SharePointList>>(`/sites/${env.SITE_ID}/lists`, {
          $select: 'id,name,displayName,webUrl,list',
          $top: 999,
        })
        .then((response) => response.value ?? [])
        .catch((error) => {
          this.listsPromise = undefined;
          throw error;
        });
    }
    return this.listsPromise;
  }

  async getListByName(name: string): Promise<SharePointList> {
    const lists = await this.getLists();
    const list = lists.find((candidate) => listMatches(candidate, name));
    if (!list) {
      throw new NotFoundError(`SharePoint list "${name}" was not found on the Keystone site.`);
    }
    return list;
  }

  /** Like getListByName, but returns null instead of throwing when the list is absent. */
  async findListByName(name: string): Promise<SharePointList | null> {
    const lists = await this.getLists();
    return lists.find((candidate) => listMatches(candidate, name)) ?? null;
  }

  async createList(input: CreateListInput): Promise<SharePointList> {
    const list = await this.graph.post<SharePointList>(`/sites/${env.SITE_ID}/lists`, {
      displayName: input.displayName,
      description: input.description,
      list: { template: input.template ?? 'genericList' },
    });
    // Drop the cache so callers see the new list immediately.
    this.listsPromise = undefined;
    return list;
  }

  async addListColumn(listId: string, column: ColumnDefinitionInput): Promise<ColumnDefinition> {
    return this.graph.post<ColumnDefinition>(`/sites/${env.SITE_ID}/lists/${listId}/columns`, column);
  }

  async createListItem<TFields = Record<string, unknown>>(
    listId: string,
    fields: TFields,
  ): Promise<ListItem<TFields>> {
    return this.graph.post<ListItem<TFields>>(`/sites/${env.SITE_ID}/lists/${listId}/items`, { fields });
  }

  async updateListItemFields(
    listId: string,
    itemId: string,
    fields: Record<string, unknown>,
  ): Promise<void> {
    await this.graph.patch(`/sites/${env.SITE_ID}/lists/${listId}/items/${itemId}/fields`, fields);
  }

  async deleteListItem(listId: string, itemId: string): Promise<void> {
    await this.graph.request(`/sites/${env.SITE_ID}/lists/${listId}/items/${itemId}`, {
      method: 'DELETE',
    });
  }

  async getListColumns(listId: string): Promise<ColumnDefinition[]> {
    const columns: ColumnDefinition[] = [];
    for await (const column of this.graph.paginate<ColumnDefinition>(
      `/sites/${env.SITE_ID}/lists/${listId}/columns`,
      {
        $select:
          'id,name,displayName,hidden,readOnly,required,text,choice,boolean,dateTime,number,personOrGroup,lookup,calculated,currency,hyperlinkOrPicture',
        $top: 999,
      },
    )) {
      columns.push(column);
    }
    return columns;
  }

  async getDrive(): Promise<DriveInfo> {
    if (!this.drivePromise) {
      this.drivePromise = this.graph
        .get<DriveInfo>(`/sites/${env.SITE_ID}/lists/${env.DOCUMENTS_LIST_ID}/drive`, {
          $select: 'id,name,driveType,webUrl',
        })
        .catch((error) => {
          this.drivePromise = undefined;
          throw error;
        });
    }
    return this.drivePromise;
  }

  async getRootChildren(path: string): Promise<DriveItem[]> {
    const drive = await this.getDrive();
    const endpoint = path
      ? `/drives/${drive.id}/root:/${encodeDrivePath(path)}:/children`
      : `/drives/${drive.id}/root/children`;
    const response = await this.graph.get<GraphCollection<DriveItem>>(endpoint, {
      $select: 'id,name,size,webUrl,folder,file',
      $top: 999,
    });
    return response.value ?? [];
  }

  async getChildrenByItemId(itemId: string): Promise<DriveItem[]> {
    const drive = await this.getDrive();
    const response = await this.graph.get<GraphCollection<DriveItem>>(`/drives/${drive.id}/items/${itemId}/children`, {
      $select: 'id,name,size,webUrl,folder,file',
      $top: 999,
    });
    return response.value ?? [];
  }

  async getItemById(itemId: string, select = 'id,name,size,webUrl,folder,file'): Promise<DriveItem> {
    const drive = await this.getDrive();
    return this.graph.get<DriveItem>(`/drives/${drive.id}/items/${itemId}`, {
      ...(select ? { $select: select } : {}),
    });
  }

  async getItemByPath(path: string, select = 'id,name,size,webUrl,folder,file'): Promise<DriveItem> {
    const drive = await this.getDrive();
    return this.graph.get<DriveItem>(`/drives/${drive.id}/root:/${encodeDrivePath(path)}`, { $select: select });
  }

  async getListItemFields(itemId: string): Promise<Record<string, unknown>> {
    const drive = await this.getDrive();
    const item = await this.graph.get<{ fields?: Record<string, unknown> }>(
      `/drives/${drive.id}/items/${itemId}/listItem`,
      { $expand: 'fields' },
    );
    return item.fields ?? {};
  }

  async ensureFolderPath(path: string): Promise<DriveItem> {
    const segments = path
      .split('/')
      .map((segment) => segment.trim())
      .filter(Boolean);
    if (segments.length === 0) {
      throw new Error('Folder path is required.');
    }

    const drive = await this.getDrive();
    let currentPath = '';
    let currentItem: DriveItem | null = null;

    for (const segment of segments) {
      const parentPath = currentPath;
      currentPath = currentPath ? `${currentPath}/${segment}` : segment;
      try {
        currentItem = await this.getItemByPath(currentPath, 'id,name,webUrl,folder,file');
      } catch (error) {
        if (!(error instanceof GraphError) || error.status !== 404) {
          throw error;
        }
        const endpoint = parentPath
          ? `/drives/${drive.id}/root:/${encodeDrivePath(parentPath)}:/children`
          : `/drives/${drive.id}/root/children`;
        currentItem = await this.graph.post<DriveItem>(endpoint, {
          name: segment,
          folder: {},
          '@microsoft.graph.conflictBehavior': 'replace',
        });
      }

      if (!currentItem.folder) {
        throw new Error(`Path segment is not a folder: ${currentPath}`);
      }
    }

    if (!currentItem) {
      throw new Error('Folder could not be resolved.');
    }
    return currentItem;
  }

  async uploadSmallFileToPath(
    folderPath: string,
    fileName: string,
    content: Buffer | Uint8Array,
    contentType: string,
  ): Promise<DriveItem> {
    const safeName =
      fileName
        .replace(/[\\/:*?"<>|#%]/g, '-')
        .replace(/\s+/g, ' ')
        .trim() || 'document';
    const fullPath = `${folderPath.replace(/\/+$/, '')}/${safeName}`;
    const drive = await this.getDrive();
    return this.graph.requestBuffer<DriveItem>(
      `/drives/${drive.id}/root:/${encodeDrivePath(fullPath)}:/content`,
      { method: 'PUT', body: content, contentType },
    );
  }

  async updateDriveItemFields(itemId: string, fields: Record<string, unknown>): Promise<void> {
    const drive = await this.getDrive();
    await this.graph.patch(`/drives/${drive.id}/items/${itemId}/listItem/fields`, fields);
  }
}
