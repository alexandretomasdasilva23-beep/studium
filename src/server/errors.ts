/** NotFound é usado também para "sem acesso": não revela a existência de recursos de outros tenants/utilizadores. */
export class NotFoundError extends Error { constructor(msg = "not_found") { super(msg); this.name = "NotFoundError"; } }
export class ForbiddenError extends Error { constructor(msg = "forbidden") { super(msg); this.name = "ForbiddenError"; } }
export class ValidationError extends Error {
  constructor(public code: string, public field?: string) { super(code); this.name = "ValidationError"; }
}
export class RateLimitError extends Error { constructor(public retryAfterSec: number) { super("rate_limited"); this.name = "RateLimitError"; } }
