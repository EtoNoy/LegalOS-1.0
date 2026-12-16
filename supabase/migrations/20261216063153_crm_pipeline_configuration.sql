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

insert into public.crm_pipelines (firm_id, name, description, is_default, is_active)
select f.id, 'General enquiry pipeline', 'Default intake workflow. Adapt stages to your firm’s process.', true, true
from public.firms f
where not exists (select 1 from public.crm_pipelines p where p.firm_id = f.id and p.is_default);

insert into public.crm_pipeline_stages
  (firm_id, pipeline_id, name, description, sort_order, colour, stage_type, is_entry_stage, is_terminal)
select p.firm_id, p.id, stage.name, stage.description, stage.sort_order, stage.colour, stage.stage_type, stage.is_entry_stage, stage.is_terminal
from public.crm_pipelines p
cross join (values
  ('New enquiry', 'Received and awaiting initial review.', 0, 'blue', 'active', true, false),
  ('Initial review', 'Check practice fit, urgency and available information.', 1, 'violet', 'active', false, false),
  ('Contacted', 'The firm has attempted or made initial contact.', 2, 'amber', 'active', false, false),
  ('Consultation booked', 'A consultation has been arranged.', 3, 'blue', 'active', false, false),
  ('Accepted', 'The firm has accepted the engagement.', 4, 'green', 'won', false, true),
  ('Not proceeding', 'The enquiry has been closed without engagement.', 5, 'red', 'lost', false, true)
) as stage(name, description, sort_order, colour, stage_type, is_entry_stage, is_terminal)
where p.is_default
  and not exists (select 1 from public.crm_pipeline_stages s where s.pipeline_id = p.id);
