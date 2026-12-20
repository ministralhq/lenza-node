import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import Lenza, {
  AuthenticationError, ConflictError, NotFoundError, PermissionError, RateLimitError, ServerError, ValidationError,
  ConnectionError, LenzaError, VERSION,
} from '../dist/esm/index.js';

const KEY = 'lz_test_' + 'a'.repeat(40);

/** A fetch that answers from a list and records the calls. */
function mockFetch(...answers) {
  const calls = [];
  const fetch = async (url, init) => {
    calls.push({ url, ...init });
    const next = answers.length > 1 ? answers.shift() : answers[0];
    if (next instanceof Error) throw next;
    const { status = 200, body = {}, headers = {} } = typeof next === 'function' ? next(url, init) : next;
    return new Response(body === null ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } });
  };
  return { fetch, calls };
}

const page = (data, more = false, n = 1) => ({ body: { data, meta: { page: n, per_page: 25, total: data.length, has_more: more } } });

test('sends the key, accept and user agent', async () => {
  const { fetch, calls } = mockFetch({ body: { company: { name: 'Estúdio Norte' } } });
  const lenza = new Lenza(KEY, { fetch });
  const me = await lenza.me();
  assert.equal(me.company.name, 'Estúdio Norte');
  assert.equal(calls[0].url, 'https://api.lenza.com.br/v1/me');
  assert.equal(calls[0].headers.Authorization, `Bearer ${KEY}`);
  assert.equal(calls[0].headers['User-Agent'], `lenza-node/${VERSION}`);
  assert.equal(calls[0].headers['Idempotency-Key'], undefined);
});

test('reads the key from LENZA_API_KEY and complains without one', () => {
  const saved = process.env.LENZA_API_KEY;
  delete process.env.LENZA_API_KEY;
  assert.throws(() => new Lenza(), LenzaError);
  process.env.LENZA_API_KEY = KEY;
  assert.doesNotThrow(() => new Lenza({ fetch: async () => new Response('{}') }));
  if (saved === undefined) delete process.env.LENZA_API_KEY; else process.env.LENZA_API_KEY = saved;
});

test('query strings and base url', async () => {
  const { fetch, calls } = mockFetch(page([]));
  const lenza = new Lenza(KEY, { fetch, baseUrl: 'http://localhost:8000/v1/' });
  await lenza.clients.list({ status: 'active', per_page: 50, q: 'Ana Souza' });
  const url = new URL(calls[0].url);
  assert.equal(url.origin + url.pathname, 'http://localhost:8000/v1/clients');
  assert.equal(url.searchParams.get('status'), 'active');
  assert.equal(url.searchParams.get('per_page'), '50');
  assert.equal(url.searchParams.get('q'), 'Ana Souza');
});

test('writes send JSON with an automatic Idempotency-Key', async () => {
  const { fetch, calls } = mockFetch({ status: 201, body: { id: 7, name: 'Grupo Atlas' } });
  const lenza = new Lenza(KEY, { fetch });
  const client = await lenza.clients.create({ name: 'Grupo Atlas', email: 'financeiro@grupoatlas.example' });
  assert.equal(client.id, 7);
  assert.equal(calls[0].method, 'POST');
  assert.equal(calls[0].headers['Content-Type'], 'application/json');
  assert.deepEqual(JSON.parse(calls[0].body), { name: 'Grupo Atlas', email: 'financeiro@grupoatlas.example' });
  assert.match(calls[0].headers['Idempotency-Key'], /^[0-9a-f-]{36}$/);
});

test('your own Idempotency-Key is kept, and the same one is reused on every retry', async () => {
  const { fetch, calls } = mockFetch(
    { status: 503, body: { message: 'Fora do ar.' }, headers: { 'Retry-After': '0.01' } },
    { status: 409, body: { code: 'idempotency_in_progress', message: 'Em andamento.' }, headers: { 'Retry-After': '0.01' } },
    { status: 200, body: { id: 'x', status: 'sent' } },
  );
  const lenza = new Lenza(KEY, { fetch });
  const env = await lenza.envelopes.send('x', { idempotencyKey: 'envio-x-1' });
  assert.equal(env.status, 'sent');
  assert.equal(calls.length, 3);
  for (const c of calls) assert.equal(c.headers['Idempotency-Key'], 'envio-x-1');
  assert.equal(calls[0].url, 'https://api.lenza.com.br/v1/envelopes/x/send');
});

