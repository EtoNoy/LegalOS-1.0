import { describe, expect, it } from 'vitest';
import { firmSettingsValueSchema } from './firm-settings-validation';

describe('firm settings payload validation', () => {
  it('accepts normal text and boolean preferences', () => {
    expect(firmSettingsValueSchema.safeParse({ currency: 'AUD', requireApproval: true }).success).toBe(true);
  });

  it('rejects a single oversized setting value', () => {
    const result = firmSettingsValueSchema.safeParse({ letterheadFooter: 'x'.repeat(12_001) });
    expect(result.success).toBe(false);
  });

  it('rejects payloads that exceed the database JSONB size budget', () => {
    const result = firmSettingsValueSchema.safeParse({ first: 'x'.repeat(8_000), second: 'y'.repeat(8_000) });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0]?.message).toContain('15 KB');
  });

  it('accepts payloads that remain within the database size budget', () => {
    expect(firmSettingsValueSchema.safeParse({ note: 'x'.repeat(4_000), enabled: false }).success).toBe(true);
  });
});
