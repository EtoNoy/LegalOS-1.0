export function inPipeline<T extends { pipeline_id: string; pipeline_stage_id: string }>(
  records: T[],
  pipeline?: { id: string; crm_pipeline_stages: { id: string }[] } | null,
) {
  if (!pipeline) return [];
  const stages = new Set(pipeline.crm_pipeline_stages.map(stage => stage.id));
  return records.filter(row => row.pipeline_id === pipeline.id && stages.has(row.pipeline_stage_id));
}

export function matterView(view: string) {
  return { openOnly: view === 'open', status: view === 'open' ? 'all' : view };
}
