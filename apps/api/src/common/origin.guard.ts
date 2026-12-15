import {
  Inject,
  Injectable,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import type { Request } from 'express';
import { CONFIG, type Config } from '../config';
import { ProblemException } from './problem';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Protects against cross-site request forgery. Browsers always send `Origin` with
 * requests that change something; tools without a cookie jar do not need protection.
 */
@Injectable()
export class OriginGuard implements CanActivate {
  readonly #webOrigin: string;

  constructor(@Inject(CONFIG) config: Config) {
    this.#webOrigin = config.webOrigin;
  }

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    const origin = request.get('origin');
    if (SAFE_METHODS.has(request.method) || origin === undefined) return true;
    if (origin === this.#webOrigin) return true;
    // Set by the browser only, for example on the documentation page of this API.
    if (request.get('sec-fetch-site') === 'same-origin') return true;
    throw new ProblemException('foreign_origin');
  }
}
