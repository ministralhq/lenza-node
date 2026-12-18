import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { verifyWebhook, signWebhook, WebhookSignatureError, Lenza } from '../dist/esm/index.js';

const SECRET = 'whsec_' + 'b'.repeat(40);
const body = JSON.stringify({ id: 'evt_123', type: 'envelope.completed', livemode: false, data: { object: { id: 'k3Jd' } } });
const now = 1_766_000_000;
const header = (t = now, secret = SECRET, payload = body) => `t=${t},v1=${createHmac('sha256', secret).update(`${t}.${payload}`).digest('hex')}`;

test('accepts a good signature and returns the event', () => {
  const event = verifyWebhook(body, header(), SECRET, { now });
  assert.equal(event.type, 'envelope.completed');
});

test('accepts the raw body as a Buffer', () => {
  assert.equal(verifyWebhook(Buffer.from(body), header(), SECRET, { now }).id, 'evt_123');
});

test('signWebhook produces the same header', () => {
  assert.equal(signWebhook(body, SECRET, now), header());
});

test('accepts either v1 during a secret rotation', () => {
  const old = header(now, 'whsec_old');
  const fresh = header(now, SECRET).split(',')[1];
  assert.ok(verifyWebhook(body, `${old},${fresh}`, SECRET, { now }));
});

test('rejects a changed body, a wrong secret, an old timestamp and a missing header', () => {
  assert.throws(() => verifyWebhook(body + ' ', header(), SECRET, { now }), WebhookSignatureError);
  assert.throws(() => verifyWebhook(body, header(), 'whsec_other', { now }), WebhookSignatureError);
  assert.throws(() => verifyWebhook(body, header(now - 301), SECRET, { now }), WebhookSignatureError);
  assert.throws(() => verifyWebhook(body, undefined, SECRET, { now }), WebhookSignatureError);
  assert.throws(() => verifyWebhook(body, 'garbage', SECRET, { now }), WebhookSignatureError);
});

test('toleranceSeconds: 0 skips the clock check', () => {
  assert.ok(verifyWebhook(body, header(now - 9999), SECRET, { now, toleranceSeconds: 0 }));
});

test('also available as lenza.webhooks.verify', () => {
  const lenza = new Lenza('lz_test_x', { fetch: async () => new Response('{}') });
  assert.equal(lenza.webhooks.verify(body, header(), SECRET, { now }).id, 'evt_123');
});
