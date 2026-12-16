-- Preserve when a task was last marked complete. Historical completed tasks
-- remain NULL rather than receiving a misleading backfilled timestamp.
alter table public.tasks
  add column if not exists completed_at timestamptz;

create or replace function public.set_task_completion_timestamp()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    if new.completed then
      new.completed_at := now();
    else
      new.completed_at := null;
    end if;
  elsif new.completed and old.completed is distinct from true then
    new.completed_at := now();
  elsif not new.completed then
    new.completed_at := null;
  end if;
  return new;
end;
$$;

drop trigger if exists tasks_completion_timestamp on public.tasks;
create trigger tasks_completion_timestamp
before insert or update of completed on public.tasks
for each row execute function public.set_task_completion_timestamp();

comment on column public.tasks.completed_at is
  'Timestamp of the most recent transition to completed. NULL for historical tasks completed before this field was introduced.';
