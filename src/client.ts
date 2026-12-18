import { randomUUID } from 'node:crypto';
import { ConnectionError, LenzaError, errorFor } from './errors.js';
import type { Meta } from './types.gen.js';

export const VERSION = '1.1.0';
export const DEFAULT_BASE_URL = 'https://api.lenza.com.br/v1';

export interface LenzaOptions {
  /** `lz_live_…` or `lz_test_…`. Defaults to the LENZA_API_KEY environment variable. */
  apiKey?: string;
  /** Defaults to https://api.lenza.com.br/v1. */
  baseUrl?: string;
  /** Per request, in milliseconds. Default 30 000. */
  timeoutMs?: number;
  /** New attempts on 429, 5xx and network failures. Default 2. */
  maxRetries?: number;
  /** Another fetch (tests, proxies). Defaults to the global one. */
  fetch?: typeof fetch;
  /** Headers sent on every request. */
  headers?: Record<string, string>;
}

export interface RequestOptions {
  /** Repeating a write with the same key in 24 hours returns the first answer. Generated when not given. */
  idempotencyKey?: string;
  timeoutMs?: number;
  maxRetries?: number;
  signal?: AbortSignal;
  headers?: Record<string, string>;
}

export interface RequestInit extends RequestOptions {
  query?: object;
  body?: unknown;
  /** The answer is a file (a PDF): resolves to its bytes. */
  binary?: boolean;
}

/** One page of a list. */
export interface Page<T> {
  data: T[];
  meta: Meta;
}

type Primitive = string | number | boolean | null | undefined;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function isBlob(value: unknown): value is Blob {
  return typeof Blob !== 'undefined' && value instanceof Blob;
}

function hasBlob(value: unknown): boolean {
  if (isBlob(value)) return true;
  if (Array.isArray(value)) return value.some(hasBlob);
  if (value && typeof value === 'object') return Object.values(value).some(hasBlob);
  return false;
}

/** Nested objects and lists in the bracket notation the API reads in multipart: signers[0][name]=Ana. */
export function toFormData(body: Record<string, unknown>): FormData {
  const form = new FormData();
  const add = (key: string, value: unknown): void => {
    if (value === undefined || value === null) return;
    if (isBlob(value)) {
      const name = (value as File).name || 'arquivo.pdf';
      form.append(key, value, name);
    } else if (Array.isArray(value)) {
      value.forEach((item, i) => add(`${key}[${i}]`, item));
    } else if (value instanceof Date) {
      form.append(key, value.toISOString());
    } else if (typeof value === 'object') {
      for (const [k, v] of Object.entries(value)) add(`${key}[${k}]`, v);
    } else if (typeof value === 'boolean') {
      form.append(key, value ? '1' : '0');
    } else {
      form.append(key, String(value as Primitive));
    }
  };
  for (const [k, v] of Object.entries(body)) add(k, v);
  return form;
}

function queryString(query?: object): string {
  if (!query) return '';
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) {
    if (v === undefined || v === null) continue;
    params.append(k, v instanceof Date ? v.toISOString() : String(v));
  }
  const s = params.toString();
  return s ? `?${s}` : '';
}

/** The HTTP layer: authentication, JSON or multipart bodies, errors, timeouts, retries and idempotency. */
export class HttpClient {
  readonly apiKey: string;
  readonly baseUrl: string;
  readonly timeoutMs: number;
  readonly maxRetries: number;
  private readonly fetchImpl: typeof fetch;
  private readonly headers: Record<string, string>;

  constructor(options: LenzaOptions = {}) {
    const env = typeof process !== 'undefined' ? process.env?.LENZA_API_KEY : undefined;
    const apiKey = options.apiKey ?? env;
    if (!apiKey) {
      throw new LenzaError('Informe a chave da API: new Lenza("lz_live_…") ou a variável de ambiente LENZA_API_KEY.');
    }
    this.apiKey = apiKey;
    this.baseUrl = (options.baseUrl ?? DEFAULT_BASE_URL).replace(/\/+$/, '');
    this.timeoutMs = options.timeoutMs ?? 30_000;
    this.maxRetries = options.maxRetries ?? 2;
    const f = options.fetch ?? globalThis.fetch;
    if (!f) throw new LenzaError('Este ambiente não tem fetch. Use Node.js 18 ou mais novo, ou passe { fetch }.');
    this.fetchImpl = f.bind(globalThis);
    this.headers = options.headers ?? {};
  }

