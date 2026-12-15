import { DrizzleQueryError } from 'drizzle-orm';

/** Text for the log: all causes, but no query parameters, which may be customer data. */
export function describeError(error: unknown): string {
  if (!(error instanceof Error)) return String(error);
  const text =
    error instanceof DrizzleQueryError
      ? `Failed query: ${error.query}`
      : (error.stack ?? error.message);
  return error.cause === undefined
    ? text
    : `${text}\nCaused by: ${describeError(error.cause)}`;
}
