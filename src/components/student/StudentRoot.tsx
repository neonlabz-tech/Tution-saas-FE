import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Navigate, Outlet, useLocation } from "react-router-dom";
import { KeyRound, LogOut, ShieldAlert } from "lucide-react";
import { Button, Field } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { StudentAuthProvider, useStudentAuth } from "@/hooks/useStudentAuth";
import { StudentDataProvider } from "@/hooks/useStudentData";
import { AuthShell, FormAlert, PasswordInput, PasswordRules } from "@/components/student/AuthParts";
import { hasErrors, vConfirm, vNewPassword } from "@/lib/studentValidation";

function ForcePasswordChangeGate() {
  const { account, updatePassword, logout } = useStudentAuth();
  const toast = useToast();
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [errors, setErrors] = useState<{ newPassword?: string; confirmPassword?: string }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const next = {
      newPassword: vNewPassword(newPassword),
      confirmPassword: vConfirm(newPassword, confirmPassword),
    };
    setErrors(next);
    setFormError(null);
    if (hasErrors(next)) return;

    setSubmitting(true);
    try {
      await updatePassword(newPassword.trim());
      toast.success("Password updated! Welcome to the Student Portal.");
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Failed to update password. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthShell
      title="Set your personal password"
      subtitle="You signed in with a temporary password created by admin. You must set a personal password before opening the portal."
      footer={
        <button
          type="button"
          onClick={() => void logout()}
          className="inline-flex items-center gap-1.5 font-semibold text-muted hover:text-ink"
        >
          <LogOut className="h-3.5 w-3.5" /> Sign out
        </button>
      }
    >
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        {formError && <FormAlert tone="error">{formError}</FormAlert>}

        <div className="flex items-start gap-2.5 rounded-xl border border-[#345BC1]/20 bg-[#EDF4FF] p-3.5 text-xs text-[#172D66] dark:border-[#374FA7]/40 dark:bg-[#182235] dark:text-[#93B4FF]">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#345BC1] dark:text-[#79C8FA]" />
          <div>
            <p className="font-semibold">Security Requirement</p>
            <p className="mt-0.5 leading-relaxed text-muted">
              Signed in as <strong className="text-ink">{account?.email}</strong>. Choose your personal password below to unlock your dashboard.
            </p>
          </div>
        </div>

        <Field label="New password" error={errors.newPassword}>
          <PasswordInput
            autoComplete="new-password"
            placeholder="Create your new password"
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
            placeholder="Repeat your new password"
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
          {submitting ? "Updating…" : "Set Password & Open Portal"}
        </Button>
      </form>
    </AuthShell>
  );
}

/** Layout route for everything under /student: scopes the student providers away from the admin app. */
export function StudentRoot() {
  return (
    <StudentAuthProvider>
      <StudentDataProvider>
        <Outlet />
      </StudentDataProvider>
    </StudentAuthProvider>
  );
}

export function RequireStudent({ children }: { children: ReactNode }) {
  const { account, loading, refreshAccount } = useStudentAuth();
  const location = useLocation();
  const [slowNotice, setSlowNotice] = useState("");
  const [showRetry, setShowRetry] = useState(false);

  useEffect(() => {
    if (!loading) {
      setSlowNotice("");
      setShowRetry(false);
      return;
    }

    const t1 = setTimeout(() => {
      setSlowNotice("Connecting to server and verifying session...");
    }, 3000);
    const t2 = setTimeout(() => {
      setSlowNotice("Server is waking up from idle, please hold on...");
    }, 7000);
    const t3 = setTimeout(() => {
      setSlowNotice("Session verification is taking longer than expected.");
      setShowRetry(true);
    }, 12000);

    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      clearTimeout(t3);
    };
  }, [loading]);

  if (loading) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-canvas p-6">
        <div className="w-full max-w-md space-y-5 rounded-3xl border border-line bg-surface p-6 text-center shadow-card">
          <div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
          <div className="space-y-1.5">
            <p className="text-sm font-semibold text-ink">Verifying student session...</p>
            {slowNotice && <p className="animate-pulse text-xs text-muted">{slowNotice}</p>}
          </div>
          <div className="space-y-2.5 pt-1">
            <div className="h-3 w-3/4 mx-auto animate-pulse rounded-full bg-surface-2" />
            <div className="h-3 w-1/2 mx-auto animate-pulse rounded-full bg-surface-2" />
          </div>
          {showRetry && (
            <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setShowRetry(false);
                  setSlowNotice("Retrying session verification...");
                  void refreshAccount();
                }}
                className="cursor-pointer rounded-xl bg-primary px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition hover:opacity-90"
              >
                Retry Verification
              </button>
              <button
                type="button"
                onClick={() => {
                  window.location.href = "/student/login";
                }}
                className="cursor-pointer rounded-xl bg-surface-2 px-3.5 py-2 text-xs font-medium text-muted transition hover:text-ink"
              >
                Return to Login
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }
  if (!account) {
    return <Navigate to="/student/login" replace state={{ from: location.pathname + location.search }} />;
  }
  if (account.mustChangePassword) {
    return <ForcePasswordChangeGate />;
  }
  return <>{children}</>;
}
