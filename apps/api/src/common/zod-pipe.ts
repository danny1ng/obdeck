import type { PipeTransform } from '@nestjs/common';
import { id } from '@obdeck/contracts';
import type { z } from 'zod';
import { ProblemException } from './problem';

export class ZodPipe<Schema extends z.ZodType> implements PipeTransform<
  unknown,
  z.output<Schema>
> {
  readonly #schema: Schema;

  constructor(schema: Schema) {
    this.#schema = schema;
  }

  transform(value: unknown): z.output<Schema> {
    const result = this.#schema.safeParse(value ?? {});
    if (result.success) return result.data;
    throw new ProblemException('invalid_request', {
      issues: result.error.issues.map(({ path, message }) => ({
        path: path.join('.'),
        message,
      })),
    });
  }
}

/** A malformed id cannot belong to any record. */
export class IdPipe implements PipeTransform<unknown, string> {
  transform(value: unknown): string {
    const result = id.safeParse(value);
    if (!result.success) throw new ProblemException('not_found');
    return result.data;
  }
}
