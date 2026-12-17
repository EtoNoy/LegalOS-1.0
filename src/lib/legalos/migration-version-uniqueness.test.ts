import { describe, expect, it } from 'vitest';
import { readdirSync } from 'node:fs';
import { resolve } from 'node:path';

describe('Supabase migration versioning', () => {
  it('keeps every migration version unique so Supabase can apply the full sequence', () => {
    const directory = resolve(process.cwd(), 'supabase/migrations');
    const files = readdirSync(directory).filter(file => /^\d{14}_.+\.sql$/.test(file));
    const versions = files.map(file => file.slice(0, 14));
    const duplicates = versions.filter((version, index) => versions.indexOf(version) !== index);
    expect(duplicates, 'duplicate migration version prefixes').toEqual([]);
  });
});
