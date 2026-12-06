import type { TokenCredential } from '@azure/identity';
import type { Logger } from 'pino';
import { GraphError } from '../lib/errors.js';

const GRAPH_BASE = 'https://graph.microsoft.com/v1.0';
const GRAPH_SCOPE = 'https://graph.microsoft.com/.default';

export type GraphQuery = Record<string, string | number | boolean | undefined>;

export interface GraphRequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  query?: GraphQuery;
  headers?: Record<string, string>;
  maxRetries?: number;
}

export interface GraphCollection<T> {
  value: T[];
  '@odata.nextLink'?: string;
  '@odata.count'?: number;
}

export interface GraphTokenDiagnostics {
  aud?: string;
  tid?: string;
  appid?: string;
  roles?: string[];
  exp?: number;
  expiresAt?: string;
}

export class GraphClient {
  private readonly credential: TokenCredential;
  private readonly fetchImpl: typeof fetch;
  private readonly logger?: Logger;
  private tokenCache: { token: string; expiresAt: number } | null = null;

  constructor(options: { credential: TokenCredential; fetchImpl?: typeof fetch; logger?: Logger }) {
    this.credential = options.credential;
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.logger = options.logger;
  }

  private async getAccessToken(): Promise<string> {
    const now = Date.now();
    if (this.tokenCache && now < this.tokenCache.expiresAt - 60_000) {
      return this.tokenCache.token;
    }

    const token = await this.credential.getToken(GRAPH_SCOPE);
    if (!token?.token) {
      throw new GraphError(401, 'Microsoft Graph did not return an access token.');
    }

    this.tokenCache = { token: token.token, expiresAt: token.expiresOnTimestamp };
    return token.token;
  }

