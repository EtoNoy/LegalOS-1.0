import { expect, it } from 'vitest';
import { inPipeline, matterView } from './register-views';

it('keeps counts and exports limited to stages on the visible board', () => {
  const rows = ['a','b','c'].map((id,i) => ({ pipeline_stage_id: id, pipeline_id: i === 1 ? 'other' : 'main' }));
  expect(inPipeline(rows)).toEqual([]);
  expect(inPipeline(rows, {id:'main',crm_pipeline_stages:[{id:'a'},{id:'b'}]})).toEqual([rows[0]]);
});
it('never combines a closed status with an open-only query', () => {
  expect(matterView('open')).toEqual({openOnly:true,status:'all'});
  expect(matterView('closed')).toEqual({openOnly:false,status:'closed'});
  expect(matterView('all')).toEqual({openOnly:false,status:'all'});
});
