export class SearloError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SearloError";
  }
}

/** What the API said about a failed call (every field is optional: old answers lack some). */
export interface SearloAPIErrorOptions {
  statusCode?: number;
  retryable?: boolean;
  /**
   * The API's machine-readable code: a name such as "VALIDATION_ERROR", or a
   * number for the rate-limit 429s (4201-4208).
   */
  code?: string | number;
  /** The name of a numeric code (4203 -> "CONCURRENCY_LIMIT"). */
  codeName?: string;
  /** The finer reason, when the API sends one (e.g. "invalid_api_key"). */
  errorCode?: string;
  /** Quote this to support, or paste it into the dashboard's Activity search. */
  requestId?: string;
  /** Seconds to wait before retrying (Retry-After header or retryAfterSec). */
  retryAfter?: number;
  /** The full JSON body the API answered. */
  body?: unknown;
}

export class SearloAPIError extends SearloError {
  statusCode?: number;
  retryable: boolean;
  code?: string | number;
  codeName?: string;
  errorCode?: string;
  requestId?: string;
  retryAfter?: number;
  body?: unknown;

  constructor(message: string, opts: SearloAPIErrorOptions = {}) {
    super(message);
    this.name = "SearloAPIError";
    this.statusCode = opts.statusCode;
    this.retryable = opts.retryable ?? false;
    this.code = opts.code;
    this.codeName = opts.codeName;
    this.errorCode = opts.errorCode;
    this.requestId = opts.requestId;
    this.retryAfter = opts.retryAfter;
    this.body = opts.body;
  }
}

export class SearloAuthError extends SearloAPIError {
  constructor(message = "Invalid or missing API key.", opts: SearloAPIErrorOptions = {}) {
    super(message, { ...opts, statusCode: 401 });
    this.name = "SearloAuthError";
  }
}

export class SearloInsufficientCreditsError extends SearloAPIError {
  constructor(message = "Insufficient credits.", opts: SearloAPIErrorOptions = {}) {
    super(message, { ...opts, statusCode: 402 });
    this.name = "SearloInsufficientCreditsError";
  }
}

export class SearloRateLimitError extends SearloAPIError {
  constructor(message = "Rate limit exceeded. Retry after the Retry-After seconds.", opts: SearloAPIErrorOptions = {}) {
    super(message, { retryable: true, ...opts, statusCode: 429 });
    this.name = "SearloRateLimitError";
  }
}
