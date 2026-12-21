-- Capture resolution context in the append-only requirement history.
-- Earlier history rows remain immutable; future snapshots include description,
-- matter-event binding and the resolution note.

create or replace function public.record_matter_requirement_history()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  before_snapshot jsonb;
  after_snapshot jsonb;
begin
  if tg_table_name = 'matter_requirement_sources' then
    if tg_op = 'UPDATE' then
      before_snapshot := jsonb_build_object(
        'source_type', old.source_type, 'source_record_id', old.source_record_id,
        'source_label', old.source_label, 'detached_at', old.detached_at
      );
      after_snapshot := jsonb_build_object(
        'source_type', new.source_type, 'source_record_id', new.source_record_id,
        'source_label', new.source_label, 'detached_at', new.detached_at,
        'detached_by', new.detached_by
      );
      insert into public.matter_requirement_history
        (firm_id, matter_id, requirement_id, actor_id, event_type, before_state, after_state)
      values (new.firm_id, new.matter_id, new.requirement_id, auth.uid(),
        'source_detached', before_snapshot, after_snapshot);
    else
      after_snapshot := jsonb_build_object(
        'source_type', new.source_type,
        'source_record_id', new.source_record_id,
        'source_label', new.source_label
      );
      insert into public.matter_requirement_history
        (firm_id, matter_id, requirement_id, actor_id, event_type, after_state)
      values (new.firm_id, new.matter_id, new.requirement_id, auth.uid(),
        'source_linked', after_snapshot);
    end if;
    return new;
  end if;

  if tg_op = 'UPDATE' then
    before_snapshot := jsonb_build_object(
      'title', old.title, 'description', old.description, 'matter_event_id', old.matter_event_id,
      'origin', old.origin, 'applicability_state', old.applicability_state,
      'activation_state', old.activation_state, 'progress_state', old.progress_state,
      'resolution_note', old.resolution_note, 'waiting_on', old.waiting_on,
      'expected_at', old.expected_at, 'due_at', old.due_at,
      'follow_up_at', old.follow_up_at, 'review_at', old.review_at,
      'timing_sources', old.timing_sources, 'time_zone', old.time_zone,
      'assigned_to', old.assigned_to, 'resolved_at', old.resolved_at, 'resolved_by', old.resolved_by
    );
  end if;
  after_snapshot := jsonb_build_object(
    'title', new.title, 'description', new.description, 'matter_event_id', new.matter_event_id,
    'origin', new.origin, 'applicability_state', new.applicability_state,
    'activation_state', new.activation_state, 'progress_state', new.progress_state,
    'resolution_note', new.resolution_note, 'waiting_on', new.waiting_on,
    'expected_at', new.expected_at, 'due_at', new.due_at,
    'follow_up_at', new.follow_up_at, 'review_at', new.review_at,
    'timing_sources', new.timing_sources, 'time_zone', new.time_zone,
    'assigned_to', new.assigned_to, 'resolved_at', new.resolved_at, 'resolved_by', new.resolved_by
  );
  insert into public.matter_requirement_history
    (firm_id, matter_id, requirement_id, actor_id, event_type, before_state, after_state)
  values (new.firm_id, new.matter_id, new.id, auth.uid(),
    case when tg_op = 'INSERT' then 'created' else 'updated' end,
    before_snapshot, after_snapshot);
  return new;
end;
$$;

comment on column public.matter_requirement_history.after_state is
  'Append-only snapshot of the resulting requirement or source-link state, including the lawyer-supplied resolution note.';
