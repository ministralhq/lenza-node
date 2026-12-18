import { createHmac, timingSafeEqual } from 'node:crypto';
import { WebhookSignatureError } from './errors.js';
import type { Event } from './types.gen.js';

export interface VerifyOptions {
  /** Largest difference, in seconds, between the delivery's timestamp and now. Default 300 (5 minutes). */
  toleranceSeconds?: number;
  /** "Now" in Unix seconds (tests). */
  now?: number;
}

function parseHeader(header: string): { timestamp: number; signatures: string[] } {
  let timestamp = NaN;
  const signatures: string[] = [];
  for (const part of header.split(',')) {
    const at = part.indexOf('=');
    if (at < 0) continue;
    const key = part.slice(0, at).trim();
    const value = part.slice(at + 1).trim();
    if (key === 't') timestamp = Number(value);
    else if (key === 'v1' && value) signatures.push(value);
  }
  return { timestamp, signatures };
}

function toText(payload: string | Uint8Array): string {
  return typeof payload === 'string' ? payload : new TextDecoder().decode(payload);
}

/** The `Lenza-Signature` header for a body: `t=<unix>,v1=<hex HMAC-SHA256 of "t.body">`. Useful in tests. */
export function signWebhook(payload: string | Uint8Array, secret: string, timestamp = Math.floor(Date.now() / 1000)): string {
  const mac = createHmac('sha256', secret).update(`${timestamp}.${toText(payload)}`).digest('hex');
  return `t=${timestamp},v1=${mac}`;
}

/**
 * Checks a webhook delivery and returns the event. Pass the RAW body (the exact bytes that arrived), the
 * `Lenza-Signature` header and the endpoint's secret (whsec_…). Throws WebhookSignatureError when it does not check
 * out. During a secret rotation the header carries two v1 values; either one is accepted.
 */
export function verifyWebhook<T = Event>(payload: string | Uint8Array, header: string | null | undefined, secret: string, options: VerifyOptions = {}): T {
  if (!header) throw new WebhookSignatureError('Cabeçalho Lenza-Signature ausente.');
  if (!secret) throw new WebhookSignatureError('Informe o segredo do endereço (whsec_…).');
  const { timestamp, signatures } = parseHeader(header);
  if (!Number.isFinite(timestamp) || signatures.length === 0) throw new WebhookSignatureError('Cabeçalho Lenza-Signature em formato inválido.');

  const tolerance = options.toleranceSeconds ?? 300;
  const now = options.now ?? Math.floor(Date.now() / 1000);
  if (tolerance > 0 && Math.abs(now - timestamp) > tolerance) throw new WebhookSignatureError('Horário da entrega fora da tolerância.');

  const body = toText(payload);
  const expected = Buffer.from(createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex'));
  const ok = signatures.some((s) => {
    const given = Buffer.from(s);
    return given.length === expected.length && timingSafeEqual(given, expected);
  });
  if (!ok) throw new WebhookSignatureError('Assinatura não confere.');

  try {
    return JSON.parse(body) as T;
  } catch {
    throw new WebhookSignatureError('Corpo da entrega não é JSON.');
  }
}