test('429 is retried after Retry-After and then raised as RateLimitError', async () => {
  const { fetch, calls } = mockFetch({ status: 429, body: { code: 'rate_limited', message: 'Muitas requisições.' }, headers: { 'Retry-After': '0.01' } });
  const lenza = new Lenza(KEY, { fetch, maxRetries: 1 });
  await assert.rejects(lenza.clients.list(), (err) => {
    assert.ok(err instanceof RateLimitError);
    assert.equal(err.status, 429);
    assert.equal(err.code, 'rate_limited');
    assert.equal(err.retryAfter, 0.01);
    return true;
  });
  assert.equal(calls.length, 2);
});

test('maxRetries: 0 does not retry', async () => {
  const { fetch, calls } = mockFetch({ status: 500, body: { message: 'Erro.' } });
  const lenza = new Lenza(KEY, { fetch, maxRetries: 0 });
  await assert.rejects(lenza.me(), ServerError);
  assert.equal(calls.length, 1);
});

test('errors map to classes with code, fields and request id', async () => {
  const cases = [
    [401, { code: 'invalid_key', message: 'Chave inválida.' }, AuthenticationError],
    [403, { code: 'missing_scope', message: 'Falta o escopo.' }, PermissionError],
    [404, { code: 'not_found', message: 'Não encontrado.' }, NotFoundError],
    [409, { code: 'idempotency_key_reused', message: 'Chave reutilizada.' }, ConflictError],
    [422, { message: 'Confira os campos destacados.', errors: { email: ['Informe um e-mail válido.'] } }, ValidationError],
  ];
  for (const [status, body, Class] of cases) {
    const { fetch } = mockFetch({ status, body, headers: { 'X-Request-Id': 'req_123' } });
    const lenza = new Lenza(KEY, { fetch, maxRetries: 0 });
    await assert.rejects(lenza.clients.retrieve(1), (err) => {
      assert.ok(err instanceof Class, `${status} → ${Class.name}`);
      assert.ok(err instanceof LenzaError);
      assert.equal(err.status, status);
      assert.equal(err.message, body.message);
      assert.equal(err.requestId, 'req_123');
      if (body.code) assert.equal(err.code, body.code);
      if (Class === ValidationError) assert.deepEqual(err.field('email'), ['Informe um e-mail válido.']);
      return true;
    });
  }
});

test('network failures are retried then raised as ConnectionError', async () => {
  const { fetch, calls } = mockFetch(new TypeError('fetch failed'));
  const lenza = new Lenza(KEY, { fetch, maxRetries: 1 });
  await assert.rejects(lenza.me(), ConnectionError);
  assert.equal(calls.length, 2);
});

test('envelopes.create sends multipart with bracket notation', async () => {
  const { fetch, calls } = mockFetch({ status: 201, body: { id: 'k3Jd', status: 'sent' } });
  const lenza = new Lenza(KEY, { fetch });
  const file = new File([new Uint8Array([37, 80, 68, 70])], 'contrato.pdf', { type: 'application/pdf' });
  await lenza.envelopes.create({
    name: 'Contrato Estúdio Norte',
    file,
    send: true,
    signers: [{ name: 'Ana', email: 'ana@estudionorte.example' }],
  });
  const form = calls[0].body;
  assert.ok(form instanceof FormData);
  assert.equal(calls[0].headers['Content-Type'], undefined, 'fetch sets the multipart boundary');
  assert.equal(form.get('name'), 'Contrato Estúdio Norte');
  assert.equal(form.get('send'), '1');
  assert.equal(form.get('signers[0][name]'), 'Ana');
  assert.equal(form.get('signers[0][email]'), 'ana@estudionorte.example');
  assert.equal(form.get('file').name, 'contrato.pdf');
});

