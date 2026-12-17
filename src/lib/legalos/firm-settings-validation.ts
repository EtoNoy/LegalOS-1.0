import { z } from 'zod';

/**
 * Keep firm configuration payloads below the database JSONB size constraint.
 * A small margin is intentional because PostgreSQL's JSONB text rendering can
 * be slightly larger than JSON.stringify output.
 */
export const firmSettingsValueSchema = z
  .record(z.string().max(120), z.union([z.string().max(12_000), z.boolean()]))
  .superRefine((value, context) => {
    const byteLength = new TextEncoder().encode(JSON.stringify(value)).byteLength;
    if (byteLength > 15_000) {
      context.addIssue({
        code: 'custom',
        message: 'Firm settings must be no larger than 15 KB. Shorten the values and try again.',
      });
    }
  });
