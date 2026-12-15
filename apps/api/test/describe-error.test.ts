import { DrizzleQueryError } from 'drizzle-orm';
import { expect, it } from 'vitest';
import { describeError } from '../src/common/describe-error';

it('names every cause but no query parameters', () => {
  const cause = new Error('permission denied');
  const query = new DrizzleQueryError(
    'select * where email = $1',
    ['anna@example.com'],
    cause,
  );
  const text = describeError(new Error('Not ready', { cause: query }));
  expect(text).toContain('Not ready');
  expect(text).toContain('select * where email = $1');
  expect(text).toContain('permission denied');
  expect(text).not.toContain('anna@example.com');
});