test('listAll walks every page', async () => {
  const { fetch, calls } = mockFetch(page([{ id: 1 }, { id: 2 }], true, 1), page([{ id: 3 }], false, 2));
  const lenza = new Lenza(KEY, { fetch });
  const ids = [];
  for await (const c of lenza.clients.listAll({ per_page: 2 })) ids.push(c.id);
  assert.deepEqual(ids, [1, 2, 3]);
  assert.equal(new URL(calls[1].url).searchParams.get('page'), '2');
  assert.equal(new URL(calls[1].url).searchParams.get('per_page'), '2');
});

test('ids are escaped in paths, delete uses DELETE', async () => {
  const { fetch, calls } = mockFetch({ body: { id: 3, deleted: true } });
  const lenza = new Lenza(KEY, { fetch });
  await lenza.webhookEndpoints.delete(3);
  await lenza.events.retrieve('evt_a/b');
  assert.equal(calls[0].method, 'DELETE');
  assert.equal(calls[0].url, 'https://api.lenza.com.br/v1/webhook_endpoints/3');
  assert.equal(calls[1].url, 'https://api.lenza.com.br/v1/events/evt_a%2Fb');
});

test('quotes: create, update, duplicate, send, link and delete', async () => {
  const { fetch, calls } = mockFetch({ status: 201, body: { object: 'quote', id: 812, status: 'draft', total_cents: 300000 } });
  const lenza = new Lenza(KEY, { fetch });
  const quote = await lenza.quotes.create({
    client_id: 311,
    title: 'Identidade visual — Estúdio Norte',
    items: [{ service_id: 27 }, { name: 'Papelaria', quantity: 1, unit_price_cents: 45000 }],
    discount_cents: 25000,
  });
  assert.equal(quote.id, 812);
  await lenza.quotes.update(812, { discount_percent: 10, status: 'approved' });
  await lenza.quotes.duplicate(812, { client_id: 412, title: 'Identidade visual — Grupo Atlas' });
  await lenza.quotes.send(812);
  await lenza.quotes.send(812, { to: 'ana@estudionorte.example' });
  await lenza.quotes.link(812);
  await lenza.quotes.delete(812);

  assert.deepEqual(calls.map((c) => `${c.method} ${new URL(c.url).pathname}`), [
    'POST /v1/quotes',
    'PATCH /v1/quotes/812',
    'POST /v1/quotes/812/duplicate',
    'POST /v1/quotes/812/send',
    'POST /v1/quotes/812/send',
    'POST /v1/quotes/812/link',
    'DELETE /v1/quotes/812',
  ]);
  assert.equal(JSON.parse(calls[0].body).items[1].unit_price_cents, 45000);
  assert.deepEqual(JSON.parse(calls[1].body), { discount_percent: 10, status: 'approved' });
  assert.deepEqual(JSON.parse(calls[2].body), { client_id: 412, title: 'Identidade visual — Grupo Atlas' });
  assert.deepEqual(JSON.parse(calls[4].body), { to: 'ana@estudionorte.example' });
  for (const c of calls.slice(0, 6)) assert.match(c.headers['Idempotency-Key'], /^[0-9a-f-]{36}$/);
});

test('envelope extras: remind with a body, channels, attachments and embedded signing', async () => {
  const { fetch, calls } = mockFetch({ body: {} });
  const lenza = new Lenza(KEY, { fetch });
  await lenza.envelopes.remind('k3Jd', { channel: 'whatsapp', signer_id: 3141 });
  await lenza.envelopes.channels();
  await lenza.envelopes.downloadAttachment('k3Jd', 42, 7);
  await lenza.envelopes.embedUrl('k3Jd', 42, { expires_in: 600 });
  await lenza.envelopes.embedUrl('k3Jd', 42);
  assert.deepEqual(JSON.parse(calls[0].body), { channel: 'whatsapp', signer_id: 3141 });
  assert.equal(calls[1].url, 'https://api.lenza.com.br/v1/envelopes/channels');
  assert.equal(calls[2].url, 'https://api.lenza.com.br/v1/envelopes/k3Jd/signers/42/attachments/7/download');
  assert.equal(calls[3].method, 'POST');
  assert.equal(calls[3].url, 'https://api.lenza.com.br/v1/envelopes/k3Jd/signers/42/embed_url');
  assert.deepEqual(JSON.parse(calls[3].body), { expires_in: 600 });
  assert.deepEqual(JSON.parse(calls[4].body), {});
});

