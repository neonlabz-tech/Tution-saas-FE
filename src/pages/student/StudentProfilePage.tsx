import { useState, type FormEvent } from "react";
import { BookOpen, KeyRound, Mail, MapPin, Phone, ShieldCheck, User } from "lucide-react";
import { Avatar, Badge, Button, Card, CardHeader, Field, InfoRow, PageHeader, StatusBadge } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { DataGate } from "@/components/student/states";
import { FormAlert, PasswordInput, PasswordRules } from "@/components/student/AuthParts";
import { useStudentAuth } from "@/hooks/useStudentAuth";
import { useStudentData } from "@/hooks/useStudentData";
import { hasErrors, vConfirm, vLoginPassword, vNewPassword } from "@/lib/studentValidation";
import { fmtDate, fmtLKR } from "@/lib/utils";

export default function StudentProfilePage() {
  const { account, updatePassword } = useStudentAuth();
  const { data, loading, error, reload } = useStudentData();
  const toast = useToast();

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [errors, setErrors] = useState<{
    currentPassword?: string;
    newPassword?: string;
    confirmPassword?: string;
  }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const onChangePassword = async (e: FormEvent) => {
    e.preventDefault();
    const next = {
      currentPassword: vLoginPassword(currentPassword),
      newPassword: vNewPassword(newPassword),
      confirmPassword: vConfirm(newPassword, confirmPassword),
    };
    setErrors(next);
    setFormError(null);
    if (hasErrors(next)) return;

    setSubmitting(true);
    try {
      await updatePassword(newPassword.trim(), currentPassword.trim());
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setErrors({});
      toast.success("Password updated successfully");
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Could not update password. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const profile = data?.profile;

  return (
    <DataGate loading={loading} error={error} linked={data?.linked} data={data} onRetry={reload} cards={2}>
      {data && profile && (
        <>
          <PageHeader
            title="My Profile"
            description="View your student details, enrolled modules, and manage your account password."
          />

          <div className="grid min-w-0 gap-6 lg:grid-cols-2">
            {/* Profile & Enrollment Info */}
            <Card className="min-w-0 overflow-hidden">
              <CardHeader title="Student details" subtitle="Personal & enrollment information" />
              <div className="space-y-5 p-5">
                <div className="flex flex-wrap items-center gap-4">
                  <Avatar name={profile.fullName} size="lg" />
                  <div className="min-w-0 flex-1">
                    <h3 className="truncate font-heading text-lg font-extrabold">{profile.fullName}</h3>
                    <p className="num text-xs text-muted">{profile.id}</p>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <StatusBadge status={profile.status} />
                      <Badge tone="primary">{profile.batch}</Badge>
                    </div>
                  </div>
                </div>

                <div className="rounded-2xl border border-line p-4">
                  <InfoRow label="Email">
                    <span className="inline-flex items-center gap-1.5 break-all">
                      <Mail className="h-3.5 w-3.5 shrink-0 text-muted" />
                      {profile.email || account?.email}
                    </span>
                  </InfoRow>
                  <InfoRow label="Phone">
                    <span className="num inline-flex items-center gap-1.5">
                      <Phone className="h-3.5 w-3.5 shrink-0 text-muted" />
                      {profile.phone}
                    </span>
                  </InfoRow>
                  <InfoRow label="Date of birth">{fmtDate(profile.dob)}</InfoRow>
                  <InfoRow label="Address">
                    <span className="inline-flex items-center gap-1.5">
                      <MapPin className="h-3.5 w-3.5 shrink-0 text-muted" />
                      {profile.address}
                    </span>
                  </InfoRow>
                  <InfoRow label="Guardian">
                    <span className="inline-flex items-center gap-1.5">
                      <User className="h-3.5 w-3.5 shrink-0 text-muted" />
                      {profile.guardianName} · <span className="num">{profile.guardianPhone}</span>
                    </span>
                  </InfoRow>
                  <InfoRow label="Enrolled">{fmtDate(profile.enrollmentDate)}</InfoRow>
                </div>

                <div>
                  <h4 className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-muted">
                    <BookOpen className="h-3.5 w-3.5" /> Registered modules ({data.modules.length})
                  </h4>
                  {data.modules.length === 0 ? (
                    <p className="text-sm text-muted">No modules enrolled.</p>
                  ) : (
                    <div className="space-y-2">
                      {data.modules.map((m) => (
                        <div key={m.id} className="flex items-center justify-between gap-3 rounded-xl bg-surface-2 px-3.5 py-2.5">
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold">{m.name}</p>
                            <p className="num text-[11px] text-muted">{m.code}</p>
                          </div>
                          <span className="num shrink-0 text-sm font-semibold">{fmtLKR(m.fee)}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </Card>

            {/* Change Password */}
            <Card className="min-w-0 overflow-hidden">
              <CardHeader
                title="Change password"
                subtitle="Update your student portal login password"
                action={
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/10 text-brand">
                    <ShieldCheck className="h-4 w-4" />
                  </span>
                }
              />
              <form onSubmit={onChangePassword} noValidate className="space-y-4 p-5">
                {formError && <FormAlert tone="error">{formError}</FormAlert>}

                <Field label="Current password" error={errors.currentPassword}>
                  <PasswordInput
                    autoComplete="current-password"
                    placeholder="Enter your current password"
                    value={currentPassword}
                    invalid={Boolean(errors.currentPassword)}
                    onChange={(e) => {
                      setCurrentPassword(e.target.value);
                      if (errors.currentPassword) {
                        setErrors((p) => ({ ...p, currentPassword: vLoginPassword(e.target.value) }));
                      }
                    }}
                    onBlur={() => setErrors((p) => ({ ...p, currentPassword: vLoginPassword(currentPassword) }))}
                  />
                </Field>

                <Field label="New password" error={errors.newPassword}>
                  <PasswordInput
                    autoComplete="new-password"
                    placeholder="Choose a new password"
                    value={newPassword}
                    invalid={Boolean(errors.newPassword)}
                    onChange={(e) => {
                      setNewPassword(e.target.value);
                      if (errors.newPassword) {
                        setErrors((p) => ({ ...p, newPassword: vNewPassword(e.target.value) }));
                      }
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
                    onBlur={() =>
                      setErrors((p) => ({ ...p, confirmPassword: vConfirm(newPassword, confirmPassword) }))
                    }
                  />
                </Field>

                <div className="pt-2">
                  <Button type="submit" disabled={submitting}>
                    <KeyRound className="h-4 w-4" />
                    {submitting ? "Updating password…" : "Update Password"}
                  </Button>
                </div>
              </form>
            </Card>
          </div>
        </>
      )}
    </DataGate>
  );
}
