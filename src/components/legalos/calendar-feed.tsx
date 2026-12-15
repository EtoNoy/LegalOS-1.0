import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { BellRing, Copy } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Modal } from './primitives';
import { useFirm } from './firm-context';
import { createCalendarFeedLink, getCalendarFeedStatus, revokeCalendarFeedLink } from '@/lib/legalos/events.functions';

export function CalendarFeedButton() {
  const { firm } = useFirm();
  const firmId = firm?.id ?? '';
  const [open, setOpen] = useState(false);
  if (!firmId) return null;
  return <>
    <Button size="sm" variant="outline" onClick={() => setOpen(true)}><BellRing size={14}/> Phone reminders</Button>
    {open && <CalendarFeedDialog firmId={firmId} onClose={() => setOpen(false)}/>}
  </>;
}

function CalendarFeedDialog({ firmId, onClose }: { firmId: string; onClose: () => void }) {
  const queryClient = useQueryClient();
  const loadStatus = useServerFn(getCalendarFeedStatus);
  const createLink = useServerFn(createCalendarFeedLink);
  const revokeLink = useServerFn(revokeCalendarFeedLink);
  const [token, setToken] = useState('');
  const status = useQuery({ queryKey: ['firm', firmId, 'calendar-feed'], queryFn: () => loadStatus({ data: { firmId } }) });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['firm', firmId, 'calendar-feed'] });
  const create = useMutation({ mutationFn: () => createLink({ data: { firmId } }), onSuccess: async result => { setToken(result.token); await refresh(); }, onError: error => toast.error(error.message) });
  const revoke = useMutation({ mutationFn: () => revokeLink({ data: { firmId } }), onSuccess: async () => { setToken(''); toast.success('Link turned off.'); await refresh(); }, onError: error => toast.error(error.message) });
  const host = typeof window === 'undefined' ? '' : window.location.host;
  const httpsUrl = token ? `${window.location.origin}/api/calendar/${token}.ics` : '';
  const webcalUrl = token ? `webcal://${host}/api/calendar/${token}.ics` : '';
  const copy = async (value: string) => { try { await navigator.clipboard.writeText(value); toast.success('Copied.'); } catch { toast.error('Could not copy. Select the link and copy it by hand.'); } };

  return <Modal title="Phone reminders" onClose={onClose} wide>
    <p>Add your court dates to your phone&rsquo;s own calendar. Each date arrives with alerts a week before, the day before and two hours before.</p>
    {status.isPending ? <p role="status">Checking…</p> : <>
      {token ? <div className="form-stack">
        <div className="notice-band" role="status">This link is shown once. Anyone with it can see your court dates, so keep it private. You can turn it off or make a new one at any time.</div>
        <label>iPhone (one tap)<input className="field" readOnly value={webcalUrl} onFocus={event => event.currentTarget.select()}/></label>
        <Button type="button" variant="outline" onClick={() => copy(webcalUrl)}><Copy size={14}/> Copy iPhone link</Button>
        <label>Any other calendar<input className="field" readOnly value={httpsUrl} onFocus={event => event.currentTarget.select()}/></label>
        <Button type="button" variant="outline" onClick={() => copy(httpsUrl)}><Copy size={14}/> Copy link</Button>
        <h3>How to add it</h3>
        <ul className="muted-copy">
          <li><strong>iPhone:</strong> open the iPhone link on the phone, or go to Settings, Calendar, Accounts, Add Account, Other, Add Subscribed Calendar and paste it. Alerts work.</li>
          <li><strong>Android / Google Calendar:</strong> on a computer, open Google Calendar, Other calendars, From URL, and paste the other link. Google ignores the built-in alerts and can take many hours to refresh, so set that calendar&rsquo;s own notifications in Google Calendar settings.</li>
        </ul>
        <p className="muted-copy">Phones refresh subscribed calendars every so often, not instantly. A date added in the last hour or so may not have reached the phone yet, so Today in LegalOS stays the source of truth.</p>
      </div> : <div className="form-stack">
        {status.data?.active && <div className="notice-band">A link is already active (created {status.data.createdAt ? new Date(status.data.createdAt).toLocaleDateString('en-AU') : 'earlier'}). For safety it can&rsquo;t be shown again. Make a new one to replace it, or turn it off.</div>}
        <Button type="button" disabled={create.isPending} onClick={() => create.mutate()}>{create.isPending ? 'Creating…' : status.data?.active ? 'Make a new link' : 'Create my link'}</Button>
        {status.data?.active && <Button type="button" variant="outline" disabled={revoke.isPending} onClick={() => revoke.mutate()}>Turn off the link</Button>}
      </div>}
      {token && <Button type="button" className="mt-3" variant="ghost" disabled={revoke.isPending} onClick={() => revoke.mutate()}>Turn off this link</Button>}
    </>}
    <p className="muted-copy mt-3">The calendar shows date, time, court, client name and matter reference only. Notes, charges and outcomes are never included. Matters restricted by an ethical wall only appear for people allowed to see them.</p>
  </Modal>;
}
