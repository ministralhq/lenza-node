import type { HttpClient, Page, RequestOptions } from './client.js';
import type {
  ApiKey,
  AuditTrail,
  EnvelopePayment,
  EnvelopePaymentInput,
  Term,
  TermAcceptance,
  TermAcceptanceInput,
  TermAcceptanceReceipt,
  TermInput,
  TermsListAcceptancesParams,
  TermsListParams,
  TermUpdateInput,
  TermVersionInput,
  CancelInput,
  Channels,
  Client,
  ClientInput,
  ClientsListParams,
  Contract,
  ContractsListParams,
  Deleted,
  Download,
  EmbedUrl,
  EmbedUrlInput,
  Envelope,
  EnvelopeInput,
  EnvelopesListParams,
  Event,
  EventsListParams,
  FinanceEntriesListParams,
  FinanceEntry,
  Quote,
  QuoteDuplicateInput,
  QuoteInput,
  QuoteLink,
  QuoteSendInput,
  QuotesListParams,
  QuoteUpdateInput,
  RemindInput,
  WebhookEndpoint,
  WebhookEndpointCreated,
  WebhookEndpointInput,
  WebhookEndpointsListParams,
} from './types.gen.js';

/* Every method here is listed in ../../operations.json (the tests check it), so the docs can show it. */

const id = (value: string | number) => encodeURIComponent(String(value));

abstract class Resource {
  constructor(protected readonly http: HttpClient) {}
}

/** /clients */
export class Clients extends Resource {
  list(params: ClientsListParams = {}, options?: RequestOptions): Promise<Page<Client>> {
    return this.http.request('GET', '/clients', { ...options, query: params });
  }
  listAll(params: ClientsListParams = {}, options?: RequestOptions): AsyncGenerator<Client> {
    return this.http.paginate('/clients', params, options);
  }
  retrieve(clientId: number, options?: RequestOptions): Promise<Client> {
    return this.http.request('GET', `/clients/${id(clientId)}`, options);
  }
  create(body: ClientInput, options?: RequestOptions): Promise<Client> {
    return this.http.request('POST', '/clients', { ...options, body });
  }
  update(clientId: number, body: Partial<ClientInput>, options?: RequestOptions): Promise<Client> {
    return this.http.request('PATCH', `/clients/${id(clientId)}`, { ...options, body });
  }
}

/** /quotes */
export class Quotes extends Resource {
  list(params: QuotesListParams = {}, options?: RequestOptions): Promise<Page<Quote>> {
    return this.http.request('GET', '/quotes', { ...options, query: params });
  }
  listAll(params: QuotesListParams = {}, options?: RequestOptions): AsyncGenerator<Quote> {
    return this.http.paginate('/quotes', params, options);
  }
  retrieve(quoteId: number, options?: RequestOptions): Promise<Quote> {
    return this.http.request('GET', `/quotes/${id(quoteId)}`, options);
  }
  /** Creates the proposal as a draft. Items from the catalog (`service_id`) or free (`name` + `unit_price_cents`). */
  create(body: QuoteInput, options?: RequestOptions): Promise<Quote> {
    return this.http.request('POST', '/quotes', { ...options, body });
  }
  /** Changes only the fields sent; `items` replaces the whole list. */
  update(quoteId: number, body: QuoteUpdateInput, options?: RequestOptions): Promise<Quote> {
    return this.http.request('PATCH', `/quotes/${id(quoteId)}`, { ...options, body });
  }
  /** Moves the proposal to the panel's trash. */
  delete(quoteId: number, options?: RequestOptions): Promise<Deleted> {
    return this.http.request('DELETE', `/quotes/${id(quoteId)}`, options);
  }
  /** E-mails the proposal to the client (PDF and link) and marks it as sent. With `to`, a test send to that address. */
  /** "Criar a partir desta": a new draft with the items, values and conditions of the original. Change the client and title in `body`. */
  duplicate(quoteId: number, body: QuoteDuplicateInput = {}, options?: RequestOptions): Promise<Quote> {
    return this.http.request('POST', `/quotes/${id(quoteId)}/duplicate`, { ...options, body });
  }

  send(quoteId: number, body: QuoteSendInput = {}, options?: RequestOptions): Promise<Quote> {
    return this.http.request('POST', `/quotes/${id(quoteId)}/send`, { ...options, body });
  }
  /** The public link the client opens to read, approve or refuse. */
  link(quoteId: number, options?: RequestOptions): Promise<QuoteLink> {
    return this.http.request('POST', `/quotes/${id(quoteId)}/link`, options);
  }
}

/** /contracts (contracts and sales) */
export class Contracts extends Resource {
  list(params: ContractsListParams = {}, options?: RequestOptions): Promise<Page<Contract>> {
    return this.http.request('GET', '/contracts', { ...options, query: params });
  }
  listAll(params: ContractsListParams = {}, options?: RequestOptions): AsyncGenerator<Contract> {
    return this.http.paginate('/contracts', params, options);
  }
  retrieve(contractId: number, options?: RequestOptions): Promise<Contract> {
    return this.http.request('GET', `/contracts/${id(contractId)}`, options);
  }
}

