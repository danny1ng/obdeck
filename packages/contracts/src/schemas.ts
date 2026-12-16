import * as z from 'zod';

// The web app runs under a CSP without eval. The interpreter works everywhere and parses
// the same, so the schemas never compile code with `new Function`.
z.config({ jitless: true });

const text = (max: number) => z.string().trim().max(max);
const optionalText = (max: number) =>
  text(max)
    .nullable()
    .default(null)
    .meta({ description: `Up to ${max} characters or null` });

/** Normalized first, so surrounding spaces do not make an address invalid. */
const email = z.string().trim().toLowerCase().pipe(z.email().max(254));

export const id = z.uuid();
const timestamp = z.iso.datetime();

export const pageQuery = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

export const pageOf = <Item extends z.ZodType>(item: Item) =>
  z.object({ items: z.array(item), total: z.int() });

/* Sign-in */

export const loginInput = z.object({
  email,
  password: z.string().min(1).max(200),
});

export const account = z.object({
  workshop: z.object({
    id,
    name: z.string(),
    /** Set for demo workshops only. */
    expiresAt: timestamp.nullable(),
  }),
  user: z.object({ email: z.string() }).nullable(),
});

/* Customers */

export const customerInput = z.object({
  name: text(200).min(1),
  phone: optionalText(50),
  email: email.nullable().default(null),
  note: optionalText(5_000),
});

export const customer = customerInput.extend({ id, createdAt: timestamp });

export const customerQuery = pageQuery.extend({
  search: text(200).optional().meta({ description: 'Part of the name, phone or e-mail' }),
});

/* Vehicles */

/** Seventeen characters without I, O and Q, as defined by ISO 3779. */
export const vin = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-HJ-NPR-Z0-9]{17}$/, 'A VIN has 17 characters and no I, O or Q');

export const vehicleInput = z.object({
  customerId: id,
  vin: vin.nullable().default(null),
  plate: optionalText(20),
  make: text(100).min(1),
  model: optionalText(100),
  year: z.int().min(1950).max(2100).nullable().default(null),
  engine: optionalText(100),
});

/** A new vehicle belongs to a known customer or brings a new one along. */
export const newVehicleInput = vehicleInput
  .extend({ customerId: id.optional(), customer: customerInput.optional() })
  .refine(
    ({ customerId, customer }) => (customerId === undefined) !== (customer === undefined),
    { path: ['customerId'], message: 'Give either customerId or customer' },
  );

export const vehicle = vehicleInput.extend({
  id,
  customerName: z.string(),
  createdAt: timestamp,
});

export const vehicleQuery = pageQuery.extend({
  customerId: id.optional(),
  vin: vin.optional(),
  search: text(200)
    .optional()
    .meta({ description: 'Part of the plate, VIN, make, model or customer name' }),
});

/* Inspections */

export const measurement = z.object({
  signal: z.enum([
    /** Voltage with the engine off. */
    'battery',
    /** Voltage while the engine runs. */
    'alternator',
    'coolant',
    'rpm',
    'load',
    'map',
    'maf',
    'stft1',
    'ltft1',
    'speed',
    /** Lowest voltage while the engine started. */
    'cranking',
    /** Voltage while the engine runs and lights, heater and blower are on. */
    'alternatorLoaded',
  ]),
  value: z
    .number()
    .min(-1_000)
    .max(100_000)
    .meta({ description: 'In V, °C, rpm, %, kPa or g/s, depending on the signal' }),
  takenAt: timestamp,
  source: z.enum(['adapter', 'emulator', 'imported']),
});

const measurements = z
  .array(measurement)
  .refine((items) => new Set(items.map(({ signal }) => signal)).size === items.length, {
    message: 'Each signal may appear only once',
  })
  .default([]);

const troubleCode = z.string().regex(/^[PCBU][0-3][0-9A-F]{3}$/);
const troubleCodes = z.array(troubleCode).max(200).nullable().meta({
  description: 'Empty if the car reported none, null if it gave no usable answer',
});

/** Everything that was stored in the car at one moment. */
export const diagnosis = z.object({
  readAt: timestamp,
  source: z.enum(['adapter', 'emulator', 'imported']),
  vin: vin.nullable(),
  warningLight: z.boolean().nullable(),
  stored: troubleCodes,
  pending: troubleCodes,
  permanent: troubleCodes,
  freezeFrame: z
    .object({
      code: troubleCode,
      values: z
        .array(
          z.object({
            signal: z.enum([
              'rpm',
              'speed',
              'load',
              'throttle',
              'map',
              'maf',
              'stft1',
              'ltft1',
              'coolant',
            ]),
            value: z.number().min(-1_000).max(100_000),
          }),
        )
        .max(20),
    })
    .nullable(),
  monitors: z
    .array(z.object({ id: z.string().max(50), complete: z.boolean() }))
    .max(30)
    .meta({ description: 'Self-tests the car supports. Clearing codes resets them' }),
  distanceSinceClearedKm: z.int().min(0).max(65_535).nullable(),
});

