import { expect, it } from 'vitest';
import { matchProfile, type ServiceInfo } from './profiles';

const uuid = (short: string) => `0000${short}-0000-1000-8000-00805f9b34fb`;

const service = (
  id: string,
  characteristics: readonly (readonly [string, readonly string[]])[],
): ServiceInfo => ({
  uuid: uuid(id),
  characteristics: characteristics.map(([short, properties]) => ({
    uuid: uuid(short),
    properties,
  })),
});

it('matches a profile with separate channels', () => {
  const services = [
    service('18f0', [
      ['2af0', ['notify']],
      ['2af1', ['writeWithoutResponse']],
    ]),
  ];
  expect(matchProfile(services)?.name).toBe('18F0');
});

it('matches a profile with one shared channel', () => {
  expect(matchProfile([service('ffe0', [['ffe1', ['notify', 'write']]])])?.name).toBe(
    'FFE0',
  );
});

it('rejects a channel that cannot be written', () => {
  const services = [
    service('fff0', [
      ['fff1', ['notify']],
      ['fff2', ['read']],
    ]),
  ];
  expect(matchProfile(services)).toBeUndefined();
});

it('rejects unknown services', () => {
  expect(
    matchProfile([service('abcd', [['abce', ['notify', 'write']]])]),
  ).toBeUndefined();
});
