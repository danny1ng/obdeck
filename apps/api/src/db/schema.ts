import type { Diagnosis, Measurement } from '@obdeck/contracts';
import type { ReportSnapshot } from '../reports/report-model';
import { sql, type SQL } from 'drizzle-orm';
import {
  foreignKey,
  index,
  integer,
  jsonb,
  pgEnum,
  customType,
  pgPolicy,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';

const primaryId = () =>
  uuid()
    .primaryKey()
    .default(sql`uuidv7()`);
const createdAt = () => timestamp({ withTimezone: true }).notNull().defaultNow();

const bytea = customType<{ data: Buffer; notNull: false; default: false }>({
  dataType: () => 'bytea',
});

export const workshops = pgTable('workshops', {
  id: primaryId(),
  name: text().notNull(),
  /** Demo workshops are deleted after this time. */
  expiresAt: timestamp({ withTimezone: true }),
  createdAt: createdAt(),
});

const workshopId = () =>
  uuid()
    .notNull()
    .references(() => workshops.id, { onDelete: 'cascade' });

/** Signing in happens before the workshop is known, so accounts have no row policy. */
export const users = pgTable('users', {
  id: primaryId(),
  workshopId: workshopId(),
  email: text().notNull().unique(),
  passwordHash: text().notNull(),
  createdAt: createdAt(),
});

export const sessions = pgTable(
  'sessions',
  {
    tokenHash: text().primaryKey(),
    workshopId: workshopId(),
    /** Demo sessions have no user. */
    userId: uuid().references(() => users.id, { onDelete: 'cascade' }),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    createdAt: createdAt(),
  },
  (table) => [index().on(table.workshopId), index().on(table.expiresAt)],
);

/** Set per transaction. Without it the comparison is never true and no row is visible. */
const currentWorkshop = sql`nullif(current_setting('app.workshop_id', true), '')::uuid`;

const isolateWorkshop = (column: AnyPgColumn): ReturnType<typeof pgPolicy> => {
  const isCurrent: SQL = sql`${column} = ${currentWorkshop}`;
  return pgPolicy('workshop_isolation', {
    for: 'all',
    using: isCurrent,
    withCheck: isCurrent,
  });
};

export const customers = pgTable(
  'customers',
  {
    id: primaryId(),
    workshopId: workshopId(),
    name: text().notNull(),
    phone: text(),
    email: text(),
    note: text(),
    createdAt: createdAt(),
  },
  (table) => [
    // Target of the composite foreign key below.
    unique().on(table.workshopId, table.id),
    index().on(table.workshopId, table.name),
    isolateWorkshop(table.workshopId),
  ],
);

export const vehicles = pgTable(
  'vehicles',
  {
    id: primaryId(),
    workshopId: workshopId(),
    customerId: uuid().notNull(),
    vin: text(),
    plate: text(),
    make: text().notNull(),
    model: text(),
    year: integer(),
    engine: text(),
    createdAt: createdAt(),
  },
  (table) => [
    // Reference checks ignore row policies, so the workshop is part of the key.
    foreignKey({
      columns: [table.workshopId, table.customerId],
      foreignColumns: [customers.workshopId, customers.id],
    }).onDelete('cascade'),
    unique().on(table.workshopId, table.id),
    unique('vehicles_vin_unique').on(table.workshopId, table.vin),
    index().on(table.workshopId, table.customerId),
    isolateWorkshop(table.workshopId),
  ],
);

export const inspectionStatus = pgEnum('inspection_status', ['draft', 'completed']);

export const inspections = pgTable(
  'inspections',
  {
    /** Created by the browser, so it is only unique within the workshop. */
    id: uuid().notNull(),
    workshopId: workshopId(),
    vehicleId: uuid().notNull(),
    status: inspectionStatus().notNull(),
    startedAt: timestamp({ withTimezone: true }).notNull(),
    mileageKm: integer(),
    complaint: text(),
    conclusion: text(),
    measurements: jsonb().$type<Measurement[]>().notNull().default([]),
    diagnosis: jsonb().$type<Diagnosis>(),
    revision: integer().notNull(),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.workshopId, table.id] }),
    foreignKey({
      columns: [table.workshopId, table.vehicleId],
      foreignColumns: [vehicles.workshopId, vehicles.id],
    }).onDelete('cascade'),
    index().on(table.workshopId, table.vehicleId),
    index().on(table.workshopId, table.startedAt),
    isolateWorkshop(table.workshopId),
  ],
);

export const reportLanguage = pgEnum('report_language', ['de', 'en', 'ru']);
export const reportStatus = pgEnum('report_status', [
  'queued',
  'running',
  'ready',
  'failed',
]);

/** One report per inspection, built by a worker from the current revision. */
export const reports = pgTable(
  'reports',
  {
    workshopId: workshopId(),
    inspectionId: uuid().notNull(),
    language: reportLanguage().notNull(),
    status: reportStatus().notNull(),
    /** Inspection revision the stored report was built from. */
    revision: integer(),
    pdf: bytea(),
    /** Everything the public page shows, frozen at build time. */
    snapshot: jsonb().$type<ReportSnapshot>(),
    attempts: integer().notNull().default(0),
    error: text(),
    /** Set while a worker is building; stale values are claimed again. */
    lockedAt: timestamp({ withTimezone: true }),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.workshopId, table.inspectionId] }),
    foreignKey({
      columns: [table.workshopId, table.inspectionId],
      foreignColumns: [inspections.workshopId, inspections.id],
    }).onDelete('cascade'),
    index().on(table.status),
    isolateWorkshop(table.workshopId),
  ],
);

/**
 * Share links are looked up by token before the workshop is known, like sessions, so this
 * table has no row policy. The report itself is then read within its workshop.
 */
export const reportShares = pgTable(
  'report_shares',
  {
    tokenHash: text().primaryKey(),
    workshopId: uuid().notNull(),
    inspectionId: uuid().notNull(),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    foreignKey({
      columns: [table.workshopId, table.inspectionId],
      foreignColumns: [reports.workshopId, reports.inspectionId],
    }).onDelete('cascade'),
    index().on(table.workshopId, table.inspectionId),
    index().on(table.expiresAt),
  ],
);
