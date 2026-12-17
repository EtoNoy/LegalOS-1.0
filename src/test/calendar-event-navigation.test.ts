import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const source = readFileSync('src/components/legalos/firm-calendar.tsx', 'utf8');

describe('calendar court-event navigation', () => {
  it('makes each court event a keyboard-accessible button that opens its matter dates', () => {
    expect(source).toContain('return <button type="button" key={event.id} className={\'firm-calendar-task');
    expect(source).toContain("destination: 'matters', tab: 'dates'");
    expect(source).toContain('id: event.matter_id');
    expect(source).toContain('aria-label={');
    expect(source).toContain('Open matter dates:');
  });

  it('keeps court event context and conflict indicators visible in the interactive card', () => {
    expect(source).toContain('firm-calendar-task-context');
    expect(source).toContain('firm-calendar-task-flag');
    expect(source).toContain('Potential overlap for responsible solicitor');
  });
});
