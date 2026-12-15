import { Body, Controller, Get, HttpCode, Inject, Post, Req, Res } from '@nestjs/common';
import { loginInput, type Account, type LoginInput } from '@obdeck/contracts';
import type { CookieOptions, Request, Response } from 'express';
import { LimitAttempts } from '../common/limits';
import { ZodPipe } from '../common/zod-pipe';
import { CONFIG, type Config } from '../config';
import { AccountService, type NewSession, type Session } from './account.service';
import { cookieName, CurrentSession, Public, readToken } from './auth.guard';

@Controller('auth')
export class AuthController {
  readonly #accounts: AccountService;
  readonly #config: Config;

  constructor(accounts: AccountService, @Inject(CONFIG) config: Config) {
    this.#accounts = accounts;
    this.#config = config;
  }

  @Public()
  @LimitAttempts()
  @Post('login')
  @HttpCode(200)
  async login(
    @Body(new ZodPipe(loginInput)) input: LoginInput,
    @Res({ passthrough: true }) response: Response,
  ): Promise<Account> {
    return this.#setCookie(response, await this.#accounts.login(input));
  }

  @Public()
  @LimitAttempts()
  @Post('demo')
  async demo(@Res({ passthrough: true }) response: Response): Promise<Account> {
    return this.#setCookie(response, await this.#accounts.openDemo());
  }

  @Public()
  @Post('logout')
  @HttpCode(204)
  async logout(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    const token = readToken(request, this.#config);
    if (token) await this.#accounts.closeSession(token);
    response.clearCookie(cookieName(this.#config), this.#cookieOptions());
  }

  @Get('me')
  me(@CurrentSession() session: Session): Account {
    return session.account;
  }

  #setCookie(response: Response, { token, expiresAt, account }: NewSession): Account {
    response.cookie(cookieName(this.#config), token, {
      ...this.#cookieOptions(),
      expires: expiresAt,
    });
    return account;
  }

  #cookieOptions(): CookieOptions {
    return {
      httpOnly: true,
      sameSite: 'lax',
      secure: this.#config.production,
      path: '/',
    };
  }
}
