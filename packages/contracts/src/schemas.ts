import { z } from 'zod';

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
});

export const vehicle = vehicleInput.extend({ id, createdAt: timestamp });

export const vehicleQuery = pageQuery.extend({
  customerId: id.optional(),
  vin: vin.optional(),
});

/* Inspections */

export const inspectionContent = z.object({
  vehicleId: id,
  status: z.enum(['draft', 'completed']),
  startedAt: timestamp,
  mileageKm: z.int().min(0).max(5_000_000).nullable().default(null),
  complaint: optionalText(5_000),
  conclusion: optionalText(10_000),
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

export const inspectionQuery = pageQuery.extend({ vehicleId: id.optional() });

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
export type Vehicle = z.output<typeof vehicle>;
export type VehicleQuery = z.output<typeof vehicleQuery>;
export type InspectionContent = z.output<typeof inspectionContent>;
export type InspectionInput = z.output<typeof inspectionInput>;
export type Inspection = z.output<typeof inspection>;
export type InspectionQuery = z.output<typeof inspectionQuery>;
export type Problem = z.output<typeof problem>;
export type ProblemCode = Problem['code'];
