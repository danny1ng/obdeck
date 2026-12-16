import { describe, expect, it } from 'vitest';
import {
  customerInput,
  inspectionContent,
  loginInput,
  newVehicleInput,
  vin,
} from './schemas';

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

describe('newVehicleInput', () => {
  const customerId = '019b0000-0000-7000-8000-000000000000';
  const customer = { name: 'Anna' };

  it.each([
    [{ customerId }, true],
    [{ customer }, true],
    [{}, false],
    [{ customerId, customer }, false],
  ])('takes a known or a new customer: %j', (owner, valid) => {
    expect(newVehicleInput.safeParse({ make: 'VW', ...owner }).success).toBe(valid);
  });
});

describe('measurements', () => {
  const content = {
    vehicleId: '019b0000-0000-7000-8000-000000000000',
    status: 'draft',
    startedAt: '2026-12-16T10:00:00.000Z',
  };
  const battery = {
    signal: 'battery',
    value: 12.5,
    takenAt: '2026-12-16T10:05:00.000Z',
    source: 'adapter',
  };

  it('are empty by default', () => {
    expect(inspectionContent.parse(content).measurements).toEqual([]);
  });

  it('hold each signal once', () => {
    const valid = (measurements: object[]) =>
      inspectionContent.safeParse({ ...content, measurements }).success;
    expect(valid([battery, { ...battery, signal: 'alternator' }])).toBe(true);
    expect(valid([battery, battery])).toBe(false);
  });
});
