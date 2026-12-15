import { describe, expect, it } from 'vitest';
import { customerInput, loginInput, vin } from './schemas';

describe('vin', () => {
  it('is normalized', () => {
    expect(vin.parse(' wvwzzz1kz6w000001 ')).toBe('WVWZZZ1KZ6W000001');
  });

  it.each(['WVWZZZ1KZ6W00000', 'WVWZZZ1KZ6W00000O', 'WVWZZZ1KZ6W0000011'])(
    'rejects %s',
    (value) => {
      expect(vin.safeParse(value).success).toBe(false);
    },
  );
});

it('fills optional customer fields', () => {
  expect(customerInput.parse({ name: ' Anna ' })).toEqual({
    name: 'Anna',
    phone: null,
    email: null,
    note: null,
  });
});

it('treats e-mail addresses without regard to case and spaces', () => {
  expect(loginInput.parse({ email: ' Me@Example.COM ', password: 'x' }).email).toBe(
    'me@example.com',
  );
});
