import { describe, expect, it } from 'vitest';
import { fitWithin, scanFileName } from '@/lib/legalos/scan-utils';

describe('scan utils', () => {
  it('names scans with a local timestamp and a safe label', () => {
    const date = new Date(2026, 11, 5, 9, 7);
    expect(scanFileName(date)).toBe('Scan 2026-12-05 0907.pdf');
    expect(scanFileName(date, 'Police facts / sheet: "R v Smith"')).toBe('Police facts sheet R v Smith 2026-12-05 0907.pdf');
    expect(scanFileName(date, '../../etc')).toBe('etc 2026-12-05 0907.pdf');
  });

  it('only scales photos down', () => {
    expect(fitWithin(4000, 3000, 2000)).toEqual({ width: 2000, height: 1500 });
    expect(fitWithin(3000, 4000, 2000)).toEqual({ width: 1500, height: 2000 });
    expect(fitWithin(800, 600, 2000)).toEqual({ width: 800, height: 600 });
    expect(fitWithin(0, 600, 2000)).toEqual({ width: 0, height: 0 });
  });
});
