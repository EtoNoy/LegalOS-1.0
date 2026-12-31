import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const source = readFileSync(resolve(process.cwd(), 'src/components/legalos/firm-settings.tsx'), 'utf8');
const configuration = readFileSync(resolve(process.cwd(), 'src/components/legalos/settings-fields.ts'), 'utf8') + readFileSync(resolve(process.cwd(), 'src/components/legalos/firm-configuration-settings.tsx'), 'utf8');
const migration = readFileSync(resolve(process.cwd(), 'supabase/migrations/20261216115039_firm_settings_configuration.sql'), 'utf8');
const historyMigration = readFileSync(resolve(process.cwd(), 'supabase/migrations/20261216115043_firm_settings_history_actor_identity.sql'), 'utf8');
const securityHardening = readFileSync(resolve(process.cwd(), 'supabase/migrations/20261216115216_supabase_security_performance_hardening.sql'), 'utf8');
const definerHardening = readFileSync(resolve(process.cwd(), 'supabase/migrations/20261216115737_definer_search_path_hardening.sql'), 'utf8');
const postgrestMigration = readFileSync(resolve(process.cwd(), 'supabase/migrations/20261216120019_postgrest_jwt_role_claim_jsonpath.sql'), 'utf8');
const route = readFileSync(resolve(process.cwd(), 'src/routes/_authenticated/settings.tsx'), 'utf8');
const workspace = readFileSync(resolve(process.cwd(), 'src/components/legalos/workspace.tsx'), 'utf8');
const firmFunctions = readFileSync(resolve(process.cwd(), 'src/lib/legalos/firm.functions.ts'), 'utf8');
const styles = readFileSync(resolve(process.cwd(), 'src/styles.css'), 'utf8');
const calendar = readFileSync(resolve(process.cwd(), 'src/components/legalos/firm-calendar.tsx'), 'utf8');
const matterWorkspace = readFileSync(resolve(process.cwd(), 'src/components/legalos/matter-directory-workspace.tsx'), 'utf8');