/** /finance/entries */
export class FinanceEntries extends Resource {
  list(params: FinanceEntriesListParams = {}, options?: RequestOptions): Promise<Page<FinanceEntry>> {
    return this.http.request('GET', '/finance/entries', { ...options, query: params });
  }
  listAll(params: FinanceEntriesListParams = {}, options?: RequestOptions): AsyncGenerator<FinanceEntry> {
    return this.http.paginate('/finance/entries', params, options);
  }
  retrieve(entryId: number, options?: RequestOptions): Promise<FinanceEntry> {
    return this.http.request('GET', `/finance/entries/${id(entryId)}`, options);
  }
}

/** /envelopes: documents sent for electronic signature. */
export class Envelopes extends Resource {
  list(params: EnvelopesListParams = {}, options?: RequestOptions): Promise<Page<Envelope>> {
    return this.http.request('GET', '/envelopes', { ...options, query: params });
  }
  listAll(params: EnvelopesListParams = {}, options?: RequestOptions): AsyncGenerator<Envelope> {
    return this.http.paginate('/envelopes', params, options);
  }
  retrieve(envelopeId: string, options?: RequestOptions): Promise<Envelope> {
    return this.http.request('GET', `/envelopes/${id(envelopeId)}`, options);
  }
  /** Sent as multipart/form-data: `file` is a Blob or File (see fileFromPath). */
  create(body: EnvelopeInput, options?: RequestOptions): Promise<Envelope> {
    return this.http.request('POST', '/envelopes', { ...options, body });
  }
  /** A link to the PDF that lasts 10 minutes: the signed one once ready, the original until then. */
  download(envelopeId: string, options?: RequestOptions): Promise<Download> {
    return this.http.request('GET', `/envelopes/${id(envelopeId)}/download`, options);
  }
  /** Sends a draft. */
  send(envelopeId: string, options?: RequestOptions): Promise<Envelope> {
    return this.http.request('POST', `/envelopes/${id(envelopeId)}/send`, options);
  }
  /** Reminds whoever has not signed yet; `channel` and `signer_id` narrow it to one channel or one person. */
  remind(envelopeId: string, body: RemindInput = {}, options?: RequestOptions): Promise<Envelope> {
    return this.http.request('POST', `/envelopes/${id(envelopeId)}/remind`, { ...options, body });
  }
  cancel(envelopeId: string, body: CancelInput, options?: RequestOptions): Promise<Envelope> {
    return this.http.request('POST', `/envelopes/${id(envelopeId)}/cancel`, { ...options, body });
  }
  /** The channels the account can use now (email, whatsapp, sms) and the WhatsApp and SMS messages of the month. */
  channels(options?: RequestOptions): Promise<Channels> {
    return this.http.request('GET', '/envelopes/channels', options);
  }
  /** A 10-minute link to a file a signer sent (signers[].attachments). */
  downloadAttachment(envelopeId: string, signerId: number, attachmentId: number, options?: RequestOptions): Promise<Download> {
    return this.http.request('GET', `/envelopes/${id(envelopeId)}/signers/${id(signerId)}/attachments/${id(attachmentId)}/download`, options);
  }
  /**
   * A single-use link that opens this person's signing page inside an iframe of your site. Ask for a new one every
   * time the page loads, from your server (never from the browser: the key is secret).
   */
  embedUrl(envelopeId: string, signerId: number, body: EmbedUrlInput = {}, options?: RequestOptions): Promise<EmbedUrl> {
    return this.http.request('POST', `/envelopes/${id(envelopeId)}/signers/${id(signerId)}/embed_url`, { ...options, body });
  }
  /** The full audit trail, with the hash chain and the platform's signature. */
  auditTrail(envelopeId: string, options?: RequestOptions): Promise<AuditTrail> {
    return this.http.request('GET', `/envelopes/${id(envelopeId)}/audit_trail`, options);
  }
  /** The signature certificate (the manifest) as a PDF, apart from the document: its bytes. */
  certificate(envelopeId: string, options?: RequestOptions): Promise<Uint8Array> {
    return this.http.request('GET', `/envelopes/${id(envelopeId)}/certificate`, { ...options, binary: true });
  }
  /** A 10-minute link to the ICP-Brasil copy, when someone signed with an ICP-Brasil certificate. */
  icpFile(envelopeId: string, options?: RequestOptions): Promise<Download> {
    return this.http.request('GET', `/envelopes/${id(envelopeId)}/icp_file`, options);
  }
  /** The charge attached to the document (deposit at signing). */
  retrievePayment(envelopeId: string, options?: RequestOptions): Promise<EnvelopePayment> {
    return this.http.request('GET', `/envelopes/${id(envelopeId)}/payment`, options);
  }
  /** Attaches or changes the charge: amount, description, methods and whether it is paid before or after signing. */
  setPayment(envelopeId: string, body: EnvelopePaymentInput, options?: RequestOptions): Promise<EnvelopePayment> {
    return this.http.request('PUT', `/envelopes/${id(envelopeId)}/payment`, { ...options, body });
  }
  /** Removes the charge, before it is issued. */
  removePayment(envelopeId: string, options?: RequestOptions): Promise<unknown> {
    return this.http.request('DELETE', `/envelopes/${id(envelopeId)}/payment`, options);
  }
}

