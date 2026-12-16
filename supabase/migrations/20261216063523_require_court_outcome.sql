-- A court date must have a recorded outcome before it can be marked completed.
-- Existing completed records are not rewritten; the rule applies when entering
-- the completed state or changing the outcome of a completed record.
create or replace function public.require_matter_event_completion_outcome()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if new.status = 'completed' then
    if tg_op = 'INSERT' then
      if nullif(btrim(new.outcome), '') is null then
        raise exception 'Record the court outcome before marking this date completed.';
      end if;
    elsif old.status is distinct from 'completed' or new.outcome is distinct from old.outcome then
      if nullif(btrim(new.outcome), '') is null then
        raise exception 'Record the court outcome before marking this date completed.';
      end if;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists matter_event_requires_completion_outcome on public.matter_events;
create trigger matter_event_requires_completion_outcome
before insert or update of status, outcome on public.matter_events
for each row execute function public.require_matter_event_completion_outcome();

comment on function public.require_matter_event_completion_outcome() is
  'Prevents a court event entering completed status without a non-empty recorded outcome.';
