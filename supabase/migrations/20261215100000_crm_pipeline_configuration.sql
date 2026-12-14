create table if not exists public.crm_pipelines (
  id uuid primary key default gen_random_uuid(),
  firm_id uuid not null references public.firms(id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 120),
  description text,
  applies_to_practice_areas text[] not null default '{}',
  is_default boolean not null default false,
  is_active boolean not null default true,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, firm_id)
);

create unique index if not exists crm_pipelines_one_default_per_firm
  on public.crm_pipelines(firm_id) where is_default;

create table if not exists public.crm_pipeline_stages (
  id uuid primary key default gen_random_uuid(),
  firm_id uuid not null references public.firms(id) on delete cascade,
  pipeline_id uuid not null,
  name text not null check (length(trim(name)) between 1 and 80),
  description text,
  sort_order integer not null default 0 check (sort_order >= 0),
  colour text not null default 'slate' check (colour in ('slate','blue','violet','amber','green','red')),
  stage_type text not null default 'active' check (stage_type in ('active','won','lost','on_hold')),
  is_entry_stage boolean not null default false,
  is_terminal boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, pipeline_id, firm_id),
  foreign key (pipeline_id, firm_id) references public.crm_pipelines(id, firm_id) on delete cascade
);

create unique index if not exists crm_pipeline_one_entry_stage
  on public.crm_pipeline_stages(pipeline_id) where is_entry_stage;

create index if not exists crm_pipelines_firm_active_idx
  on public.crm_pipelines(firm_id, is_active, name);
create index if not exists crm_pipeline_stages_order_idx
  on public.crm_pipeline_stages(pipeline_id, sort_order);

alter table public.crm_pipelines enable row level security;
alter table public.crm_pipeline_stages enable row level security;

create policy "Firm members can view CRM pipelines"
  on public.crm_pipelines for select to authenticated
  using (public.is_firm_member(firm_id));
create policy "Firm owners manage CRM pipelines"
  on public.crm_pipelines for all to authenticated
  using (public.has_firm_role(firm_id, array['owner']::public.firm_role[]))
  with check (public.has_firm_role(firm_id, array['owner']::public.firm_role[]));

create policy "Firm members can view CRM pipeline stages"
  on public.crm_pipeline_stages for select to authenticated
  using (public.is_firm_member(firm_id));
create policy "Firm owners manage CRM pipeline stages"
  on public.crm_pipeline_stages for all to authenticated
  using (public.has_firm_role(firm_id, array['owner']::public.firm_role[]))
  with check (public.has_firm_role(firm_id, array['owner']::public.firm_role[]));

comment on table public.crm_pipelines is 'Firm-specific CRM enquiry pipeline configurations.';
comment on table public.crm_pipeline_stages is 'Ordered stages belonging to a firm-specific CRM pipeline.';
