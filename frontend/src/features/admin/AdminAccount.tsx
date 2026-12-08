"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { FiKey, FiLock, FiSave, FiShield, FiUser } from "react-icons/fi";
import {
  Badge,
  Button,
  Card,
  DetailGrid,
  DetailItem,
  ErrorState,
  Field,
  Input,
  LoadingBlock,
  PageHeader,
  SectionCard,
  formatDateTime,
  titleCase,
} from "@/components/admin/portal/PortalUI";
import { useAdminAuth } from "@/context/AdminAuthContext";
import { useAsyncData } from "@/hooks/usePortalData";
import { portalAccountApi } from "@/services/adminPortalApi";
import { toast } from "@/components/ui/Toast";
import type { PortalAccount } from "@/types/adminPortal";

export default function AdminAccount() {
  const router = useRouter();
  const { admin, setSession, signOut } = useAdminAuth();
  const { data, loading, error, reload } = useAsyncData(() => portalAccountApi.get().then((response) => response.data), []);
  const [profile, setProfile] = useState<{ name: string; email: string }>({ name: "", email: "" });
  const [savingProfile, setSavingProfile] = useState(false);
  const [passwords, setPasswords] = useState({ currentPassword: "", newPassword: "", confirmPassword: "" });
  const [savingPassword, setSavingPassword] = useState(false);

  useEffect(() => {
    if (data) setProfile({ name: data.name, email: data.email });
  }, [data]);

  const syncSession = (account: PortalAccount) => {
    if (!admin) return;
    setSession({
      ...admin,
      name: account.name,
      email: account.email,
      accountType: account.accountType,
      permissions: account.permissions,
      mfaEnabled: account.mfaEnabled,
      lastLoginAt: account.lastLoginAt,
      createdAt: account.createdAt,
    });
  };

  const saveProfile = async () => {
    if (profile.name.trim().length < 2) {
      toast("Enter your full name.", "error");
      return;
    }
    setSavingProfile(true);
    try {
      const response = await portalAccountApi.update({ name: profile.name.trim(), email: profile.email.trim() });
      syncSession(response.data);
      toast("Profile updated.");
      await reload();
    } catch (caught) {
      toast(caught instanceof Error ? caught.message : "Could not update profile", "error");
    } finally {
      setSavingProfile(false);
    }
  };

  const changePassword = async () => {
    if (passwords.newPassword.length < 12) {
      toast("New password must be at least 12 characters.", "error");
      return;
    }
    if (passwords.newPassword !== passwords.confirmPassword) {
      toast("New passwords do not match.", "error");
      return;
    }
    setSavingPassword(true);
    try {
      await portalAccountApi.changePassword({
        currentPassword: passwords.currentPassword,
        newPassword: passwords.newPassword,
      });
      toast("Password changed. Please sign in again.", "success");
      await signOut();
      router.replace("/admin/login");
    } catch (caught) {
      toast(caught instanceof Error ? caught.message : "Could not change password", "error");
    } finally {
      setSavingPassword(false);
    }
  };

  if (loading && !data) {
    return (
      <Card>
        <LoadingBlock rows={8} />
      </Card>
    );
  }
  if (error || !data) {
    return (
      <Card>
        <ErrorState message={error || "Account unavailable"} onRetry={reload} />
      </Card>
    );
  }

  return (
    <div>
      <PageHeader
        title="My account"
        description="Your administrator profile, permissions and password. Password changes revoke every active session."
      />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <SectionCard title="Profile" description="Shown throughout the admin console">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Full name">
                <Input value={profile.name} maxLength={80} onChange={(event) => setProfile({ ...profile, name: event.target.value })} />
              </Field>
              <Field label="Email">
                <Input type="email" value={profile.email} maxLength={254} onChange={(event) => setProfile({ ...profile, email: event.target.value })} />
              </Field>
            </div>
            <div className="mt-4 flex justify-end">
              <Button icon={<FiSave size={14} />} loading={savingProfile} onClick={saveProfile}>
                Save profile
              </Button>
            </div>
          </SectionCard>

          <SectionCard title="Change password" description="Use at least 12 characters with upper-case, lower-case, a number and a symbol.">
            <div className="space-y-4">
              <Field label="Current password">
                <Input
                  type="password"
                  value={passwords.currentPassword}
                  onChange={(event) => setPasswords({ ...passwords, currentPassword: event.target.value })}
                />
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="New password">
                  <Input
                    type="password"
                    value={passwords.newPassword}
                    onChange={(event) => setPasswords({ ...passwords, newPassword: event.target.value })}
                  />
                </Field>
                <Field label="Confirm new password">
                  <Input
                    type="password"
                    value={passwords.confirmPassword}
                    onChange={(event) => setPasswords({ ...passwords, confirmPassword: event.target.value })}
                  />
                </Field>
              </div>
              <div className="flex items-start gap-2 rounded-lg border border-warning-100 bg-warning-50 p-3 text-xs text-warning-700">
                <FiLock className="mt-0.5 shrink-0" size={14} />
                Changing your password signs you out everywhere, including this browser. You will be asked to sign in again.
              </div>
              <div className="flex justify-end">
                <Button icon={<FiKey size={14} />} loading={savingPassword} onClick={changePassword}>
                  Change password
                </Button>
              </div>
            </div>
          </SectionCard>
        </div>

        <div className="space-y-5">
          <SectionCard title="Identity">
            <DetailGrid>
              <DetailItem label="Name">{data.name}</DetailItem>
              <DetailItem label="Email">{data.email}</DetailItem>
              <DetailItem label="Role">
                <Badge tone={data.accountType === "super_admin" ? "brand" : "neutral"}>
                  {data.accountType === "super_admin" ? "Super Admin" : "Staff Admin"}
                </Badge>
              </DetailItem>
              <DetailItem label="Status">
                <Badge tone={data.status === "active" ? "success" : "danger"}>{titleCase(data.status)}</Badge>
              </DetailItem>
              <DetailItem label="MFA">{data.mfaEnabled ? "Enabled" : "Not enabled"}</DetailItem>
              <DetailItem label="Last login">{data.lastLoginAt ? formatDateTime(data.lastLoginAt) : "—"}</DetailItem>
              <DetailItem label="Created">{formatDateTime(data.createdAt)}</DetailItem>
            </DetailGrid>
          </SectionCard>

          <SectionCard title="Permissions">
            <div className="flex flex-wrap gap-1.5">
              {data.permissions.length ? (
                data.permissions.map((permission) => (
                  <Badge key={permission} tone="neutral">
                    {permission}
                  </Badge>
                ))
              ) : (
                <p className="text-sm text-slate-500">No permissions granted.</p>
              )}
            </div>
            {data.accountType === "super_admin" && (
              <div className="mt-3 flex items-start gap-2 rounded-lg bg-brand-50 p-3 text-xs text-brand-700">
                <FiShield className="mt-0.5 shrink-0" size={14} />
                Super Admin implicitly holds every permission.
              </div>
            )}
          </SectionCard>

          <Card className="p-4">
            <div className="flex items-center gap-2 text-sm font-medium text-slate-800">
              <FiUser size={15} /> Session security
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Manage two-factor authentication and review active sessions on the security page.
            </p>
            <Button
              variant="secondary"
              size="sm"
              className="mt-3"
              onClick={() => router.push("/admin/security")}
            >
              Open security settings
            </Button>
          </Card>
        </div>
      </div>
    </div>
  );
}
