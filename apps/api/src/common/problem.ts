import {
  Catch,
  HttpException,
  Logger,
  type ArgumentsHost,
  type ExceptionFilter,
} from '@nestjs/common';
import type { Problem, ProblemCode } from '@obdeck/contracts';
import type { Response } from 'express';
import { describeError } from './describe-error';

const DEFINITIONS = {
  invalid_request: [400, 'The request is invalid'],
  invalid_credentials: [401, 'E-mail or password is wrong'],
  not_signed_in: [401, 'Sign in first'],
  foreign_origin: [403, 'The request comes from another site'],
  not_found: [404, 'Not found'],
  vin_taken: [409, 'Another vehicle already has this VIN'],
  outdated_revision: [409, 'The record was changed in the meantime'],
  not_ready: [409, 'The report is not ready yet'],
  unknown_reference: [422, 'The linked record does not exist'],
  simulated_data: [422, 'Simulated values belong in demo workshops only'],
  too_many_requests: [429, 'Too many requests, try again later'],
  http_error: [400, 'The request failed'],
  internal_error: [500, 'Something went wrong'],
} as const satisfies Record<ProblemCode, readonly [number, string]>;

export class ProblemException extends HttpException {
  readonly problem: Problem;

  constructor(code: ProblemCode, details: Pick<Problem, 'issues' | 'current'> = {}) {
    const [status, title] = DEFINITIONS[code];
    super(title, status);
    this.problem = { title, status, code, ...details };
  }
}

const CODES_BY_STATUS: Partial<Record<number, ProblemCode>> = {
  400: 'invalid_request',
  404: 'not_found',
  429: 'too_many_requests',
};

function statusOf(error: unknown): number {
  if (error instanceof HttpException) return error.getStatus();
  // Errors of Express middleware, for example malformed JSON.
  if (error instanceof Error && 'status' in error && typeof error.status === 'number') {
    return error.status;
  }
  return 500;
}

function toProblem(error: unknown): Problem {
  if (error instanceof ProblemException) return error.problem;
  const status = statusOf(error);
  if (status === 500) {
    const [, title] = DEFINITIONS.internal_error;
    return { title, status, code: 'internal_error' };
  }
  const code = CODES_BY_STATUS[status] ?? 'http_error';
  return { title: DEFINITIONS[code][1], status, code };
}

/** Answers every error as RFC 9457 problem details. */
@Catch()
export class ProblemFilter implements ExceptionFilter {
  readonly #logger = new Logger(ProblemFilter.name);

  catch(error: unknown, host: ArgumentsHost): void {
    const problem = toProblem(error);
    if (problem.status >= 500) this.#logger.error(describeError(error));
    const response = host.switchToHttp().getResponse<Response>();
    response.status(problem.status).type('application/problem+json').json(problem);
  }
}
