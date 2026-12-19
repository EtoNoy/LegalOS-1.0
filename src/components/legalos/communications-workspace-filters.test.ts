import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const workspace = readFileSync(resolve(process.cwd(), 'src/components/legalos/communications-workspace.tsx'), 'utf8');

describe('Communications register filters', () => {
  it('applies inclusive local-date range filters alongside search, channel and direction filters', () => {
    expect(workspace).toContain('isWithinLocalDateRange(row.occurred_at, fromDate || undefined, toDate || undefined, zone)');
    expect(workspace).toContain('aria-label="Communications from date"');
    expect(workspace).toContain('aria-label="Communications to date"');
    expect(workspace).toContain('max={toDate || undefined}');
    expect(workspace).toContain('min={fromDate || undefined}');
  });

  it('clears date filters with the other activity filters and exports the filtered register', () => {
    expect(workspace).toContain("setFromDate(''); setToDate('');");
    expect(workspace).toContain('onClick={() => downloadCsv(visible)}');
    expect(workspace).toContain('Showing {visible.length} of {communications.length} loaded records');
  });

  it('labels channel statistics as loaded-page counts rather than firm-wide totals', () => {
    expect(workspace).toContain('Internal notes loaded');
    expect(workspace).toContain('Email records loaded');
    expect(workspace).toContain('Call records loaded');
  });

  it('allows historical communication entries to be logged at their actual local date and time', () => {
    expect(workspace).toContain('type="datetime-local" required value={occurredAt}');
    expect(workspace).toContain('const occurred = new Date(deadlineInstant(occurredAt, zone))');
    expect(workspace).toContain('occurredAt: occurred.toISOString()');
    expect(workspace).toContain('localDateTimeInput()');
  });
});
