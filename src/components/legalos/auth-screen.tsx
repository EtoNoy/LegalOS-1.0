import { useState, type FormEvent } from 'react';
import { useNavigate, Link } from '@tanstack/react-router';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
export function AuthScreen({ recovery = false }: { recovery?: boolean }) {
  const navigate = useNavigate();
  const [mode, setMode] = useState<'signin' | 'register' | 'forgot'>('signin');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [recoveryReady, setRecoveryReady] = useState(false);
  const [email, setEmail] = useState(''); const [password, setPassword] = useState(''); const [name, setName] = useState('');
  const submit = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true); setMessage('');
    try {
      if (recovery) {
        const hash = new URLSearchParams(window.location.hash.slice(1));
        const recovering = recoveryReady || hash.get('type') === 'recovery' || sessionStorage.getItem('legalos-recovery') === 'true';
        const user = await supabase.auth.getUser();
        if (!recovering || user.error || !user.data.user) throw new Error('Open the password reset link from your email first.');
        const result = await supabase.auth.updateUser({ password }); if (result.error) throw result.error;
        sessionStorage.removeItem('legalos-recovery'); setRecoveryReady(false); setMessage('Your password has been updated.'); return;
      }
      if (mode === 'forgot') {
        const result = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}/reset-password` }); if (result.error) throw result.error;
        setMessage('If an account exists, a password reset link will be sent to your email.');
      } else if (mode === 'register') {
        const result = await supabase.auth.signUp({ email, password, options: { emailRedirectTo: window.location.origin, data: { full_name: name } } }); if (result.error) throw result.error;
        if (result.data.session) await navigate({ to: '/' }); else setMessage('Check your email to confirm your account before signing in.');
      } else {
        const result = await supabase.auth.signInWithPassword({ email, password }); if (result.error) throw result.error;
        await supabase.rpc('record_sign_in'); await navigate({ to: '/' });
      }
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Please try again.'); } finally { setBusy(false); }
  };
  return <main className="auth-page"><div className="auth-form"><p className="eyebrow">LEGALOS / FRONTLINE LAWYERS</p><h1>{recovery ? 'Reset password' : mode === 'register' ? 'Create your account' : mode === 'forgot' ? 'Forgot password' : 'Welcome back'}</h1><form className="form-stack" onSubmit={submit}>
    {mode === 'register' && !recovery && <label>Full name<input className="field" required autoComplete="name" value={name} onChange={e => setName(e.target.value)}/></label>}
    {!recovery && <label>Email<input type="email" className="field" required autoComplete="email" value={email} onChange={e => setEmail(e.target.value)}/></label>}
    {(recovery || mode !== 'forgot') && <label>{recovery ? 'New password' : 'Password'}<input type="password" className="field" required minLength={8} autoComplete={mode === 'signin' && !recovery ? 'current-password' : 'new-password'} value={password} onChange={e => setPassword(e.target.value)}/></label>}
    {message && <p role="status" className="notice-band">{message}</p>}
    <Button type="submit" disabled={busy}>{busy ? 'Please wait…' : recovery ? 'Update password' : mode === 'register' ? 'Register' : mode === 'forgot' ? 'Send reset link' : 'Sign in'}</Button>
  </form>{recovery ? <Link to="/auth" className="text-link">Back to sign in</Link> : <div className="auth-actions">{(['signin','register','forgot'] as const).filter(item => item !== mode).map(item => <Button variant="ghost" key={item} onClick={() => { setMode(item); setMessage(''); }}>{item === 'register' ? 'Create account' : item === 'forgot' ? 'Forgot password?' : 'Sign in'}</Button>)}</div>}</div></main>;
}
