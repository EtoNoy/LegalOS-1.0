import { describe, expect, it } from 'vitest';
import { normalizePracticeAreas, normalizePracticeAreaKey, pipelineMatchesPracticeArea } from './crm-utils';

describe('practice-area configuration', () => {
  it('normalises matching keys without changing the stored display label', () => {
    expect(normalizePracticeAreaKey('  Criminal   Defence ')).toBe('criminal defence');
    expect(normalizePracticeAreas([' Criminal Defence ', 'criminal  defence', 'Family Law']))
      .toEqual(['Criminal Defence', 'Family Law']);
  });

  it('removes empty labels and preserves first-seen order', () => {
    expect(normalizePracticeAreas(['', '  ', 'Wills & Estates', 'Property', 'wills & estates']))
      .toEqual(['Wills & Estates', 'Property']);
  });

  it('matches configured areas case-insensitively and tolerates spacing', () => {
    expect(pipelineMatchesPracticeArea(' CRIMINAL   DEFENCE ', ['Criminal Defence'])).toBe(true);
    expect(pipelineMatchesPracticeArea('Family Law', ['Criminal Defence'])).toBe(false);
    expect(pipelineMatchesPracticeArea('', ['Criminal Defence'])).toBe(false);
  });

  it('treats an empty scope as the default all-area pipeline', () => {
    expect(pipelineMatchesPracticeArea('Anything', [])).toBe(true);
    expect(pipelineMatchesPracticeArea('', [])).toBe(true);
  });
});
