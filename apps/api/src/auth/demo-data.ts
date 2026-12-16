import type { Diagnosis, Measurement } from '@obdeck/contracts';
import type { Transaction } from '../db/database';
import { customers, inspections, vehicles } from '../db/schema';

const daysAgo = (days: number) => new Date(Date.now() - days * 24 * 3_600_000);

type Values = Partial<Record<Measurement['signal'], number>>;

const simulate = (takenAt: Date, values: Values): Measurement[] =>
  Object.entries(values).map(([signal, value]) => ({
    signal: signal as Measurement['signal'],
    value,
    takenAt: takenAt.toISOString(),
    source: 'emulator',
  }));

const MISFIRE: Omit<Diagnosis, 'readAt'> = {
  source: 'emulator',
  vin: 'DEM00000000000002',
  warningLight: true,
  stored: ['P0301'],
  pending: ['P0301', 'P0171'],
  permanent: ['P0301'],
  freezeFrame: {
    code: 'P0301',
    values: [
      { signal: 'rpm', value: 1_450 },
      { signal: 'speed', value: 32 },
      { signal: 'load', value: 58 },
      { signal: 'coolant', value: 82 },
      { signal: 'ltft1', value: 10.9 },
    ],
  },
  monitors: [
    { id: 'misfire', complete: true },
    { id: 'fuelSystem', complete: true },
    { id: 'components', complete: true },
    { id: 'catalyst', complete: false },
    { id: 'evaporativeSystem', complete: true },
    { id: 'oxygenSensor', complete: true },
    { id: 'oxygenSensorHeater', complete: true },
  ],
  distanceSinceClearedKm: 63,
};

/**
 * Fictional records. Phone numbers come from the range that the German regulator
 * reserves for films, the VINs are not valid for any manufacturer.
 */
const DEMO = [
  {
    customer: {
      name: 'Anna Beispiel',
      phone: '030 23125 014',
      email: 'anna@example.com',
    },
    vehicle: {
      make: 'VW',
      model: 'Golf VII',
      year: 2015,
      plate: 'B-XX 123',
      engine: '1.4 TSI CZCA',
    },
    inspections: [
      {
        startedAt: daysAgo(213),
        mileageKm: 116_900,
        complaint: 'Check before buying the car',
        conclusion: 'No faults found.',
        values: { battery: 12.7, alternator: 14.3, coolant: 91, ltft1: 1.6 },
      },
      {
        startedAt: daysAgo(94),
        mileageKm: 121_300,
        complaint: 'Annual check before a long trip',
        diagnosis: undefined,
        conclusion: 'No faults found. Battery at 12.6 V with the engine off.',
        values: { battery: 12.6, alternator: 14.2, coolant: 89, ltft1: 2.3 },
      },
      {
        startedAt: daysAgo(2),
        mileageKm: 125_840,
        complaint: 'Engine starts slowly in the morning',
        conclusion:
          'Battery at 12.2 V, alternator charges with 14.2 V. Test the battery.',
        diagnosis: undefined,
        values: {
          battery: 12.2,
          cranking: 9.1,
          alternator: 14.2,
          alternatorLoaded: 13.8,
          coolant: 88,
        },
      },
    ],
  },
  {
    customer: { name: 'Bernd Muster', phone: '030 23125 027', email: null },
    vehicle: {
      make: 'Opel',
      model: 'Astra K',
      year: 2017,
      plate: 'P-YY 456',
      engine: '1.6 CDTI B16DTH',
    },
    inspections: [
      {
        startedAt: daysAgo(9),
        mileageKm: 88_410,
        complaint: 'Engine warning light is on',
        conclusion: null,
        values: {},
        diagnosis: MISFIRE,
      },
    ],
  },
  {
    customer: { name: 'Clara Probe', phone: null, email: 'clara@example.com' },
    vehicle: {
      make: 'Skoda',
      model: 'Octavia III',
      year: 2019,
      plate: 'HVL-Z 789',
      engine: '1.5 TSI DADA',
    },
    inspections: [],
  },
];

export async function insertDemoData(tx: Transaction, workshopId: string): Promise<void> {
  for (const [index, demo] of DEMO.entries()) {
    const [customer] = await tx
      .insert(customers)
      .values({ workshopId, ...demo.customer })
      .returning({ id: customers.id });
    const [vehicle] = await tx
      .insert(vehicles)
      .values({
        workshopId,
        customerId: customer!.id,
        vin: `DEM0000000000000${index + 1}`,
        ...demo.vehicle,
      })
      .returning({ id: vehicles.id });
    if (demo.inspections.length === 0) continue;
    await tx.insert(inspections).values(
      demo.inspections.map(({ values, diagnosis, ...inspection }) => ({
        id: crypto.randomUUID(),
        workshopId,
        vehicleId: vehicle!.id,
        status: inspection.conclusion ? ('completed' as const) : ('draft' as const),
        revision: 1,
        updatedAt: inspection.startedAt,
        measurements: simulate(inspection.startedAt, values),
        diagnosis: diagnosis && {
          ...diagnosis,
          readAt: inspection.startedAt.toISOString(),
        },
        ...inspection,
      })),
    );
  }
}
