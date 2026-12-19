import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (path: string) => readFileSync(resolve(process.cwd(), path), 'utf8');

describe('account-level personal preferences', () => {
  const migration = read('supabase/migrations/20261216125548_user_preferences.sql');
  const functions = read('src/lib/legalos/firm.functions.ts');
  const settings = read('src/components/legalos/firm-settings.tsx');
  const types = read('src/integrations/supabase/types.ts');
  const workspace = read('src/components/legalos/workspace.tsx');
  const calendar = read('src/components/legalos/firm-calendar.tsx');

  it('stores one bounded preference document per authenticated account', () => {
    expect(migration).toContain('user_id uuid primary key references auth.users(id)');
    expect(migration).toContain('octet_length(preferences::text) <= 32768');
    expect(migration).toContain('alter table public.user_preferences enable row level security');
  });

  it('restricts every operation to the signed-in user', () => {
    expect(migration.match(/user_id = \(select auth\.uid\(\)\)/g)).toHaveLength(5);
    expect(migration).toContain('grant select, insert, update, delete on public.user_preferences to authenticated');
  });

  it('validates all personal preference values at the server boundary', () => {
    expect(functions).toContain('personalPreferencesSchema');
    expect(functions).toContain('export const getUserPreferences');
    expect(functions).toContain('export const saveUserPreferences');
    expect(functions).toContain("z.enum(['system','light','dark'])");
    expect(functions).toContain("z.enum(['dd/mm/yyyy','yyyy-mm-dd','mm/dd/yyyy'])");
  });

  it('loads and debounces saves through the authenticated account', () => {
    expect(settings).toContain("['user-preferences', userId]");
    expect(settings).toContain('const persistPreferences = preferencesMutation.mutate');
    expect(settings).toContain('persistPreferences(preferences)');
    expect(settings).toContain('if (loaded && JSON.stringify(preferences) !== savedPreferencesSnapshot) return');
    expect(settings).toContain('Retry sync');
    expect(settings).toContain('Preferences saved to your account.');
    expect(settings).toContain("client.setQueryData(['user-preferences', userId], value)");
    expect(settings).toContain('These preferences follow your account across browsers and devices.');
    expect(workspace).toContain("queryKey: ['user-preferences', userId]");
    expect(workspace).toContain("document.documentElement.dataset['accent'] = preferences.accent");
    expect(workspace).toContain('savePersonalPreferencesMutation.mutate');
    expect(workspace).toContain('saveUserPreferences');
    expect(calendar).toContain('setWeekStart(preferences.weekStart)');
    expect(calendar).toContain('setDateFormat(preferences.dateFormat)');
    expect(calendar).toContain('setView(preferences.calendarView)');
  });

  it('includes the account preference table in generated database types', () => {
    expect(types).toContain('user_preferences: {');
  });
});