describe('Firm settings workspace', () => {
  it('organises firm administration and personal preferences into distinct categories', () => {
    for (const section of ['Firm profile', 'Team & access', 'Practice configuration', 'Workflows & automation', 'Billing & finance', 'Client experience', 'Integrations', 'Security & privacy', 'Documents & data', 'Audit & compliance', 'My preferences']) {
      expect(source).toContain(section);
    }
  });

  it('keeps firm administration owner-gated while preserving personal preferences for other members', () => {
    expect(source).toContain("const owner = role === 'owner'");
    expect(source).toContain("owner || item.key==='personal'");
    expect(source).toContain('Only firm owners');
  });

  it('enforces last-active-owner protection in the database and server action', () => {
    const ownerGuard = readFileSync(resolve(process.cwd(), 'supabase/migrations/20261216063912_prevent_last_active_owner_removal.sql'), 'utf8');
    expect(ownerGuard).toContain('before update of role, status or delete');
    expect(ownerGuard).toContain('pg_advisory_xact_lock');
    expect(ownerGuard).toContain("m.role = 'owner'");
    expect(ownerGuard).toContain("m.status = 'active'");
    expect(ownerGuard).toContain('A firm must retain at least one active owner.');
    expect(firmFunctions).toContain("if (!permission.data) throw new Error('Only active firm owners can manage members.')");
    expect(firmFunctions).toContain('You cannot change your own firm membership.');
  });

  it('retains the existing server-backed firm profile and membership operations', () => {
    expect(source).toContain('useServerFn(saveFirm)');
    expect(source).toContain('useServerFn(updateProfile)');
    expect(source).toContain('Save profile');
    expect(source).toContain('Email changes must be completed through the account authentication provider');
    expect(source).toContain('useServerFn(getMembers)');
    expect(source).toContain('useServerFn(getMembershipHistory)');
    expect(source).toContain('Recent membership activity');
    expect(firmFunctions).toContain(".eq('table_name', 'firm_memberships')");
    expect(firmFunctions).toContain('Only active firm owners can view membership history.');
    expect(source).toContain('useServerFn(addMember)');
    expect(source).toContain('Filter team role');
    expect(source).toContain('Showing {visible.length} of {rows.length} memberships.');
    expect(source).toContain('It does not send an email invitation');
    expect(source).toContain('useServerFn(changeMember)');
    expect(firmFunctions).toContain('export const updateProfile');
    expect(firmFunctions).toContain(".eq('id', context.userId)");
    expect(source).toContain("queryKey:['firm',id,'members']");
  });

  it('applies saved practice defaults to new matter creation', () => {
    expect(matterWorkspace).toContain('useServerFn(getFirmSettings)');
    expect(matterWorkspace).toContain("queryKey: ['firm', firmId, 'settings']");
    expect(matterWorkspace).toContain("enabled: !!firmId && role === 'owner'");
    expect(matterWorkspace).toContain('Firm practice defaults are managed by an owner.');
    expect(matterWorkspace).toContain("configuredMatterStatus === 'in_progress' || configuredMatterStatus === 'awaiting_client'");
    expect(matterWorkspace).toContain('status: createStatus');
    expect(matterWorkspace).toContain('Preselected from your firm’s Practice configuration.');
    expect(matterWorkspace).toContain('legalos-firm-practice-areas');
  });

  it('shows the owner-only firm activity audit log without exposing changed field values', () => {
    expect(firmFunctions).toContain('export const getFirmAuditHistory');
    expect(firmFunctions).toContain('Only active firm owners can view firm audit history.');
    expect(firmFunctions).toContain("select('id,actor_id,action,table_name,record_id,old_data,new_data,created_at')");
    expect(firmFunctions).toContain('changed_fields: changedFields.slice(0, 8)');
    expect(configuration).toContain('getFirmAuditHistory');
    expect(configuration).toContain('Firm activity audit log');
    expect(configuration).toContain('Sensitive field values are not displayed here.');
    expect(configuration).toContain('Showing up to 50 recent events.');
  });

  it('places website intake and a clearly non-live reputation configuration in client experience', () => {
    expect(source).toContain('<IntakeSettings/>');
    expect(source).toContain('Reputation & reviews');
    expect(source).toContain('No review service connected');
    expect(source).not.toContain('sample ratings and fictional requests');
    expect(source).not.toContain('4.9 / 5');
    expect(source).not.toContain('Emma Thompson');
  });

  it('requires confirmation before high-impact membership changes and synchronises personal theme changes', () => {
    expect(source).toContain('Promote this member to firm owner?');
    expect(source).toContain('Add this person as a firm owner?');
    expect(source).toContain("['Active owners',rows.filter(m=>m.status==='active'&&m.role==='owner').length]");
    expect(source).toContain('isLastActiveOwner');
    expect(source).toContain('A firm must retain at least one active owner.');
    expect(source).toContain('Revoke this person’s firm membership?');
    expect(source).toContain("legalos-theme-change");
    expect(source).toContain('Preferences saved to your account.');
    expect(source).toContain('useServerFn(getUserPreferences)');
    expect(source).toContain('useServerFn(saveUserPreferences)');
    expect(source).toContain("queryKey: ['user-preferences', userId]");
    expect(source).toContain('localStorage.getItem(storageKey)');
    expect(source).toContain('localStorage.setItem(storageKey, JSON.stringify(preferences))');
    expect(source).toContain("window.matchMedia('(prefers-color-scheme: dark)')");
    expect(workspace).toContain("window.addEventListener('legalos-theme-change', syncTheme)");
    expect(workspace).toContain("window.removeEventListener('legalos-theme-change', syncTheme)");
  });

  it('offers personal theme, accent, density and regional preferences with cross-device account persistence', () => {
    for (const option of ['system', 'terracotta', 'slate', 'forest', 'ocean', 'comfortable', 'compact', 'Australia/Sydney', 'dd/mm/yyyy', 'monday']) {
      expect(source).toContain(option);
    }
    expect(source).toContain('legalos-preferences:');
    expect(source).toContain("document.documentElement.dataset['accent'] = preferences.accent");
    expect(source).toContain("document.documentElement.dataset['density'] = preferences.density");
    expect(source).toContain("document.documentElement.classList.toggle('reduce-motion', preferences.reducedMotion)");
    expect(source).toContain("document.documentElement.classList.toggle('high-contrast', preferences.highContrast)");
    expect(source).toContain('Reduce motion');
    expect(source).toContain('Higher contrast');
    expect(source).toContain('Calendar now uses your selected week start and default view.');
    expect(calendar).toContain('getCalendarWeekDates(cursor, weekStart)');
    expect(calendar).toContain('getCalendarMonthGrid(cursor, weekStart)');
    expect(calendar).toContain('const dateLocale = dateFormat === \'mm/dd/yyyy\' ? \'en-US\'');
    expect(calendar).toContain('setDateFormat(preferences.dateFormat)');
    expect(calendar).toContain("setWeekStart('monday')");
    expect(calendar).toContain("setDateFormat('dd/mm/yyyy')");
    expect(calendar).toContain("setView('week')");
    expect(styles).toContain(':root.reduce-motion *');
    expect(styles).toContain(':root.high-contrast');
    expect(styles).toContain(':root.dark.high-contrast');
    expect(source).toContain('Preferences could not be loaded or saved to your account. Choose Retry sync to try again.');
    expect(source).toContain('setSavedPreferencesSnapshot(JSON.stringify(next))');
    expect(source).toContain('JSON.stringify(preferences) === savedPreferencesSnapshot');
    expect(source).toContain('All preferences are saved.');
    expect(source).toContain("useEffect(() => { setFullName(profile?.full_name ?? ''); }, [profile?.full_name]);");
    expect(source).toContain('Restore personal defaults');
    expect(source).toContain('JSON.stringify(preferences) === JSON.stringify(defaultPersonalPreferences)');
  });

  it('keeps notification controls clearly labelled as preferences until delivery channels exist', () => {
    expect(source).toContain('Notification preferences');
    expect(source).toContain('Email, browser push, SMS, quiet hours and scheduled delivery are not connected yet');
    expect(source).toContain('tasks: boolean; court: boolean; enquiries: boolean; billing: boolean; documents: boolean');
  });

  it('explains current team roles and access safeguards without claiming granular permissions exist', () => {
    expect(source).toContain('Role guide');
    expect(source).toContain('Membership safeguards');
    expect(source).toContain('Your own membership cannot be changed from this screen.');
    expect(source).toContain('not a configurable permissions matrix');
  });

  it('routes every previously placeholder administration category to a persisted configuration editor or audit history', () => {
    for (const section of ['branding', 'practice', 'workflows', 'billing', 'client_experience', 'security', 'documents']) {
      expect(source + configuration).toContain(`FirmConfigurationSettings section="${section}"`);
      expect(configuration).toContain(`${section}:`);
    }
    expect(source).toContain('<FirmSettingsHistory/>');
    expect(configuration).toContain('Configuration change history');
  });

  it('shows useful live status on the overview and identifies actors in configuration history', () => {
    expect(source).toContain('Active team members');
    expect(source).toContain('Firm configuration');
    expect(source).toContain('configurationSections');
    expect(configuration).toContain('actor_name');
    expect(configuration).toContain('Changed:');
    expect(historyMigration).toContain("'actor_name'");
    expect(historyMigration).toContain('security invoker');
    expect(historyMigration).toContain("set search_path = ''");
    expect(migration).toContain('private.capture_firm_settings_history');
    expect(migration).toContain('firm_settings_capture_history');
    expect(migration).toContain('firm_settings_owner_update');
    expect(migration).toContain('grant update (branding, practice, workflows');
    expect(migration).toContain('new.updated_by := auth.uid()');
    expect(migration).toContain('private.capture_firm_settings_history');
    expect(migration).toContain('security invoker');
    expect(migration).toContain("revoke all on schema private from public, anon, authenticated");
  });

  it('hardens public RPC grants, row policies, duplicate indexes and definer search paths', () => {
    expect(securityHardening).toContain('revoke all on function public.seed_firm_document_folders() from public, anon, authenticated');
    expect(securityHardening).toContain('grant execute on function public.calendar_feed_events(text) to anon');
    expect(securityHardening).toContain('grant execute on function public.public_intake_firm(uuid) to anon');
    expect(securityHardening).toContain('grant execute on function public.submit_public_enquiry(uuid, text, text, text, text, boolean, text) to anon');
    expect(securityHardening).toContain('user_id = (select auth.uid())');
    expect(securityHardening).toContain('d.firm_id = document_versions.firm_id');
    expect(securityHardening).toContain('drop index if exists public.document_versions_firm_document_version_idx');
    expect(securityHardening).toContain('Firm owners create CRM pipelines');
    expect(definerHardening).toContain('set search_path = pg_catalog, public, pg_temp');
    expect(definerHardening.split('alter function public.').length - 1).toBe(27);
  });

  it('uses the current PostgREST JSONPath syntax for the top-level JWT role claim', () => {
    expect(postgrestMigration).toContain("alter role authenticator set pgrst.jwt_role_claim_key = '$.role'");
    expect(postgrestMigration).toContain("notify pgrst, 'reload config'");
  });

  it('uses native, bounded input controls for firm configuration values', () => {
    expect(configuration).toContain("type?: 'text' | 'list' | 'textarea' | 'select' | 'checkbox' | 'number' | 'date' | 'url' | 'email' | 'color'");
    expect(configuration).toContain("type: 'url'");
    expect(configuration).toContain("type: 'color'");
    expect(configuration).toContain("type: 'number', min: 0, max: 100, step: 0.01");
    expect(configuration).toContain("type: 'date'");
    expect(configuration).toContain('min={field.min} max={field.max} step={field.step}');
    expect(configuration).toContain('Restore defaults');
    expect(configuration).toContain('setDrafts({});setValues(definition.defaults)');
  });

  it('keeps workflow, billing, security and document limitations explicit rather than implying unsupported enforcement', () => {
    expect(configuration).toContain('They do not automatically create tasks');
    expect(configuration).toContain('applied when creating new draft invoices');
    expect(configuration).toContain('does not change MFA, sessions, database permissions');
    expect(configuration).toContain('The default category is preselected in the upload form');
    expect(configuration).toContain('New matters automatically receive this top-level folder structure');
    expect(configuration).toContain('Retention execution and legal-hold enforcement still require integration');
    expect(configuration).toContain('must not be selectively sent only to clients expected to provide positive feedback');
  });

  it('uses firm-scoped server functions and owner-checked database RPCs for configuration reads and writes', () => {
    expect(firmFunctions).toContain('export const getFirmSettings');
    expect(firmFunctions).toContain('export const saveFirmSettings');
    expect(firmFunctions).toContain('export const getFirmSettingsHistory');
    expect(firmFunctions).toContain("rpc('save_firm_settings'");
    expect(migration).toContain("public.has_firm_role(firm_id, array['owner']::public.firm_role[])");
    expect(migration).toContain('enable row level security');
    expect(migration).toContain('firm_settings_history');
    expect(migration).toContain('pg_column_size(_value) > 65536');
  });

  it('renders each settings category once and keeps personal preferences separate from firm administration', () => {
    expect(source).toContain("{active==='personal'&&<PersonalSettings/>}");
    expect(source).toContain('function PersonalSettings()');
    expect(source).not.toContain('function OtherSettings');
    expect(source).toContain('<FirmConfigurationSettings section="practice"/>');
    expect(source).toContain('Access boundaries');
    expect(source).toContain('Granular permissions are not enabled');
    expect(source).not.toContain('function Placeholder');
  });

  it('describes the new settings workspace in route metadata', () => {
    expect(route).toContain('Configure firm identity, team access, workflows, client experience and security.');
  });
});