  /** Decodes the current token for diagnostics. Never returns the token itself. */
  async getTokenDiagnostics(): Promise<GraphTokenDiagnostics> {
    const token = await this.getAccessToken();
    const parts = token.split('.');
    if (parts.length < 2 || !parts[1]) return {};

    try {
      const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) as Record<string, unknown>;
      const exp = typeof payload.exp === 'number' ? payload.exp : undefined;
      return {
        aud: typeof payload.aud === 'string' ? payload.aud : undefined,
        tid: typeof payload.tid === 'string' ? payload.tid : undefined,
        appid: typeof payload.appid === 'string' ? payload.appid : undefined,
        roles: Array.isArray(payload.roles) ? payload.roles.filter((role): role is string => typeof role === 'string') : [],
        exp,
        expiresAt: exp ? new Date(exp * 1000).toISOString() : undefined,
      };
    } catch {
      return {};
    }
  }

  private buildUrl(path: string, query?: GraphQuery): string {
    const base = /^https?:\/\//i.test(path)
      ? path
      : `${GRAPH_BASE}${path.startsWith('/') ? '' : '/'}${path}`;
    const url = new URL(base);

    if (query) {
      for (const [key, value] of Object.entries(query)) {
        if (value !== undefined) url.searchParams.set(key, String(value));
      }
    }

    return url.toString();
  }

  async request<T>(path: string, options: GraphRequestOptions = {}): Promise<T> {
    const method = options.method ?? 'GET';
    const maxRetries = options.maxRetries ?? 3;
    const url = this.buildUrl(path, options.query);

    for (let attempt = 0; ; attempt += 1) {
      const token = await this.getAccessToken();
      const headers: Record<string, string> = {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
        ...options.headers,
      };

      let body: string | undefined;
      if (options.body !== undefined) {
        headers['Content-Type'] = 'application/json';
        body = JSON.stringify(options.body);
      }

      let response: Response;
      try {
        response = await this.fetchImpl(url, { method, headers, body });
      } catch (error) {
        if (attempt < maxRetries) {
          const delay = Math.min(8_000, 500 * 2 ** attempt);
          this.logger?.warn({ err: error, attempt, delay }, 'Graph request failed; retrying');
          await sleep(delay);
          continue;
        }
        throw error;
      }

      const text = await response.text();

      if (response.ok) {
        if (!text) return undefined as T;
        return JSON.parse(text) as T;
      }

      const canRetry =
        attempt < maxRetries && (response.status === 429 || response.status === 503 || response.status === 504);

      if (canRetry) {
        const retryAfter = response.headers.get('retry-after');
        const retrySeconds = retryAfter ? Number(retryAfter) : Number.NaN;
        const delay = Number.isFinite(retrySeconds)
          ? Math.max(1_000, retrySeconds * 1_000)
          : Math.min(8_000, 500 * 2 ** attempt);
        this.logger?.warn(
          { status: response.status, attempt, delay, requestId: response.headers.get('request-id') },
          'Graph throttled or unavailable; retrying',
        );
        await sleep(delay);
        continue;
      }

      let parsed: unknown;
      try {
        parsed = text ? JSON.parse(text) : undefined;
      } catch {
        parsed = text;
      }

      const graphError = parsed as
        | { error?: { code?: string; message?: string; innerError?: { 'request-id'?: string } } }
        | undefined;

      throw new GraphError(response.status, graphError?.error?.message ?? response.statusText, {
        code: graphError?.error?.code,
        requestId: graphError?.error?.innerError?.['request-id'] ?? response.headers.get('request-id') ?? undefined,
        body: parsed,
      });
    }
  }

  get<T>(path: string, query?: GraphQuery): Promise<T> {
    return this.request<T>(path, { query });
  }

  post<T>(path: string, body: unknown): Promise<T> {
    return this.request<T>(path, { method: 'POST', body });
  }

  patch<T>(path: string, body: unknown): Promise<T> {
    return this.request<T>(path, { method: 'PATCH', body });
  }

  async requestBuffer<T>(path: string, options: {
    method?: 'PUT' | 'POST' | 'PATCH';
    body: Buffer | Uint8Array;
    contentType?: string;
    query?: GraphQuery;
    maxRetries?: number;
  }): Promise<T> {
    const method = options.method ?? 'PUT';
    const maxRetries = options.maxRetries ?? 3;
    const url = this.buildUrl(path, options.query);
    for (let attempt = 0; ; attempt += 1) {
      const token = await this.getAccessToken();
      let response: Response;
      try {
        response = await this.fetchImpl(url, {
          method,
          headers: {
            Authorization: `Bearer ${token}`,
            Accept: 'application/json',
            'Content-Type': options.contentType ?? 'application/octet-stream',
          },
          body: options.body as any,
        });
      } catch (error) {
        if (attempt < maxRetries) {
          const delay = Math.min(8_000, 500 * 2 ** attempt);
          this.logger?.warn({ err: error, attempt, delay }, 'Graph binary request failed; retrying');
          await sleep(delay);
          continue;
        }
        throw error;
      }
      const text = await response.text();
      if (response.ok) {
        if (!text) return undefined as T;
        return JSON.parse(text) as T;
      }
      const canRetry = attempt < maxRetries && (response.status === 429 || response.status === 503 || response.status === 504);
      if (canRetry) {
        const retryAfter = response.headers.get('retry-after');
        const delay = retryAfter ? Number(retryAfter) * 1000 : Math.min(8_000, 500 * 2 ** attempt);
        await sleep(Number.isFinite(delay) && delay > 0 ? delay : 1000);
        continue;
      }
      let message = `Microsoft Graph request failed with status ${response.status}.`;
      let code: string | undefined;
      let requestId: string | undefined;
      try {
        const data = JSON.parse(text) as { error?: { code?: string; message?: string; innerError?: { 'request-id'?: string } } };
        code = data.error?.code;
        message = data.error?.message ?? message;
        requestId = data.error?.innerError?.['request-id'];
      } catch {
        // ignore parse error
      }
      throw new GraphError(response.status, message, { code, requestId, body: text });
    }
  }

  async *paginate<T>(path: string, query?: GraphQuery): AsyncGenerator<T> {
    let next: string | undefined = path;
    let currentQuery = query;

    while (next) {
      const page: GraphCollection<T> = await this.request<GraphCollection<T>>(next, {
        query: currentQuery,
      });
      for (const item of page.value ?? []) yield item;
      next = page['@odata.nextLink'];
      currentQuery = undefined;
    }
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