export const inspectionContent = z.object({
  vehicleId: id,
  status: z.enum(['draft', 'completed']),
  startedAt: timestamp,
  mileageKm: z.int().min(0).max(5_000_000).nullable().default(null),
  complaint: optionalText(5_000),
  conclusion: optionalText(10_000),
  measurements,
  diagnosis: diagnosis.nullable().default(null),
});

export const inspectionInput = inspectionContent.extend({
  baseRevision: z
    .int()
    .min(0)
    .meta({ description: 'Revision the changes are based on, 0 for a new inspection' }),
});

export const inspection = inspectionContent.extend({
  id,
  revision: z.int().min(1),
  updatedAt: timestamp,
});

/** List entry, with what is needed to recognize the car. */
export const inspectionSummary = inspection.extend({
  vehicle: vehicle.pick({ make: true, model: true, plate: true }),
  customerName: z.string(),
});

export const inspectionQuery = pageQuery.extend({ vehicleId: id.optional() });

/* Reports */

export const reportLanguage = z.enum(['de', 'en', 'ru']);

export const reportRequest = z.object({
  language: reportLanguage.default('de'),
});

export const reportStatus = z.enum([
  'none',
  'queued',
  'running',
  'ready',
  'outdated',
  'failed',
]);

export const reportState = z.object({
  status: reportStatus,
  language: reportLanguage.nullable(),
  updatedAt: timestamp.nullable(),
  /** Active share link, if there is one. Its token cannot be shown again. */
  share: z.object({ expiresAt: timestamp }).nullable(),
});

export const shareRequest = z.object({
  days: z.union([z.literal(7), z.literal(30), z.literal(365)]).default(30),
});

export const shareLink = z.object({
  url: z.string(),
  expiresAt: timestamp,
});

/** A PDF is binary. This describes it for the API documentation only. */
export const pdfDocument = z.string().meta({
  description: 'PDF document',
  contentMediaType: 'application/pdf',
});

export const htmlDocument = z.string().meta({
  description: 'Self-contained HTML page',
  contentMediaType: 'text/html',
});

/* Errors */

export const problem = z.object({
  title: z.string(),
  status: z.int(),
  code: z.enum([
    'invalid_request',
    'invalid_credentials',
    'not_signed_in',
    'foreign_origin',
    'not_found',
    'vin_taken',
    'unknown_reference',
    'outdated_revision',
    'not_ready',
    'simulated_data',
    'too_many_requests',
    'http_error',
    'internal_error',
  ]),
  /** Only for `invalid_request`. */
  issues: z.array(z.object({ path: z.string(), message: z.string() })).optional(),
  /** Only for `outdated_revision`: the stored version. */
  current: inspection.optional(),
});

export type LoginInput = z.output<typeof loginInput>;
export type Account = z.output<typeof account>;
export type PageQuery = z.output<typeof pageQuery>;
export interface Page<Item> {
  readonly items: Item[];
  readonly total: number;
}
export type CustomerInput = z.output<typeof customerInput>;
export type Customer = z.output<typeof customer>;
export type CustomerQuery = z.output<typeof customerQuery>;
export type VehicleInput = z.output<typeof vehicleInput>;
export type NewVehicleInput = z.output<typeof newVehicleInput>;
export type Vehicle = z.output<typeof vehicle>;
export type VehicleQuery = z.output<typeof vehicleQuery>;
export type Measurement = z.output<typeof measurement>;
export type Diagnosis = z.output<typeof diagnosis>;
export type InspectionContent = z.output<typeof inspectionContent>;
export type InspectionInput = z.output<typeof inspectionInput>;
export type Inspection = z.output<typeof inspection>;
export type InspectionSummary = z.output<typeof inspectionSummary>;
export type InspectionQuery = z.output<typeof inspectionQuery>;
export type ReportLanguage = z.output<typeof reportLanguage>;
export type ReportRequest = z.output<typeof reportRequest>;
export type ReportStatus = z.output<typeof reportStatus>;
export type ReportState = z.output<typeof reportState>;
export type ShareRequest = z.output<typeof shareRequest>;
export type ShareLink = z.output<typeof shareLink>;
export type Problem = z.output<typeof problem>;
export type ProblemCode = Problem['code'];
