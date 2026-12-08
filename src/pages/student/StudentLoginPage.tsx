import { useState, type FormEvent } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { BookOpen, KeyRound, LogIn, LogOut, Mail } from "lucide-react";
import { SplitAuthLayout } from "@/components/auth/SplitAuthLayout";
import { Button, Field, Input } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { useAuth } from "@/hooks/useAuth";
import { useStudentAuth } from "@/hooks/useStudentAuth";
import { AuthLink, AuthShell, FormAlert, PasswordInput, PasswordRules, inputErr } from "@/components/student/AuthParts";
import { hasErrors, vConfirm, vEmail, vLoginPassword, vNewPassword } from "@/lib/studentValidation";

export default function StudentLoginPage() {
  const { config } = useAuth();
  const { account, loading, login, logout, updatePassword } = useStudentAuth();
  const instituteName = config?.instituteName?.trim() || "Institute";
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const state = (location.state ?? {}) as { from?: string; notice?: string };

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [verifiedTempPassword, setVerifiedTempPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const [errors, setErrors] = useState<{
    email?: string;
    password?: string;
    newPassword?: string;
    confirmPassword?: string;
  }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (!loading && account && !account.mustChangePassword) {
    return <Navigate to={state.from ?? "/student"} replace />;
  }

  const mustChange = Boolean(account?.mustChangePassword);

  const onLoginSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const next: typeof errors = {
      email: vEmail(email),
      password: vLoginPassword(password),
    };
    setErrors(next);
    setFormError(null);
    if (hasErrors(next)) return;

    setSubmitting(true);
    try {
      const cleanEmail = email.trim();
      const cleanPassword = password.trim();
      const logged = await login(cleanEmail, cleanPassword);
      if (logged.mustChangePassword) {
        setVerifiedTempPassword(cleanPassword);
        setFormError(null);
        return;
      }
      toast.success("Signed in successfully");
      navigate(state.from ?? "/student", { replace: true });
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Sign in failed. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const onForceChangeSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const next: typeof errors = {
      newPassword: vNewPassword(newPassword),
      confirmPassword: vConfirm(newPassword, confirmPassword),
    };
    setErrors(next);
    setFormError(null);
    if (hasErrors(next)) return;

    setSubmitting(true);
    try {
      await updatePassword(newPassword.trim(), verifiedTempPassword || undefined);
      toast.success("Personal password set! Welcome to the Student Portal.");
      navigate(state.from ?? "/student", { replace: true });
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Failed to update password. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  if (mustChange) {
    return (
      <AuthShell
        title="Set your personal password"
        subtitle="You signed in with a temporary password created by admin. Please create a new personal password before entering the portal."
        footer={
          <button
            type="button"
            onClick={() => {
              setVerifiedTempPassword("");
              setNewPassword("");
              setConfirmPassword("");
              setFormError(null);
              void logout();
            }}
            className="inline-flex items-center gap-1.5 font-semibold text-muted hover:text-ink"
          >
            <LogOut className="h-3.5 w-3.5" /> Sign out and use another account
          </button>
        }
      >
        <form onSubmit={onForceChangeSubmit} noValidate className="space-y-4">
          {formError && <FormAlert tone="error">{formError}</FormAlert>}

          <div className="rounded-xl border border-callout-border bg-callout p-3.5 text-xs text-callout-ink">
            <p className="font-semibold">Password Update Required</p>
            <p className="mt-0.5 text-muted">
              Signed in as <strong className="text-ink">{account?.email}</strong>. You must replace your temporary password to continue.
            </p>
          </div>

          <Field label="New password" error={errors.newPassword}>
            <PasswordInput
              autoComplete="new-password"
              placeholder="Choose a new password"
              value={newPassword}
              invalid={Boolean(errors.newPassword)}
              onChange={(e) => {
                setNewPassword(e.target.value);
                if (errors.newPassword) setErrors((p) => ({ ...p, newPassword: vNewPassword(e.target.value) }));
              }}
              onBlur={() => setErrors((p) => ({ ...p, newPassword: vNewPassword(newPassword) }))}
            />
            <PasswordRules value={newPassword} />
          </Field>

          <Field label="Confirm new password" error={errors.confirmPassword}>
            <PasswordInput
              autoComplete="new-password"
              placeholder="Repeat new password"
              value={confirmPassword}
              invalid={Boolean(errors.confirmPassword)}
              onChange={(e) => {
                setConfirmPassword(e.target.value);
                if (errors.confirmPassword) {
                  setErrors((p) => ({ ...p, confirmPassword: vConfirm(newPassword, e.target.value) }));
                }
              }}
              onBlur={() => setErrors((p) => ({ ...p, confirmPassword: vConfirm(newPassword, confirmPassword) }))}
            />
          </Field>

          <Button type="submit" className="w-full" disabled={submitting}>
            <KeyRound className="h-4 w-4" />
            {submitting ? "Updating password…" : "Set Password & Open Portal"}
          </Button>
        </form>
      </AuthShell>
    );
  }

  return (
    <SplitAuthLayout
      portalLabel="Student Portal"
      portalIcon={<BookOpen className="h-3.5 w-3.5" />}
      heroGreeting="Hello"
      heroTitle={`${instituteName} Student!`}
      heroSubtitle="Access your classes, learning materials, assignments, attendance, and payments in one place."
      brandName="Tudy"
      title="Welcome Back!"
      subtitle={
        <>
          New to the student portal?{" "}
          <AuthLink to="/student/register">Register as a student</AuthLink>
        </>
      }
    >
      <form onSubmit={onLoginSubmit} noValidate className="space-y-4">
        {state.notice && <FormAlert tone="success">{state.notice}</FormAlert>}
        {formError && <FormAlert tone="error">{formError}</FormAlert>}

        <Field label="Email address" error={errors.email}>
          <div className="relative">
            <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
            <Input
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (errors.email) setErrors((p) => ({ ...p, email: vEmail(e.target.value) }));
              }}
              onBlur={() => setErrors((p) => ({ ...p, email: vEmail(email) }))}
              placeholder="you@example.com"
              aria-invalid={Boolean(errors.email)}
              className={`pl-10 text-[13px] ${inputErr(errors.email)}`}
            />
          </div>
        </Field>

        <Field label="Password" error={errors.password}>
          <PasswordInput
            autoComplete="current-password"
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
              if (errors.password) setErrors((p) => ({ ...p, password: vLoginPassword(e.target.value) }));
            }}
            onBlur={() => setErrors((p) => ({ ...p, password: vLoginPassword(password) }))}
            placeholder="Enter your password"
            invalid={Boolean(errors.password)}
          />
        </Field>

        <div className="flex items-center justify-end pt-0.5">
          <Link to="/student/forgot-password" className="text-xs font-semibold text-brand hover:underline">
            Forgot password?
          </Link>
        </div>

        <Button type="submit" className="w-full" disabled={submitting}>
          <LogIn className="h-4 w-4" />
          {submitting ? "Signing in…" : "Sign in"}
        </Button>
      </form>
    </SplitAuthLayout>
  );
}
