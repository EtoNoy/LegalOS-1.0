import { useState, type FormEvent } from 'react';
import { createFileRoute } from '@tanstack/react-router';
import { createClient } from '@supabase/supabase-js';

type Firm = { name: string; phone: string | null } | null;

// Public page. Looks the firm up with the publishable key through public_intake_firm, which returns nothing
// unless the firm owner has switched the form on.
export const Route = createFileRoute('/enquire/$firmId')({
  head: () => ({ meta: [{ title: 'Make an enquiry' }, { name: 'robots', content: 'noindex' }] }),
  ssr: false,
  loader: async ({ params }): Promise<Firm> => {
    const url = import.meta.env['VITE_SUPABASE_URL'] as string | undefined;
    const key = import.meta.env['VITE_SUPABASE_PUBLISHABLE_KEY'] as string | undefined;
    if (!url || !key || !/^[0-9a-f-]{36}$/i.test(params.firmId)) return null;
    const supabase = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
    const result = await supabase.rpc('public_intake_firm', { _firm: params.firmId });
    return result.data?.[0] ?? null;
  },
  component: EnquirePage,
});

function EnquirePage() {
  const firm = Route.useLoaderData();
  const { firmId } = Route.useParams();
  const [form, setForm] = useState({ name: '', phone: '', email: '', message: '', urgent: false, website: '' });
  const [state, setState] = useState<'idle' | 'sending' | 'done'>('idle');
  const [error, setError] = useState('');
  const set = (key: keyof typeof form, value: string | boolean) => setForm(current => ({ ...current, [key]: value }));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setState('sending'); setError('');
    try {
      const response = await fetch('/api/enquiry', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ firmId, ...form }) });
      const result = await response.json().catch(() => ({ ok: false, error: 'Something went wrong. Please phone the office.' }));
      if (!result.ok) { setError(result.error ?? 'Something went wrong.'); setState('idle'); return; }
      setState('done');
    } catch { setError('We could not send that. Please check your connection or phone the office.'); setState('idle'); }
  };

  const shell: React.CSSProperties = { maxWidth: 560, margin: '0 auto', padding: '32px 16px', fontFamily: 'system-ui, sans-serif', lineHeight: 1.5 };
  const field: React.CSSProperties = { display: 'block', width: '100%', padding: '10px 12px', fontSize: 16, border: '1px solid #bbb', borderRadius: 6, marginTop: 4, boxSizing: 'border-box' };
  if (!firm) return <main style={shell}><h1>Enquiry form unavailable</h1><p>This form is not available right now. Please contact the office directly.</p></main>;
  if (state === 'done') return <main style={shell}><h1>Thanks, we have your enquiry</h1><p>{firm.name} will contact you as soon as possible.{firm.phone ? <> If it is urgent, please call <a href={`tel:${firm.phone.replace(/[^+\d]/g, '')}`}>{firm.phone}</a>.</> : null}</p></main>;
  return <main style={shell}>
    <h1>{firm.name}</h1>
    <p>Leave your details and we will get back to you. Please do not include sensitive details here. We will talk through your situation when we speak.</p>
    <form onSubmit={submit} style={{ display: 'grid', gap: 14 }}>
      <label>Your name<input style={field} required minLength={2} maxLength={200} autoComplete="name" value={form.name} onChange={e => set('name', e.target.value)}/></label>
      <label>Phone<input style={field} type="tel" maxLength={40} autoComplete="tel" value={form.phone} onChange={e => set('phone', e.target.value)}/></label>
      <label>Email<input style={field} type="email" maxLength={254} autoComplete="email" value={form.email} onChange={e => set('email', e.target.value)}/></label>
      <label>How can we help? (optional)<textarea style={{ ...field, minHeight: 110 }} maxLength={4000} value={form.message} onChange={e => set('message', e.target.value)}/></label>
      <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}><input type="checkbox" checked={form.urgent} onChange={e => set('urgent', e.target.checked)} style={{ marginTop: 5 }}/><span>This is urgent (for example, I have a court date soon or someone has just been arrested)</span></label>
      <div aria-hidden="true" style={{ position: 'absolute', left: '-9999px' }}><label>Leave this empty<input tabIndex={-1} autoComplete="off" value={form.website} onChange={e => set('website', e.target.value)}/></label></div>
      <p style={{ fontSize: 13, color: '#555', margin: 0 }}>Please provide a phone number or an email. Sending this does not make us your lawyers, and nothing here is legal advice.</p>
      {error && <p role="alert" style={{ color: '#b00020', margin: 0 }}>{error}</p>}
      <button type="submit" disabled={state === 'sending'} style={{ padding: '12px 16px', fontSize: 16, borderRadius: 6, border: 0, background: '#1a1a1a', color: '#fff' }}>{state === 'sending' ? 'Sending…' : 'Send enquiry'}</button>
    </form>
  </main>;
}
