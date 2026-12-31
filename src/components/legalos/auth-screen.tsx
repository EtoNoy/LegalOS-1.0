import { Eye, EyeOff, ArrowRight, Pause, Play } from "lucide-react";
import "./auth-screen.css";
import { useRef, useState, type FormEvent } from "react";
import { useNavigate, Link } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
export function AuthScreen({ recovery = false }: { recovery?: boolean }) {
  const [visible, setVisible] = useState(false);
  const [paused, setPaused] = useState(false);
  const art = useRef<HTMLDivElement>(null);
  function move(x: number, y: number) {
    if (paused || !art.current || window.matchMedia("(prefers-reduced-motion: reduce)").matches)
      return;
    art.current.style.setProperty("--dx", String(x));
    art.current.style.setProperty("--dy", String(y));
  }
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
    <main
      className="entry"
      data-paused={paused}
      onPointerMove={(e) => {
        if (e.pointerType !== "touch")
          move((2 * e.clientX) / window.innerWidth - 1, (2 * e.clientY) / window.innerHeight - 1);
      }}
      onPointerLeave={(e) => {
        if (e.pointerType !== "touch") move(0, 0);
      }}
    >
      <aside className="entry-art">
        <div className="entry-scene" ref={art} aria-hidden="true">
          <div className="entry-light" />
          <svg viewBox="0 0 1600 1000" preserveAspectRatio="none">
            <defs>
              <linearGradient id="silk" x1="0" y1="0" x2="1" y2=".3">
                <stop stopColor="#714929" />
                <stop offset=".18" stopColor="#ffd9a0" />
                <stop offset=".38" stopColor="#a3693a" />
                <stop offset=".61" stopColor="#725332" />
                <stop offset=".83" stopColor="#ffdfa9" />
                <stop offset="1" stopColor="#98663a" />
              </linearGradient>
            </defs>
            <g fill="none" stroke="url(#silk)">
              {Array.from({ length: 78 }, (_, i) => (
                <path
                  key={i}
                  opacity={0.16 + 0.62 * Math.sin((Math.PI * i) / 78)}
                  strokeWidth={i % 13 === 0 ? 1.8 : 0.88}
                  d={`M-100 ${50 + i * 8} C ${240 + i * 3} ${130 + i * 12}, ${130 + i * 3} ${1120 - i * 8}, 800 ${850 - i * 6} S ${1240 + i * 2} ${-180 + i * 12}, 1700 ${80 + i * 7}`}
                />
              ))}
            </g>
          </svg>
          <svg viewBox="0 0 1600 1000" preserveAspectRatio="none">
            <g fill="none" stroke="url(#silk)" opacity=".38">
              {Array.from({ length: 42 }, (_, i) => (
                <path
                  key={i}
                  strokeWidth=".86"
                  d={`M-100 ${930 - i * 9} Q 300 ${1120 + i * 6} 810 ${560 - i * 7} T 1700 ${820 + i * 8}`}
                />
              ))}
            </g>
          </svg>
        </div>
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
