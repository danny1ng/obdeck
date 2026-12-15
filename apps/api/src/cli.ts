import { NestFactory } from '@nestjs/core';
import { loginInput } from '@obdeck/contracts';
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { z } from 'zod';
import { AppModule } from './app.module';
import { AccountService } from './auth/account.service';
import { loadConfig } from './config';
import { migrateDatabase } from './db/migrate';
import 'reflect-metadata';

async function withAccounts(
  work: (accounts: AccountService) => Promise<void>,
): Promise<void> {
  const app = await NestFactory.createApplicationContext(
    AppModule.register(loadConfig(process.env)),
    { logger: ['error', 'warn'] },
  );
  try {
    await work(app.get(AccountService));
  } finally {
    await app.close();
  }
}

/** Reads without showing the password. Works with a pipe as well. */
async function askPassword(): Promise<string> {
  process.stderr.write('Password (at least 12 characters): ');
  const silent = new Writable({ write: (_chunk, _encoding, done) => done() });
  const prompt = createInterface({
    input: process.stdin,
    output: silent,
    terminal: true,
  });
  const password = await prompt.question('');
  prompt.close();
  process.stderr.write('\n');
  return password;
}

const newUser = loginInput.extend({
  password: z.string().min(12).max(200),
  workshop: z.string().trim().min(1),
});

const tasks: Record<string, (args: readonly string[]) => Promise<void>> = {
  migrate: async () => {
    const url = process.env['MIGRATION_DATABASE_URL'];
    if (!url) throw new Error('MIGRATION_DATABASE_URL is missing');
    await migrateDatabase(url);
    console.log('Database is up to date');
  },
  cleanup: () =>
    withAccounts(async (accounts) => {
      const removed = await accounts.deleteExpired();
      console.log(`Deleted ${removed.workshops} workshops, ${removed.sessions} sessions`);
    }),
  'create-user': async ([email, workshop]) => {
    const input = newUser.safeParse({ email, workshop, password: await askPassword() });
    if (!input.success) throw new Error(z.prettifyError(input.error));
    await withAccounts((accounts) => accounts.createUser(input.data));
    console.log(`Created ${input.data.email}`);
  },
};

const [name = '', ...args] = process.argv.slice(2);
const task = tasks[name];
if (!task) {
  console.error('Usage: migrate | cleanup | create-user <e-mail> <workshop name>');
  process.exitCode = 1;
} else {
  await task(args).catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
