import { useState, type FormEvent } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { ArrowLeft, CheckCircle2, GraduationCap, KeyRound, LogIn, Mail, Send } from "lucide-react";
import { SplitAuthLayout } from "@/components/auth/SplitAuthLayout";
import { Button, Field, Input } from "@/components/ui/primitives";
import { FormAlert, PasswordInput, inputErr } from "@/components/student/AuthParts";
import { useToast } from "@/components/ui/toast";
import { useAuth } from "@/hooks/useAuth";
import { authApi } from "@/lib/api";
import { vEmail, vLoginPassword } from "@/lib/studentValidation";

export default function TeacherLoginPage() {
  const { user, loading, config, refreshUser, logout } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const from = ((useLocation().state ?? {}) as { from?: string }).from;
  const [view, setView] = useState<"login" | "forgot">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);

  if (!loading && user?.role === "teacher") return <Navigate to={from ?? "/teacher"} replace />;

  const switchView = (next: "login" | "forgot") => {
    setView(next);
    setErrors({});
    setFormError(null);
    setSent(false);
  };

  const onLogin = async (e: FormEvent) => {
    e.preventDefault();
    const next = { email: vEmail(email), password: vLoginPassword(password) };
    setErrors(next);
    setFormError(null);
    if (next.email || next.password) return;
    setSubmitting(true);
    try {
      const res = await authApi.login({ email: email.trim(), password });
      if (res.user.role !== "teacher") {
        await logout(); // never keep a non-teacher token or auth cookie from this portal
        setFormError(`This portal is for teachers. Your account is registered as ${res.user.role.replace("_", " ")}.`);
        return;
      }
      await refreshUser();
      toast.success("Signed in successfully");
      navigate(from ?? "/teacher", { replace: true });
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Sign in failed. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };
  const onForgot = async (e: FormEvent) => {
    e.preventDefault();
    const err = vEmail(email);
    setErrors({ email: err });
    setFormError(null);
    if (err) return;
    setSubmitting(true);
    try {
      await authApi.forgotPassword({ email: email.trim() });
      setSent(true);
    } catch (e2) {
      setFormError(e2 instanceof Error ? e2.message : "We couldn't send the reset link. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const instituteName = config?.instituteName?.trim() || "Institute";

  return (
    <SplitAuthLayout
      portalLabel="Teacher Portal"
      portalIcon={<GraduationCap className="h-3.5 w-3.5" />}
      heroGreeting="Hello"
      heroTitle={`${instituteName} Teacher!`}
      heroSubtitle="Manage your classes, batches, study materials, assignments, and notices effortlessly."
      brandName="Tudy"
      title={view === "login" ? "Welcome Back!" : "Reset Password"}
      subtitle={
        view === "login"
          ? "Sign in to manage your classes, batches and notices."
          : "Enter your account email and we'll send you a reset link."
      }
    >

        {view === "login" ? (
          <form onSubmit={onLogin} noValidate className="space-y-4">
            {formError && <FormAlert tone="error">{formError}</FormAlert>}
            <Field label="Email" error={errors.email}>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
                <Input type="email" autoComplete="email" value={email} placeholder="you@example.com" aria-invalid={Boolean(errors.email)} className={`pl-10 text-[13px] ${inputErr(errors.email)}`} onChange={(e) => { setEmail(e.target.value); if (errors.email) setErrors((p) => ({ ...p, email: vEmail(e.target.value) })); }} onBlur={() => setErrors((p) => ({ ...p, email: vEmail(email) }))} />
              </div>
            </Field>
            <Field label="Password" error={errors.password}>
              <PasswordInput autoComplete="current-password" value={password} placeholder="Enter your password" invalid={Boolean(errors.password)} onChange={(e) => { setPassword(e.target.value); if (errors.password) setErrors((p) => ({ ...p, password: vLoginPassword(e.target.value) })); }} onBlur={() => setErrors((p) => ({ ...p, password: vLoginPassword(password) }))} />
            </Field>
            <div className="-mt-1 text-right text-xs"><button type="button" onClick={() => switchView("forgot")} className="cursor-pointer font-semibold text-brand hover:underline">Forgot password?</button></div>
            <Button type="submit" className="w-full" disabled={submitting}><LogIn className="h-4 w-4" />{submitting ? "Signing in…" : "Sign in"}</Button>
          </form>
        ) : sent ? (
          <div className="space-y-5 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-primary/15 text-brand"><CheckCircle2 className="h-6 w-6" /></div>
            <p className="text-sm text-muted">If <strong className="text-ink">{email.trim()}</strong> belongs to a teacher account, a password reset link is on its way.</p>
            <Button variant="secondary" className="w-full" onClick={() => switchView("login")}><ArrowLeft className="h-4 w-4" /> Back to sign in</Button>
          </div>
        ) : (
          <form onSubmit={onForgot} noValidate className="space-y-4">
            {formError && <FormAlert tone="error">{formError}</FormAlert>}
            <Field label="Email" error={errors.email}>
              <div className="relative"><Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" /><Input type="email" autoComplete="email" value={email} placeholder="you@example.com" aria-invalid={Boolean(errors.email)} className={`pl-10 text-[13px] ${inputErr(errors.email)}`} onChange={(e) => { setEmail(e.target.value); if (errors.email) setErrors((p) => ({ ...p, email: vEmail(e.target.value) })); }} /></div>
            </Field>
            <Button type="submit" className="w-full" disabled={submitting}><Send className="h-4 w-4" />{submitting ? "Sending…" : "Send reset link"}</Button>
            <button type="button" onClick={() => switchView("login")} className="mx-auto flex cursor-pointer items-center gap-1.5 text-xs font-semibold text-brand hover:underline"><KeyRound className="h-3.5 w-3.5" /> Back to sign in</button>
          </form>
        )}
    </SplitAuthLayout>
  );
}
