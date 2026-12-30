import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Copy } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { useFirm } from './firm-context';
import { SectionHeading } from './primitives';
import { getPublicIntakeSettings, setPublicIntakeEnabled } from '@/lib/legalos/intake.functions';

export function IntakeSettings() {
  const { firm, role } = useFirm();
  const firmId = firm?.id ?? '';
  const queryClient = useQueryClient();
  const load = useServerFn(getPublicIntakeSettings);
  const save = useServerFn(setPublicIntakeEnabled);
  const query = useQuery({ queryKey: ['firm', firmId, 'public-intake'], queryFn: () => load({ data: { firmId } }), enabled: !!firmId });
  const toggle = useMutation({
    mutationFn: (enabled: boolean) => save({ data: { firmId, enabled } }),
    onSuccess: async result => { toast.success(result.enabled ? 'Website enquiry form is on.' : 'Website enquiry form is off.'); await queryClient.invalidateQueries({ queryKey: ['firm', firmId, 'public-intake'] }); },
    onError: error => toast.error(error.message),
  });
  if (!firmId) return null;
  const enabled = !!query.data?.enabled;
  const link = `${globalThis.location?.origin}/enquire/${firmId}`;
  const copy = async (value: string) => { try { await navigator.clipboard.writeText(value); toast.success('Copied.'); } catch { toast.error('Could not copy.'); } };
  const snippet = `fetch("${globalThis.location?.origin}/api/enquiry", {\n  method: "POST",\n  headers: { "content-type": "application/json" },\n  body: JSON.stringify({ firmId: "${firmId}", name, phone, email, message, urgent, website: "" })\n})`;

  return <section className="settings-section">
    <SectionHeading title="Website enquiry form" subtitle="Lets people send an enquiry from your website straight into the CRM pipeline."/>
    {query.isPending ? <p role="status">Loading…</p> : query.error ? <div role="alert">Could not check the enquiry form. <Button onClick={()=>void query.refetch()}>Retry</Button></div> : <>
      <p className="muted-copy">Enquiries arrive as new leads (source: website), appear on Today, and urgent ones are pinned to the top. A hidden trap field, a limit of 20 website enquiries an hour and a 10 minute duplicate check protect against spam. Visitors are asked not to include sensitive details.</p>
      {role === 'owner'
        ? <Button className="mt-3" variant={enabled ? 'outline' : 'default'} disabled={toggle.isPending} onClick={() => toggle.mutate(!enabled)}>{enabled ? 'Turn the form off' : 'Turn the form on'}</Button>
        : <p className="muted-copy mt-3">Only a firm owner can switch this on or off. It is currently {enabled ? 'on' : 'off'}.</p>}
      {enabled && <div className="form-stack mt-3">
        <label>Link to share or add to your website<input className="field" readOnly value={link} onFocus={event => event.currentTarget.select()}/></label>
        <Button type="button" variant="outline" size="sm" onClick={() => copy(link)}><Copy size={14}/> Copy link</Button>
        <details><summary>For a developer: post from your own website form</summary><pre className="muted-copy" style={{ whiteSpace: 'pre-wrap' }}>{snippet}</pre><Button type="button" variant="ghost" size="sm" onClick={() => copy(snippet)}><Copy size={14}/> Copy</Button></details>
      </div>}
    </>}
  </section>;
}
