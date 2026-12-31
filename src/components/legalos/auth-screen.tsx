import { Eye, EyeOff, ArrowRight, Pause, Play } from "lucide-react";
import "./auth-screen.css";
import { useState, type FormEvent } from "react";
import { useNavigate, Link } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
export function AuthScreen({ recovery = false }: { recovery?: boolean }) {
  const [visible, setVisible] = useState(false);
  const [paused, setPaused] = useState(false);
  const navigate = useNavigate();
  const [mode, setMode] = useState<"signin" | "register" | "forgot">("signin");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [recoveryReady, setRecoveryReady] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      if (recovery) {
        const hash = new URLSearchParams(window.location.hash.slice(1));
        const recovering =
          recoveryReady ||
          hash.get("type") === "recovery" ||
          sessionStorage.getItem("legalos-recovery") === "true";
        const user = await supabase.auth.getUser();
        if (!recovering || user.error || !user.data.user)
          throw new Error("Open the password reset link from your email first.");
        const result = await supabase.auth.updateUser({ password });
        if (result.error) throw result.error;
        sessionStorage.removeItem("legalos-recovery");
        setRecoveryReady(false);
        setMessage("Your password has been updated.");
        return;
      }
      if (mode === "forgot") {
        const result = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: `${window.location.origin}/reset-password`,
        });
        if (result.error) throw result.error;
        setMessage("If an account exists, a password reset link will be sent to your email.");
      } else if (mode === "register") {
        const result = await supabase.auth.signUp({
          email,
          password,
          options: { emailRedirectTo: window.location.origin, data: { full_name: name } },
        });
        if (result.error) throw result.error;
        if (result.data.session) await navigate({ to: "/" });
        else setMessage("Check your email to confirm your account before signing in.");
      } else {
        const result = await supabase.auth.signInWithPassword({ email, password });
        if (result.error) throw result.error;
        await supabase.rpc("record_sign_in");
        await navigate({ to: "/" });
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Please try again.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <main className="entry" data-paused={paused}>
      <aside className="entry-art">
        <svg viewBox="0 0 700 920" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <defs>
            <linearGradient id="bronze" x1="0" y1="0" x2="1" y2=".55">
              <stop stopColor="#6e4733" />
              <stop offset=".32" stopColor="#ffdfae" />
              <stop offset=".55" stopColor="#996044" />
              <stop offset=".82" stopColor="#efba85" />
              <stop offset="1" stopColor="#482c20" />
            </linearGradient>
          </defs>
          <g fill="none" stroke="url(#bronze)">
            {Array.from({ length: 62 }, (_, i) => {
              const r = 68 + i * 6.8,
                x = 485 - i * 2.9,
                y = 565 - i * 1.7;
              return (
                <path
                  key={i}
                  strokeWidth={i % 6 === 0 ? 2.6 : 1}
                  opacity={0.92 - i * 0.009}
                  d={`M${x - r} 960 V${y} a${r} ${r} 0 0 1 ${2 * r} 0 V960`}
                />
              );
            })}
          </g>
        </svg>
        <div className="entry-brand">
          <b>L</b> LegalOS.
        </div>
        <button
          className="entry-motion"
          aria-label={paused ? "Play animation" : "Pause animation"}
          onClick={() => setPaused(!paused)}
        >
          {paused ? <Play size={15} /> : <Pause size={15} />}
        </button>
      </aside>
      <section className="entry-panel">
        <div className="entry-form">
          <p className="entry-kicker">
            {import.meta.env["VITE_STAGING_REVISION"]
              ? "Staging · " +
                import.meta.env["VITE_STAGING_REVISION"].slice(0, 8) +
                " · Synthetic only"
              : "Firm workspace"}
          </p>
          <h1>
            {recovery
              ? "Reset password"
              : mode === "register"
                ? "Create your account"
                : mode === "forgot"
                  ? "Forgot password"
                  : "Welcome back"}
          </h1>
          <p className="entry-intro">
            {recovery
              ? "Choose a new password for your account."
              : mode === "forgot"
                ? "Enter your email to receive a reset link."
                : mode === "register"
                  ? "Get started with your work email."
                  : "Sign in to your LegalOS account."}
          </p>
          <form className="form-stack" onSubmit={submit}>
            {mode === "register" && !recovery && (
              <label>
                Full name
                <input
                  className="field"
                  required
                  autoComplete="name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </label>
            )}
            {!recovery && (
              <label>
                Email
                <input
                  type="email"
                  className="field"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </label>
            )}
            {(recovery || mode !== "forgot") && (
              <div className="entry-password">
                <label htmlFor="entry-pass">{recovery ? "New password" : "Password"}</label>
                <div>
                  <input
                    id="entry-pass"
                    type={visible ? "text" : "password"}
                    className="field"
                    required
                    minLength={8}
                    autoComplete={
                      mode === "signin" && !recovery ? "current-password" : "new-password"
                    }
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                  <button
                    type="button"
                    aria-label={visible ? "Hide password" : "Show password"}
                    onClick={() => setVisible(!visible)}
                  >
                    {visible ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </div>
            )}
            {message && (
              <p role="status" className="notice-band">
                {message}
              </p>
            )}
            <Button type="submit" disabled={busy}>
              {busy
                ? "Please wait…"
                : recovery
                  ? "Update password"
                  : mode === "register"
                    ? "Register"
                    : mode === "forgot"
                      ? "Send reset link"
                      : "Sign in"}
              <ArrowRight aria-hidden size={17} />
            </Button>
          </form>
          {recovery ? (
            <Link to="/auth" className="text-link">
              Back to sign in
            </Link>
          ) : (
            <div className="auth-actions">
              {(["signin", "register", "forgot"] as const)
                .filter((item) => item !== mode)
                .map((item) => (
                  <Button
                    type="button"
                    disabled={busy}
                    variant="ghost"
                    key={item}
                    onClick={() => {
                      setPassword("");
                      setVisible(false);
                      setMode(item);
                      setMessage("");
                    }}
                  >
                    {item === "register"
                      ? "Create account"
                      : item === "forgot"
                        ? "Forgot password?"
                        : "Sign in"}
                  </Button>
                ))}
            </div>
          )}
        </div>
      </section>
    </main>
  );
}
