import { Injectable } from '@nestjs/common';
import type { Account, LoginInput } from '@obdeck/contracts';
import { and, eq, gt, isNull, lt, or } from 'drizzle-orm';
import { createHash, randomBytes } from 'node:crypto';
import { ProblemException } from '../common/problem';
import { Database } from '../db/database';
import { sessions, users, workshops } from '../db/schema';
import { insertDemoData } from './demo-data';
import { hashPassword, verifyPassword } from './password';

const HOUR_MS = 3_600_000;
const SESSION_MS = 14 * 24 * HOUR_MS;
const DEMO_MS = 24 * HOUR_MS;

export interface NewSession {
  readonly token: string;
  readonly expiresAt: Date;
  readonly account: Account;
}

export interface Session {
  readonly workshopId: string;
  readonly account: Account;
}

/** The token is random, so a fast hash is enough. A leaked table does not grant access. */
const hashToken = (token: string) =>
  createHash('sha256').update(token).digest('base64url');

@Injectable()
export class AccountService {
  readonly #database: Database;
  /** Compared when the e-mail is unknown, so both cases take the same time. */
  readonly #decoy = hashPassword(randomBytes(16).toString('hex'));

  constructor(database: Database) {
    this.#database = database;
  }

  async login({ email, password }: LoginInput): Promise<NewSession> {
    const [user] = await this.#database.accounts
      .select()
      .from(users)
      .where(eq(users.email, email));
    const matches = await verifyPassword(
      password,
      user?.passwordHash ?? (await this.#decoy),
    );
    if (!user || !matches) throw new ProblemException('invalid_credentials');
    return this.#openSession(user.workshopId, user.id, new Date(Date.now() + SESSION_MS));
  }

  async openDemo(): Promise<NewSession> {
    const expiresAt = new Date(Date.now() + DEMO_MS);
    const [workshop] = await this.#database.accounts
      .insert(workshops)
      .values({ name: 'Demo', expiresAt })
      .returning({ id: workshops.id });
    const { id } = workshop!;
    await this.#database.forWorkshop(id, (tx) => insertDemoData(tx, id));
    return this.#openSession(id, null, expiresAt);
  }

  async findSession(token: string): Promise<Session | undefined> {
    const now = new Date();
    const [row] = await this.#database.accounts
      .select({ workshop: workshops, email: users.email })
      .from(sessions)
      .innerJoin(workshops, eq(workshops.id, sessions.workshopId))
      .leftJoin(users, eq(users.id, sessions.userId))
      .where(
        and(
          eq(sessions.tokenHash, hashToken(token)),
          gt(sessions.expiresAt, now),
          or(isNull(workshops.expiresAt), gt(workshops.expiresAt, now)),
        ),
      );
    if (!row) return undefined;
    const { id, name, expiresAt } = row.workshop;
    return {
      workshopId: id,
      account: {
        workshop: { id, name, expiresAt: expiresAt?.toISOString() ?? null },
        user: row.email === null ? null : { email: row.email },
      },
    };
  }

  async closeSession(token: string): Promise<void> {
    await this.#database.accounts
      .delete(sessions)
      .where(eq(sessions.tokenHash, hashToken(token)));
  }

  async createUser(input: LoginInput & { readonly workshop: string }): Promise<void> {
    const passwordHash = await hashPassword(input.password);
    await this.#database.accounts.transaction(async (tx) => {
      const [workshop] = await tx
        .insert(workshops)
        .values({ name: input.workshop })
        .returning({ id: workshops.id });
      await tx
        .insert(users)
        .values({ workshopId: workshop!.id, email: input.email, passwordHash });
    });
  }

  /** Deletes expired sessions and demo workshops with all their records. */
  async deleteExpired(): Promise<{
    readonly workshops: number;
    readonly sessions: number;
  }> {
    const now = new Date();
    const removed = await this.#database.accounts
      .delete(workshops)
      .where(lt(workshops.expiresAt, now));
    const closed = await this.#database.accounts
      .delete(sessions)
      .where(lt(sessions.expiresAt, now));
    return { workshops: removed.rowCount ?? 0, sessions: closed.rowCount ?? 0 };
  }

  async #openSession(
    workshopId: string,
    userId: string | null,
    expiresAt: Date,
  ): Promise<NewSession> {
    const token = randomBytes(32).toString('base64url');
    await this.#database.accounts
      .insert(sessions)
      .values({ tokenHash: hashToken(token), workshopId, userId, expiresAt });
    const session = await this.findSession(token);
    if (!session) throw new Error('New session not found');
    return { token, expiresAt, account: session.account };
  }
}
