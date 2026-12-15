import { SetMetadata } from '@nestjs/common';
import type { ThrottlerModuleOptions } from '@nestjs/throttler';
import type { Config } from '../config';

const LIMITED = 'limit-attempts';
const MINUTE_MS = 60_000;

/** Applies the strict limit, for routes that check passwords or create data. */
export const LimitAttempts = () => SetMetadata(LIMITED, true);

/** Counted per address and process. Several instances multiply the limits. */
export const throttlers = ({ authLimit }: Config): ThrottlerModuleOptions => [
  { name: 'default', ttl: MINUTE_MS, limit: 600 },
  {
    name: 'attempts',
    ttl: MINUTE_MS,
    limit: authLimit,
    skipIf: (context) => Reflect.getMetadata(LIMITED, context.getHandler()) !== true,
  },
];
