export class SearloError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SearloError";
  }
}

export class SearloAPIError extends SearloError {
  statusCode?: number;
  retryable: boolean;
  errorCode?: string;

  constructor(
    message: string,
    opts: { statusCode?: number; retryable?: boolean; errorCode?: string } = {}
  ) {
    super(message);
    this.name = "SearloAPIError";
    this.statusCode = opts.statusCode;
    this.retryable = opts.retryable ?? false;
    this.errorCode = opts.errorCode;
  }
}

export class SearloAuthError extends SearloAPIError {
  constructor(message = "Invalid or missing API key.") {
    super(message, { statusCode: 401 });
    this.name = "SearloAuthError";
  }
}

export class SearloInsufficientCreditsError extends SearloAPIError {
  constructor(message = "Insufficient credits.") {
    super(message, { statusCode: 402 });
    this.name = "SearloInsufficientCreditsError";
  }
}

export class SearloRateLimitError extends SearloAPIError {
  constructor(message = "Rate limit exceeded. Slow down or upgrade your plan.") {
    super(message, { statusCode: 429, retryable: true });
    this.name = "SearloRateLimitError";
  }
}
