import React, { useEffect, useState } from "react";
import { Brand } from "@/components/site/Brand";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { api } from "@/lib/api";
import { loadGoogleIdentityScript, promptGoogleOAuthToken } from "@/lib/googleAuth";
import { ArrowLeft, ArrowRight, Eye, EyeOff, Loader2, Lock, Mail, ShieldCheck, Sparkles, User as UserIcon } from "lucide-react";
import { Link, useLocation } from "wouter";
import { toast } from "sonner";

interface AuthPageProps {
  initialMode?: "login" | "signup";
}

export default function AuthPage({ initialMode = "login" }: AuthPageProps) {
  const [mode, setMode] = useState<"login" | "signup">(initialMode);
  const { user, isAuthenticated, signIn, signUp, signInWithGoogle, signInAsGuest } = useAuth();
  const [, setLocation] = useLocation();

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [loading, setLoading] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [googleClientId, setGoogleClientId] = useState<string | null>(
    (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined)?.trim() || null
  );

  // Extract redirect target from query string
  const searchParams = new URLSearchParams(window.location.search);
  const redirectTarget = searchParams.get("redirect") || "/app";

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  useEffect(() => {
    document.title = `${mode === "login" ? "Sign In" : "Sign Up"} · FITYNX`;
  }, [mode]);

  // If already authenticated, redirect
  useEffect(() => {
    if (isAuthenticated && user) {
      setLocation(redirectTarget);
    }
  }, [isAuthenticated, user, redirectTarget, setLocation]);

  // Discover Google OAuth client ID from server if not bundled via VITE_GOOGLE_CLIENT_ID
  useEffect(() => {
    let active = true;
    api.auth
      .googleConfig()
      .then(cfg => {
        if (!active) return;
        const cid = cfg.clientId || googleClientId;
        if (cid) {
          setGoogleClientId(cid);
          void loadGoogleIdentityScript().catch(() => {});
        }
      })
      .catch(() => {
        if (googleClientId) {
          void loadGoogleIdentityScript().catch(() => {});
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const handleGoogleAuth = async () => {
    if (!googleClientId) {
      toast.info("Google Sign-In requires GOOGLE_CLIENT_ID in server/.env or Vercel Environment Variables.");
      return;
    }

    setGoogleBusy(true);
    try {
      const accessToken = await promptGoogleOAuthToken(googleClientId);
      const res = await signInWithGoogle({ accessToken });
      toast.success(
        res.isNewUser
          ? `Welcome to FITYNX, ${res.user.name}!`
          : `Welcome back, ${res.user.name}.`
      );
      setLocation(redirectTarget);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Google Sign-In failed");
    } finally {
      setGoogleBusy(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    try {
      if (mode === "signup") {
        if (!name.trim()) throw new Error("Please enter your name");
        if (password !== confirmPassword) throw new Error("Passwords do not match");
        if (password.length < 6) throw new Error("Password must be at least 6 characters");

        await signUp({ name: name.trim(), email: email.trim(), password });
        toast.success(`Account created! Welcome to FITYNX, ${name.trim()}.`);
      } else {
        await signIn({ email: email.trim(), password });
        toast.success("Welcome back to your wardrobe studio.");
      }
      setLocation(redirectTarget);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col justify-between">
      {/* Top Header */}
      <header className="border-b border-border/60 bg-background/80 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-[1320px] items-center justify-between px-5 md:px-10">
          <Brand />
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs text-muted-foreground transition-colors hover:text-foreground"
          >
            <ArrowLeft className="size-3.5" /> Back to website
          </Link>
        </div>
      </header>

      {/* Main Container */}
      <main className="flex-1 flex items-center justify-center px-4 py-12 md:py-16">
        <div className="w-full max-w-md">
          {/* Card */}
          <div className="rounded-2xl border border-border bg-card p-6 shadow-xl sm:p-8">
            {/* Header / Tabs */}
            <div className="text-center">
              <span className="inline-flex items-center gap-2 rounded-full border border-border bg-background px-3 py-1 font-mono text-[9px] uppercase tracking-[0.2em] text-muted-foreground">
                <span className="size-1.5 rounded-full bg-[#F26A4B]" />
                Private Wardrobe Studio
              </span>
              <h1 className="mt-4 font-serif text-3xl tracking-[-0.03em] md:text-4xl">
                {mode === "login" ? "Enter Studio." : "Create account."}
              </h1>
              <p className="mt-2 text-xs leading-5 text-muted-foreground">
                {mode === "login"
                  ? "Sign in with your email. If you're new, your account is automatically created on first login."
                  : "Start cataloguing your clothes and composing weather-ready looks in seconds."}
              </p>
            </div>

            {/* Mode Toggle Switch */}
            <div className="mt-6 grid grid-cols-2 gap-1 rounded-xl border border-border bg-accent/40 p-1 text-xs">
              <button
                type="button"
                onClick={() => setMode("login")}
                className={`rounded-lg py-2 font-medium transition-all ${
                  mode === "login"
                    ? "bg-card text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => setMode("signup")}
                className={`rounded-lg py-2 font-medium transition-all ${
                  mode === "signup"
                    ? "bg-card text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                Create Account
              </button>
            </div>

            {/* Continue with Google */}
            <div className="mt-5">
              <Button
                type="button"
                variant="outline"
                disabled={loading || googleBusy}
                onClick={handleGoogleAuth}
                className="w-full h-10 gap-2.5 rounded-xl border-border bg-background hover:bg-accent/50 text-xs font-medium text-foreground"
              >
                {googleBusy ? (
                  <>
                    <Loader2 className="size-4 animate-spin" />
                    <span>Connecting to Google…</span>
                  </>
                ) : (
                  <>
                    <svg className="size-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                      <path
                        fill="#4285F4"
                        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                      />
                      <path
                        fill="#34A853"
                        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                      />
                      <path
                        fill="#EA4335"
                        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                      />
                    </svg>
                    <span>
                      {mode === "signup" ? "Sign up with Google" : "Continue with Google"}
                    </span>
                  </>
                )}
              </Button>

              <div className="relative my-4">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-border/60" />
                </div>
                <div className="relative flex justify-center text-[10px] uppercase tracking-wider">
                  <span className="bg-card px-2 text-muted-foreground">or with email</span>
                </div>
              </div>
            </div>

            {/* Email Form */}
            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === "signup" && (
                <div>
                  <label className="block text-xs font-medium text-foreground">
                    Full name
                  </label>
                  <div className="relative mt-1.5">
                    <UserIcon className="absolute left-3 top-2.5 size-4 text-muted-foreground" />
                    <input
                      type="text"
                      placeholder="e.g. Jane Doe"
                      value={name}
                      onChange={e => setName(e.target.value)}
                      required
                      className="w-full rounded-xl border border-border bg-background pl-9 pr-3 py-2 text-sm text-foreground placeholder:text-muted-foreground/60 focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-foreground">
                  Email address
                </label>
                <div className="relative mt-1.5">
                  <Mail className="absolute left-3 top-2.5 size-4 text-muted-foreground" />
                  <input
                    type="email"
                    placeholder="name@example.com"
                    value={email}
                    onChange={e => setEmail(e.target.value)}
                    required
                    className="w-full rounded-xl border border-border bg-background pl-9 pr-3 py-2 text-sm text-foreground placeholder:text-muted-foreground/60 focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-medium text-foreground">
                    Password
                  </label>
                  {mode === "login" && (
                    <button
                      type="button"
                      onClick={() =>
                        toast.info("Password reset instructions will be sent to your registered email.")
                      }
                      className="text-[11px] text-muted-foreground hover:text-foreground"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <div className="relative mt-1.5">
                  <Lock className="absolute left-3 top-2.5 size-4 text-muted-foreground" />
                  <input
                    type={showPassword ? "text" : "password"}
                    placeholder="••••••••"
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    required
                    className="w-full rounded-xl border border-border bg-background pl-9 pr-10 py-2 text-sm text-foreground placeholder:text-muted-foreground/60 focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-2.5 text-muted-foreground hover:text-foreground"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                  >
                    {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                  </button>
                </div>
              </div>

              {mode === "signup" && (
                <div>
                  <label className="block text-xs font-medium text-foreground">
                    Confirm password
                  </label>
                  <div className="relative mt-1.5">
                    <Lock className="absolute left-3 top-2.5 size-4 text-muted-foreground" />
                    <input
                      type={showPassword ? "text" : "password"}
                      placeholder="••••••••"
                      value={confirmPassword}
                      onChange={e => setConfirmPassword(e.target.value)}
                      required
                      className="w-full rounded-xl border border-border bg-background pl-9 pr-3 py-2 text-sm text-foreground placeholder:text-muted-foreground/60 focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
                    />
                  </div>
                </div>
              )}

              {mode === "login" && (
                <div className="flex items-center gap-2 pt-1">
                  <input
                    type="checkbox"
                    id="remember-me"
                    checked={rememberMe}
                    onChange={e => setRememberMe(e.target.checked)}
                    className="rounded border-border text-primary focus:ring-primary"
                  />
                  <label htmlFor="remember-me" className="text-xs text-muted-foreground">
                    Remember me on this browser
                  </label>
                </div>
              )}

              <Button type="submit" disabled={loading} className="mt-2 w-full">
                {loading ? (
                  <span className="flex items-center gap-2">
                    <Loader2 className="size-4 animate-spin" />
                    Processing...
                  </span>
                ) : mode === "login" ? (
                  <span className="flex items-center gap-2">
                    Sign in to Studio <ArrowRight className="size-4" />
                  </span>
                ) : (
                  <span className="flex items-center gap-2">
                    Create account &amp; enter <ArrowRight className="size-4" />
                  </span>
                )}
              </Button>

              <div className="relative my-3">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-border/60" />
                </div>
                <div className="relative flex justify-center text-[10px] uppercase tracking-wider">
                  <span className="bg-card px-2 text-muted-foreground">or</span>
                </div>
              </div>

              <Button
                type="button"
                variant="outline"
                disabled={loading}
                onClick={async () => {
                  setLoading(true);
                  try {
                    await signInAsGuest();
                    toast.success("Welcome! Entered as guest with private storage.");
                    setLocation(redirectTarget);
                  } catch (err) {
                    toast.error("Could not start guest session");
                  } finally {
                    setLoading(false);
                  }
                }}
                className="w-full gap-2 border-border hover:border-primary hover:bg-primary/5 text-xs h-9"
              >
                <Sparkles className="size-3.5 text-[#F26A4B]" />
                Continue as Guest (Instant Access)
              </Button>
            </form>

            {/* Privacy note */}
            <div className="mt-5 flex items-start gap-2 rounded-xl bg-accent/30 p-3 text-[11px] leading-4 text-muted-foreground">
              <ShieldCheck className="mt-0.5 size-4 shrink-0 text-[#F26A4B]" />
              <span>
                Your wardrobe data, garment photos, and saved outfits are securely linked to your account.
              </span>
            </div>
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className="border-t border-border/40 py-6 text-center text-xs text-muted-foreground">
        <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1">
          <span>© {new Date().getFullYear()} FITYNX — Private AI Wardrobe Studio</span>
          <Link href="/privacy" className="hover:text-foreground underline-offset-4 hover:underline">
            Privacy Policy
          </Link>
          <Link href="/terms" className="hover:text-foreground underline-offset-4 hover:underline">
            Terms of Service
          </Link>
        </div>
      </footer>
    </div>
  );
}