  async request<T = unknown>(method: string, path: string, init: RequestInit = {}): Promise<T> {
    method = method.toUpperCase();
    const url = this.baseUrl + (path.startsWith('/') ? path : `/${path}`) + queryString(init.query);
    const write = method !== 'GET' && method !== 'HEAD';
    const idempotencyKey = write ? init.idempotencyKey ?? randomUUID() : undefined;
    const maxRetries = init.maxRetries ?? this.maxRetries;
    const timeoutMs = init.timeoutMs ?? this.timeoutMs;

    for (let attempt = 0; ; attempt++) {
      const headers: Record<string, string> = {
        Accept: init.binary ? 'application/pdf, application/json' : 'application/json',
        Authorization: `Bearer ${this.apiKey}`,
        'User-Agent': `lenza-node/${VERSION}`,
        ...this.headers,
        ...init.headers,
      };
      if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey;

      let body: BodyInit | undefined;
      if (init.body !== undefined && init.body !== null) {
        if (hasBlob(init.body)) {
          body = toFormData(init.body as Record<string, unknown>);
        } else {
          headers['Content-Type'] = 'application/json';
          body = JSON.stringify(init.body);
        }
      }

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      const onAbort = () => controller.abort();
      init.signal?.addEventListener('abort', onAbort);

      let response: Response;
      try {
        response = await this.fetchImpl(url, { method, headers, body, signal: controller.signal });
      } catch (cause) {
        clearTimeout(timer);
        init.signal?.removeEventListener('abort', onAbort);
        if (init.signal?.aborted) throw cause;
        if (attempt < maxRetries) {
          await sleep(this.backoff(attempt));
          continue;
        }
        const timedOut = controller.signal.aborted;
        throw new ConnectionError(timedOut ? `A API não respondeu em ${timeoutMs / 1000} s.` : 'Não foi possível conectar à API do Lenza.', { cause });
      }
      clearTimeout(timer);
      init.signal?.removeEventListener('abort', onAbort);

      if (response.ok && init.binary) return new Uint8Array(await response.arrayBuffer()) as T;

      const text = await response.text();
      let data: unknown = null;
      if (text) {
        try {
          data = JSON.parse(text);
        } catch {
          data = text;
        }
      }

      if (response.ok) return data as T;

      const payload = (data && typeof data === 'object' ? data : {}) as { message?: string; code?: string; errors?: Record<string, string[]> };
      const retryable = response.status === 429 || response.status >= 500 || payload.code === 'idempotency_in_progress';
      if (retryable && attempt < maxRetries) {
        const after = Number(response.headers.get('retry-after'));
        await sleep(Number.isFinite(after) && after > 0 ? Math.min(after, 60) * 1000 : this.backoff(attempt));
        continue;
      }
      throw errorFor(response.status, payload.message ?? `A API respondeu ${response.status}.`, {
        code: payload.code,
        errors: payload.errors,
        requestId: response.headers.get('x-request-id') ?? undefined,
        headers: response.headers,
        body: data,
      });
    }
  }

  /** 0.5 s, 1 s, 2 s… up to 8 s, with a little randomness so many clients do not retry in step. */
  private backoff(attempt: number): number {
    return Math.min(8000, 500 * 2 ** attempt) * (0.8 + Math.random() * 0.4);
  }

  /** Every item of a list, fetching the next page only when it is needed. */
  async *paginate<T>(path: string, query: object = {}, options: RequestOptions = {}): AsyncGenerator<T> {
    let page = Number((query as { page?: number }).page ?? 1);
    for (;;) {
      const result = await this.request<Page<T>>('GET', path, { ...options, query: { ...query, page } });
      for (const item of result.data) yield item;
      if (!result.meta?.has_more || result.data.length === 0) return;
      page++;
    }
  }
}
