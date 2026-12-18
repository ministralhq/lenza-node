import { HttpClient, type LenzaOptions, type RequestInit, type RequestOptions } from './client.js';
import { Clients, Contracts, Envelopes, Events, FinanceEntries, Quotes, TermAcceptances, Terms, WebhookEndpoints } from './resources.js';
import { verifyWebhook, type VerifyOptions } from './webhooks.js';
import type { ApiKey, Event, ValidateInput, Validation } from './types.gen.js';

/**
 * The Lenza API.
 *
 *   const lenza = new Lenza(process.env.LENZA_API_KEY!);
 *   const page = await lenza.clients.list({ status: 'active' });
 */
export class Lenza {
  readonly clients: Clients;
  readonly quotes: Quotes;
  readonly contracts: Contracts;
  readonly financeEntries: FinanceEntries;
  readonly envelopes: Envelopes;
  readonly terms: Terms;
  readonly termAcceptances: TermAcceptances;
  readonly events: Events;
  readonly webhookEndpoints: WebhookEndpoints;
  /** Webhook helpers, also exported on their own (verifyWebhook). */
  readonly webhooks = {
    verify: <T = Event>(payload: string | Uint8Array, header: string | null | undefined, secret: string, options?: VerifyOptions): T =>
      verifyWebhook<T>(payload, header, secret, options),
  };
  private readonly http: HttpClient;

  constructor(apiKey?: string | LenzaOptions, options: LenzaOptions = {}) {
    const opts = typeof apiKey === 'string' ? { ...options, apiKey } : { ...(apiKey ?? {}), ...options };
    this.http = new HttpClient(opts);
    this.clients = new Clients(this.http);
    this.quotes = new Quotes(this.http);
    this.contracts = new Contracts(this.http);
    this.financeEntries = new FinanceEntries(this.http);
    this.envelopes = new Envelopes(this.http);
    this.terms = new Terms(this.http);
    this.termAcceptances = new TermAcceptances(this.http);
    this.events = new Events(this.http);
    this.webhookEndpoints = new WebhookEndpoints(this.http);
  }

  /** The key in use: company, person, scopes, test or live, expiry. */
  me(options?: RequestOptions): Promise<ApiKey> {
    return this.http.request('GET', '/me', options);
  }

  /**
   * Checks a signed PDF: send `file` (a Blob, multipart) or only its `sha256`. Says whether it is a Lenza document,
   * which copy, who signed and whether the trail and the digital signatures inside the file are intact.
   */
  validate(body: ValidateInput, options?: RequestOptions): Promise<Validation> {
    return this.http.request('POST', '/validate', { ...options, body });
  }

  /** Any endpoint, also the ones newer than this version of the SDK. */
  request<T = unknown>(method: string, path: string, init?: RequestInit): Promise<T> {
    return this.http.request<T>(method, path, init);
  }

  /** Every item of any list endpoint. */
  paginate<T = unknown>(path: string, query?: object, options?: RequestOptions): AsyncGenerator<T> {
    return this.http.paginate<T>(path, query, options);
  }

  get baseUrl(): string {
    return this.http.baseUrl;
  }
}

/** A file from disk for envelopes.create (Node.js). */
export async function fileFromPath(path: string, options: { name?: string; type?: string } = {}): Promise<File> {
  const { readFile } = await import('node:fs/promises');
  const { basename, extname } = await import('node:path');
  const types: Record<string, string> = {
    '.pdf': 'application/pdf', '.doc': 'application/msword', '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    '.odt': 'application/vnd.oasis.opendocument.text', '.rtf': 'application/rtf', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png',
  };
  const data = await readFile(path);
  const name = options.name ?? basename(path);
  return new File([data], name, { type: options.type ?? types[extname(name).toLowerCase()] ?? 'application/octet-stream' });
}

export { HttpClient, VERSION, DEFAULT_BASE_URL, toFormData } from './client.js';
export type { LenzaOptions, RequestOptions, RequestInit, Page } from './client.js';
export * from './errors.js';
export { verifyWebhook, signWebhook } from './webhooks.js';
export type { VerifyOptions } from './webhooks.js';
export type * from './types.gen.js';
export default Lenza;