test('certificate resolves to the PDF bytes', async () => {
  const calls = [];
  const fetch = async (url, init) => {
    calls.push({ url, ...init });
    return new Response(new Uint8Array([37, 80, 68, 70]), { status: 200, headers: { 'Content-Type': 'application/pdf' } });
  };
  const lenza = new Lenza(KEY, { fetch });
  const pdf = await lenza.envelopes.certificate('k3Jd');
  assert.ok(pdf instanceof Uint8Array);
  assert.equal(new TextDecoder().decode(pdf), '%PDF');
  assert.equal(calls[0].url, 'https://api.lenza.com.br/v1/envelopes/k3Jd/certificate');
  assert.match(calls[0].headers.Accept, /application\/pdf/);
});

test('validate, payment and terms', async () => {
  const { fetch, calls } = mockFetch({ body: {} });
  const lenza = new Lenza(KEY, { fetch });
  await lenza.validate({ sha256: 'a'.repeat(64) });
  await lenza.validate({ file: new File(['%PDF'], 'assinado.pdf', { type: 'application/pdf' }) });
  await lenza.envelopes.setPayment('k3Jd', { amount_cents: 150000, description: 'Sinal do projeto', methods: ['pix'], timing: 'before' });
  await lenza.envelopes.removePayment('k3Jd');
  await lenza.terms.create({ title: 'Termos de uso do Estúdio Norte', content: '1. Objeto' });
  await lenza.terms.accept('trm_1', { external_id: 'cliente-1042', ip: '200.10.20.30' }, { idempotencyKey: 'aceite-1042' });
  await lenza.terms.listAcceptances('trm_1', { external_id: 'cliente-1042' });
  await lenza.termAcceptances.receipt('acc_9');
  assert.equal(calls[0].url, 'https://api.lenza.com.br/v1/validate');
  assert.equal(JSON.parse(calls[0].body).sha256.length, 64);
  assert.ok(calls[1].body instanceof FormData);
  assert.equal(calls[2].method, 'PUT');
  assert.equal(calls[3].method, 'DELETE');
  assert.equal(calls[3].url, 'https://api.lenza.com.br/v1/envelopes/k3Jd/payment');
  assert.equal(calls[4].url, 'https://api.lenza.com.br/v1/terms');
  assert.equal(calls[5].url, 'https://api.lenza.com.br/v1/terms/trm_1/acceptances');
  assert.equal(calls[5].headers['Idempotency-Key'], 'aceite-1042');
  assert.equal(calls[6].url, 'https://api.lenza.com.br/v1/terms/trm_1/acceptances?external_id=cliente-1042');
  assert.equal(calls[7].url, 'https://api.lenza.com.br/v1/term_acceptances/acc_9/receipt');
});

test('every operation in operations.json exists on the client', () => {
  const ops = JSON.parse(readFileSync(new URL('../operations.json', import.meta.url), 'utf8')).operations;
  const lenza = new Lenza(KEY, { fetch: async () => new Response('{}') });
  for (const [op, method] of Object.entries(ops)) {
    const target = method.split('.').reduce((o, k) => o?.[k], lenza);
    assert.equal(typeof target, 'function', `${op} → lenza.${method}`);
  }
});

test('CommonJS build works too', () => {
  const require = createRequire(import.meta.url);
  const cjs = require('../dist/cjs/index.js');
  assert.equal(typeof cjs.Lenza, 'function');
  assert.equal(typeof cjs.verifyWebhook, 'function');
});