/** /terms: clickwrap terms (terms of use, privacy policy) with versions and acceptances. */
export class Terms extends Resource {
  list(params: TermsListParams = {}, options?: RequestOptions): Promise<Page<Term>> {
    return this.http.request('GET', '/terms', { ...options, query: params });
  }
  listAll(params: TermsListParams = {}, options?: RequestOptions): AsyncGenerator<Term> {
    return this.http.paginate('/terms', params, options);
  }
  /** Creates the term with its version 1: `content` (text) or `file` (a PDF Blob, sent as multipart). */
  create(body: TermInput, options?: RequestOptions): Promise<Term> {
    return this.http.request('POST', '/terms', { ...options, body });
  }
  retrieve(termId: string, options?: RequestOptions): Promise<Term> {
    return this.http.request('GET', `/terms/${id(termId)}`, options);
  }
  /** Renames or pauses (`active: false`). The text changes only through publishVersion. */
  update(termId: string, body: TermUpdateInput, options?: RequestOptions): Promise<Term> {
    return this.http.request('PATCH', `/terms/${id(termId)}`, { ...options, body });
  }
  /** Publishes a new version; published versions never change. */
  publishVersion(termId: string, body: TermVersionInput, options?: RequestOptions): Promise<Term> {
    return this.http.request('POST', `/terms/${id(termId)}/versions`, { ...options, body });
  }
  listAcceptances(termId: string, params: TermsListAcceptancesParams = {}, options?: RequestOptions): Promise<Page<TermAcceptance>> {
    return this.http.request('GET', `/terms/${id(termId)}/acceptances`, { ...options, query: params });
  }
  listAllAcceptances(termId: string, params: TermsListAcceptancesParams = {}, options?: RequestOptions): AsyncGenerator<TermAcceptance> {
    return this.http.paginate(`/terms/${id(termId)}/acceptances`, params, options);
  }
  /** Records an acceptance made in your system: send the person's IP and browser, not your server's. */
  accept(termId: string, body: TermAcceptanceInput, options?: RequestOptions): Promise<TermAcceptance> {
    return this.http.request('POST', `/terms/${id(termId)}/acceptances`, { ...options, body });
  }
}

/** /term_acceptances */
export class TermAcceptances extends Resource {
  retrieve(acceptanceId: string, options?: RequestOptions): Promise<TermAcceptance> {
    return this.http.request('GET', `/term_acceptances/${id(acceptanceId)}`, options);
  }
  /** The receipt, with the hash and the signature to check it independently. */
  receipt(acceptanceId: string, options?: RequestOptions): Promise<TermAcceptanceReceipt> {
    return this.http.request('GET', `/term_acceptances/${id(acceptanceId)}/receipt`, options);
  }
}

/** /events: the last 30 days, in the same shape as the webhooks. */
export class Events extends Resource {
  list(params: EventsListParams = {}, options?: RequestOptions): Promise<Page<Event>> {
    return this.http.request('GET', '/events', { ...options, query: params });
  }
  listAll(params: EventsListParams = {}, options?: RequestOptions): AsyncGenerator<Event> {
    return this.http.paginate('/events', params, options);
  }
  retrieve(eventId: string, options?: RequestOptions): Promise<Event> {
    return this.http.request('GET', `/events/${id(eventId)}`, options);
  }
}

/** /webhook_endpoints */
export class WebhookEndpoints extends Resource {
  list(params: WebhookEndpointsListParams = {}, options?: RequestOptions): Promise<Page<WebhookEndpoint>> {
    return this.http.request('GET', '/webhook_endpoints', { ...options, query: params });
  }
  listAll(params: WebhookEndpointsListParams = {}, options?: RequestOptions): AsyncGenerator<WebhookEndpoint> {
    return this.http.paginate('/webhook_endpoints', params, options);
  }
  /** The answer carries `secret` (whsec_…), only this once. */
  create(body: WebhookEndpointInput, options?: RequestOptions): Promise<WebhookEndpointCreated> {
    return this.http.request('POST', '/webhook_endpoints', { ...options, body });
  }
  delete(endpointId: number, options?: RequestOptions): Promise<Deleted> {
    return this.http.request('DELETE', `/webhook_endpoints/${id(endpointId)}`, options);
  }
}

export type { ApiKey };
