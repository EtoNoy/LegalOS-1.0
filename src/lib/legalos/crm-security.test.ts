import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const pipelines = readFileSync('supabase/migrations/20261215100000_crm_pipeline_configuration.sql', 'utf8');
const notes = readFileSync('supabase/migrations/20261215120000_crm_enquiry_notes.sql', 'utf8');
const pipelineGrants = readFileSync('supabase/migrations/20261218120000_restore_crm_pipeline_api_grants.sql', 'utf8');
const stageGrants = readFileSync('supabase/migrations/20261218130000_restore_crm_pipeline_stage_api_grants.sql', 'utf8');

describe('CRM tenant and role security', () => {
  it('keeps pipeline configuration behind RLS with member reads and owner-only management', () => {
    expect(pipelines).toContain('alter table public.crm_pipelines enable row level security');
    expect(pipelines).toContain('alter table public.crm_pipeline_stages enable row level security');
    expect(pipelines).toContain('using (public.is_firm_member(firm_id))');
    expect(pipelines).toContain("public.has_firm_role(firm_id, array['owner']::public.firm_role[])");
    expect(pipelines).toContain('foreign key (pipeline_id, firm_id) references public.crm_pipelines(id, firm_id)');
  });

  it('restores Data API privileges without granting anonymous access or bypassing RLS', () => {
    expect(pipelineGrants).toContain('REVOKE ALL PRIVILEGES ON TABLE public.crm_pipelines FROM anon');
    expect(pipelineGrants).toContain('GRANT SELECT, INSERT, UPDATE, DELETE');
    expect(stageGrants).toContain('REVOKE ALL PRIVILEGES ON TABLE public.crm_pipeline_stages FROM anon');
    expect(stageGrants).toContain('GRANT SELECT, INSERT, UPDATE, DELETE');
    expect(pipelines).toContain('alter table public.crm_pipelines enable row level security');
    expect(pipelines).toContain('alter table public.crm_pipeline_stages enable row level security');
  });

  it('keeps enquiry notes append-only and binds every note to its enquiry firm', () => {
    expect(notes).toContain('foreign key (enquiry_id, firm_id) references public.enquiries(id, firm_id)');
    expect(notes).toContain('using (public.is_firm_member(firm_id))');
    expect(notes).toContain('with check (public.is_firm_member(firm_id) and author_id = auth.uid())');
    expect(notes).toContain('grant select, insert on public.crm_enquiry_notes to authenticated');
    expect(notes).not.toMatch(/grant\\s+(?:all|[^;]*update|[^;]*delete)[^;]*crm_enquiry_notes[^;]*to authenticated/i);
    expect(notes).not.toMatch(/create policy[^;]*for\\s+(?:update|delete)/i);
  });
});
