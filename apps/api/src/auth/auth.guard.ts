import {
  createParamDecorator,
  Inject,
  Injectable,
  SetMetadata,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { ProblemException } from '../common/problem';
import { CONFIG, type Config } from '../config';
import { AccountService, type Session } from './account.service';

interface RequestWithSession extends Request {
  session?: Session;
}

const PUBLIC = 'public';

/** Opens a route to visitors without a session. */
export const Public = () => SetMetadata(PUBLIC, true);

export const CurrentSession = createParamDecorator(
  (_: unknown, context: ExecutionContext): Session => {
    const { session } = context.switchToHttp().getRequest<RequestWithSession>();
    if (!session) throw new Error('Route without a session');
    return session;
  },
);

/** The prefix makes browsers insist on HTTPS and on this exact host. */
export const cookieName = ({ production }: Config) =>
  production ? '__Host-obdeck' : 'obdeck';

export function readToken(request: Request, config: Config): string | undefined {
  const prefix = `${cookieName(config)}=`;
  return request.headers.cookie
    ?.split(/;\s*/)
    .find((cookie) => cookie.startsWith(prefix))
    ?.slice(prefix.length);
}

@Injectable()
export class AuthGuard implements CanActivate {
  readonly #reflector: Reflector;
  readonly #accounts: AccountService;
  readonly #config: Config;

  constructor(
    reflector: Reflector,
    accounts: AccountService,
    @Inject(CONFIG) config: Config,
  ) {
    this.#reflector = reflector;
    this.#accounts = accounts;
    this.#config = config;
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    if (this.#reflector.getAllAndOverride<boolean>(PUBLIC, targets)) return true;

    const request = context.switchToHttp().getRequest<RequestWithSession>();
    const token = readToken(request, this.#config);
    const session = token ? await this.#accounts.findSession(token) : undefined;
    if (!session) throw new ProblemException('not_signed_in');
    request.session = session;
    return true;
  }
}
