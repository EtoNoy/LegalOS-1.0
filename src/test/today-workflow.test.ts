import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const source = readFileSync('src/components/legalos/firm-overview.tsx', 'utf8');

describe('Today page record navigation', () => {
  it('opens a selected enquiry in the CRM enquiry workspace', () => {
    expect(source).toContain('kind: \'Enquiry\'');
    expect(source).toContain('destination: \'clients\'');
    expect(source).toContain('aria-label={`Open enquiry from ${enquiry.name}`}');
  });

  it('keeps direct matter, court date and task actions available', () => {
    expect(source).toContain("tab: 'dates'");
    expect(source).toContain("destination: 'tasks'");
    expect(source).toContain('today-record-open');
  });
});
