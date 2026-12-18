/** Every error the SDK throws for an answer of the API. `message` is in Portuguese, ready to show to a person. */
export class LenzaError extends Error {
  /** HTTP status (0 when the request never got an answer). */
  readonly status: number;
  /** Stable name of the error (`missing_scope`, `rate_limited`...). Some errors (422, 500) have none. */
  readonly code: string | undefined;
  /** Validation messages by field, on 422. */
  readonly errors: Record<string, string[]> | undefined;
  /** `X-Request-Id` of the call: send it to support. */
  readonly requestId: string | undefined;
  readonly headers: Headers | undefined;
  /** The whole decoded body of the error. */
  readonly body: unknown;

  constructor(message: string, init: { status?: number; code?: string; errors?: Record<string, string[]>; requestId?: string; headers?: Headers; body?: unknown; cause?: unknown } = {}) {
    super(message);
    this.name = new.target.name;
    this.status = init.status ?? 0;
    this.code = init.code;
    this.errors = init.errors;
    this.requestId = init.requestId;
    this.headers = init.headers;
    this.body = init.body;
    if (init.cause !== undefined) (this as { cause?: unknown }).cause = init.cause;
  }
}

/** 401: missing, revoked or expired key, or its person no longer administers the company. */
export class AuthenticationError extends LenzaError {}
/** 403: missing scope or permission, IP not allowed, plan without the feature, plan limit, test key writing. */
export class PermissionError extends LenzaError {}
/** 404: not found (or a test record asked with a live key, and the other way round). */
export class NotFoundError extends LenzaError {}
/** 409: the state of the record does not allow it, or an Idempotency-Key conflict. */
export class ConflictError extends LenzaError {}
/** 422: some field did not pass validation; see `errors`. */
export class ValidationError extends LenzaError {
  /** The messages of one field, or an empty list. */
  field(name: string): string[] {
    return this.errors?.[name] ?? [];
  }
}
/** 429: too many calls; wait `retryAfter` seconds. */
export class RateLimitError extends LenzaError {
  get retryAfter(): number | undefined {
    const value = Number(this.headers?.get('retry-after'));
    return Number.isFinite(value) && value > 0 ? value : undefined;
  }
}
/** 5xx: a problem on our side. Safe to retry with the same Idempotency-Key. */
export class ServerError extends LenzaError {}
/** The request did not get an answer: network down, DNS, or the timeout. */
export class ConnectionError extends LenzaError {}
/** A webhook delivery whose signature (or timestamp) does not check out. */
export class WebhookSignatureError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'WebhookSignatureError';
  }
}

export function errorFor(status: number, message: string, init: ConstructorParameters<typeof LenzaError>[1]): LenzaError {
  const args = { status, ...init };
  if (status === 401) return new AuthenticationError(message, args);
  if (status === 403) return new PermissionError(message, args);
  if (status === 404) return new NotFoundError(message, args);
  if (status === 409) return new ConflictError(message, args);
  if (status === 422) return new ValidationError(message, args);
  if (status === 429) return new RateLimitError(message, args);
  if (status >= 500) return new ServerError(message, args);
  return new LenzaError(message, args);
}
