"use client";

import React, { useState, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import { useAuth } from "@/lib/auth-context";
import { sanitizeRedirectPath } from "@/lib/auth-redirect";
import { Button } from "@/components/ui";
import { HelpTrigger } from "@/components/help";
import { PageInfo } from "@/components/layout";
import { BrandLogo } from "@/components/brand";
import { Eye, EyeOff } from "lucide-react";

/**
 * UX convenience only: selecting a role fills the matching role login ID. Authorization is never
 * decided here — the role is bound to the account on the server and applied from the signed JWT.
 */
const SF_LOGIN_ROLES: Array<{ role: string; loginId: string; label: string }> = [
  { role: "admin", loginId: "ALGOIQ", label: "Admin" },
  { role: "risk_approver", loginId: "sf.risk_approver", label: "Risk Approver (Maker-Checker)" },
  { role: "trader", loginId: "sf.trader", label: "Trader" },
  { role: "analyst", loginId: "sf.analyst", label: "Analyst" },
  { role: "viewer", loginId: "sf.viewer", label: "Viewer" },
];

function LoginForm() {
  const { login } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [loginId, setLoginId] = useState("");
  const [selectedRole, setSelectedRole] = useState("");
  const [password, setPassword] = useState("");
  const passwordRef = React.useRef<HTMLInputElement | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [shakeKey, setShakeKey] = useState(0);
  const [showPassword, setShowPassword] = useState(false);
  const [capsLockOn, setCapsLockOn] = useState(false);
  const loginIdRef = React.useRef<HTMLInputElement | null>(null);

  const redirectTo = sanitizeRedirectPath(searchParams.get("redirect"));
  const hasReturnPath = Boolean(searchParams.get("redirect"));

  const describeLoginError = (err: any): string => {
    const raw = String(err?.message || "").trim();
    if (/\b429\b|too many|rate limit/i.test(raw)) {
      return "Too many sign-in attempts. Please wait about a minute and try again.";
    }
    if (/locked/i.test(raw)) {
      return raw || "This account is locked. Ask an administrator to unlock it.";
    }
    if (!raw || /401|unauthorized|invalid credentials/i.test(raw)) {
      return "Invalid Login ID or password. Check your credentials and try again.";
    }
    return raw;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    setError("");
    setLoading(true);
    try {
      await login(loginId, password);
      router.push(redirectTo);
    } catch (err: any) {
      setError(describeLoginError(err));
      setShakeKey((k) => k + 1);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative min-h-screen flex items-center justify-center overflow-hidden bg-background">
      <div className="absolute inset-0 bg-radial-glow" />
      <div className="absolute inset-0 bg-grid-pattern-light opacity-30" />

      <motion.div
        key={shakeKey}
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ type: "spring", stiffness: 260, damping: 25 }}
        className="relative w-full max-w-sm"
      >
        <div className="absolute -inset-1 rounded-xl bg-gradient-to-br from-primary/20 via-transparent to-accent/20 blur-xl" />
        <div className="relative rounded-xl border border-border/50 bg-card p-6 backdrop-blur-sm">
          {/* Brand logo */}
          <div className="mb-6 text-center">
            <motion.h1
              className="mx-auto mb-3 flex justify-center"
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ type: "spring", stiffness: 300, damping: 22, delay: 0.1 }}
            >
              <BrandLogo
                size={48}
                className="text-lg font-semibold"
              />
            </motion.h1>
            <motion.p
              className="mt-0.5 text-sm text-muted-foreground"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.3 }}
            >
              Sign in to your account
            </motion.p>
            <div className="mt-1 flex items-center justify-center gap-2 text-sm text-muted-foreground">
              <span className="inline-flex items-center gap-1">
                Sign-in help
                <HelpTrigger topicId="login" />
              </span>
              <PageInfo
                label="About signing in"
                description="Select a role to auto-fill the matching Login ID, or type any support/account Login ID manually. Permissions come from the server-side role bound to the account. Locked or rate-limited accounts show a specific message below and may need an administrator."
              />
            </div>
            {hasReturnPath ? (
              <p className="mt-2 rounded-md border border-border/50 bg-muted/30 px-2 py-1 text-meta text-muted-foreground">
                After signing in you will return to <span className="font-mono text-foreground">{redirectTo}</span>.
              </p>
            ) : null}
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <AnimatePresence mode="wait">
              {error && (
                <motion.div
                  key="error"
                  role="alert"
                  aria-live="assertive"
                  initial={{ opacity: 0, y: -5, height: 0 }}
                  animate={{ opacity: 1, y: 0, height: "auto" }}
                  exit={{ opacity: 0, y: -5, height: 0 }}
                  className="rounded-lg border border-destructive/20 bg-destructive/10 px-3 py-2"
                >
                  <div className="flex items-start gap-2">
                    <svg className="mt-0.5 h-3.5 w-3.5 shrink-0 text-destructive" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                      <circle cx="12" cy="12" r="10" /><line x1="15" y1="9" x2="9" y2="15" /><line x1="9" y1="9" x2="15" y2="15" />
                    </svg>
                    <div>
                      <p className="text-sm text-destructive">{error}</p>
                      {/locked|rate|too many|attempt/i.test(error) ? (
                        <p className="mt-0.5 text-meta text-muted-foreground">
                          If you are blocked, wait for the retry window or contact an administrator to unlock the account.
                        </p>
                      ) : null}
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            <motion.div
              className="space-y-1.5"
              initial={{ opacity: 0, x: -10 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: 0.33 }}
            >
              <label htmlFor="loginRole" className="text-sm font-medium text-muted-foreground">
                Login as role <span className="font-normal">(optional — fills Login ID)</span>
              </label>
              <select
                id="loginRole"
                value={selectedRole}
                onChange={(e) => {
                  const role = e.target.value;
                  setSelectedRole(role);
                  setError("");
                  const match = SF_LOGIN_ROLES.find((r) => r.role === role);
                  if (match) {
                    setLoginId(match.loginId);
                    setPassword("");
                    requestAnimationFrame(() => passwordRef.current?.focus());
                  }
                }}
                className="w-full rounded-lg border border-input bg-background/50 px-3 py-2 text-sm transition-all duration-200 focus:border-primary/50 focus:outline-none focus:ring-2 focus:ring-primary/20"
                aria-describedby="loginRoleHint"
              >
                <option value="">Select a role (auto-fills Login ID)</option>
                {SF_LOGIN_ROLES.map((r) => (
                  <option key={r.role} value={r.role}>
                    {r.label} — {r.loginId}
                  </option>
                ))}
              </select>
              <p id="loginRoleHint" className="text-meta leading-5 text-muted-foreground">
                Role is bound to the account on the server; selecting a role only fills the Login ID. Support or custom accounts can be typed manually below — permissions always come from the account&apos;s actual role.
              </p>
            </motion.div>

            <motion.div
              className="space-y-1.5"
              initial={{ opacity: 0, x: -10 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: 0.35 }}
            >
              <label htmlFor="loginId" className="text-sm font-medium text-muted-foreground">
                Login ID
              </label>
              <input
                ref={loginIdRef}
                id="loginId"
                type="text"
                autoFocus
                autoComplete="username"
                value={loginId}
                onChange={(e) => {
                  const v = e.target.value;
                  setLoginId(v);
                  if (selectedRole) {
                    const match = SF_LOGIN_ROLES.find((r) => r.role === selectedRole);
                    if (!match || match.loginId.toLowerCase() !== v.trim().toLowerCase()) setSelectedRole("");
                  }
                }}
                className="w-full rounded-lg border border-input bg-background/50 px-3 py-2 text-sm transition-all duration-200 placeholder:text-muted-foreground/80 focus:border-primary/50 focus:outline-none focus:ring-2 focus:ring-primary/20"
                placeholder="ALGOIQ"
                required
              />
            </motion.div>

            <motion.div
              className="space-y-1.5"
              initial={{ opacity: 0, x: -10 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: 0.4 }}
            >
              <label htmlFor="password" className="text-sm font-medium text-muted-foreground">
                Password
              </label>
              <div className="relative">
                <input
                  ref={passwordRef}
                  id="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  onKeyUp={(e) => setCapsLockOn(Boolean(e.getModifierState?.("CapsLock")))}
                  onKeyDown={(e) => setCapsLockOn(Boolean(e.getModifierState?.("CapsLock")))}
                  onBlur={() => setCapsLockOn(false)}
                  aria-describedby={capsLockOn ? "caps-lock-warning" : undefined}
                  className="w-full rounded-lg border border-input bg-background/50 px-3 py-2 pr-10 text-sm transition-all duration-200 placeholder:text-muted-foreground/80 focus:border-primary/50 focus:outline-none focus:ring-2 focus:ring-primary/20"
                  placeholder="Enter your password"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((value) => !value)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  aria-pressed={showPassword}
                  title={showPassword ? "Hide password" : "Show password"}
                  className="absolute right-2 top-1/2 inline-flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
                </button>
              </div>
              {capsLockOn ? (
                <p id="caps-lock-warning" role="status" className="text-meta text-accent">
                  Caps Lock appears to be on.
                </p>
              ) : null}
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 5 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.5 }}
            >
              <Button
                type="submit"
                className="relative w-full overflow-hidden"
                disabled={loading}
                aria-busy={loading}
              >
                {loading ? (
                  <span className="flex items-center gap-2">
                    <svg className="h-4 w-4 animate-spin" viewBox="0 0 24 24" fill="none">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                    </svg>
                    Signing in...
                  </span>
                ) : (
                  "Sign In"
                )}
              </Button>
            </motion.div>
          </form>

          <motion.div
            className="mt-4 space-y-1 text-center text-meta text-muted-foreground"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.6 }}
          >
            <p>Account locked or password forgotten? Ask an administrator to unlock or reset it.</p>
            <p>ALGO Strategy Factory v2.0 &mdash; Options Strategy Factory</p>
          </motion.div>
        </div>
      </motion.div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={
      <div className="relative min-h-screen flex items-center justify-center bg-background">
        <div className="animate-pulse text-sm text-muted-foreground">Loading...</div>
      </div>
    }>
      <LoginForm />
    </Suspense>
  );
}
