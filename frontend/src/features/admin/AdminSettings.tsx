"use client";

import { useEffect, useMemo, useState } from "react";
import { FiPlus, FiRefreshCw, FiSave, FiTrash2 } from "react-icons/fi";
import {
  Button,
  Card,
  ErrorState,
  Field,
  Input,
  LoadingBlock,
  PageHeader,
  SectionCard,
  Select,
  Textarea,
  Toggle,
  formatDateTime,
  titleCase,
} from "@/components/admin/portal/PortalUI";
import { useAsyncData } from "@/hooks/usePortalData";
import { portalSettingsApi } from "@/services/adminPortalApi";
import { toast } from "@/components/ui/Toast";
import type { PortalSettings, PortalReportPriority } from "@/types/adminPortal";

type SettingsForm = Omit<PortalSettings, "id" | "updatedAt">;

function toForm(settings: PortalSettings): SettingsForm {
  return JSON.parse(JSON.stringify(settings)) as SettingsForm;
}

export default function AdminSettings() {
  const { data, loading, error, reload } = useAsyncData(() => portalSettingsApi.get().then((response) => response.data), []);
  const [form, setForm] = useState<SettingsForm | null>(null);
  const [initial, setInitial] = useState<string>("");
  const [saving, setSaving] = useState(false);
  const [confirmText, setConfirmText] = useState("");

  useEffect(() => {
    if (data) {
      setForm(toForm(data));
      setInitial(JSON.stringify(toForm(data)));
      setConfirmText("");
    }
  }, [data]);

  const sensitive = useMemo(() => {
    if (!form) return false;
    const original = JSON.parse(initial || "{}") as Partial<SettingsForm>;
    return (
      JSON.stringify(form.security) !== JSON.stringify(original.security) ||
      form.platform.maintenanceMode !== original.platform?.maintenanceMode
    );
  }, [form, initial]);

  if (loading && !form) {
    return (
      <Card>
        <LoadingBlock rows={10} />
      </Card>
    );
  }
  if (error || !form) {
    return (
      <Card>
        <ErrorState message={error || "Settings unavailable"} onRetry={reload} />
      </Card>
    );
  }

  const patch = <K extends keyof SettingsForm>(key: K, value: SettingsForm[K]) =>
    setForm((current) => (current ? { ...current, [key]: value } : current));

  const patchPlatform = (value: Partial<SettingsForm["platform"]>) =>
    setForm((current) => (current ? { ...current, platform: { ...current.platform, ...value } } : current));

  const patchNotifications = (value: Partial<SettingsForm["notifications"]>) =>
    setForm((current) => (current ? { ...current, notifications: { ...current.notifications, ...value } } : current));

  const patchModeration = (value: Partial<SettingsForm["moderation"]>) =>
    setForm((current) => (current ? { ...current, moderation: { ...current.moderation, ...value } } : current));

  const patchDeadlineHours = (priority: "critical" | "high" | "medium" | "low", hours: number) =>
    setForm((current) =>
      current
        ? {
            ...current,
            moderation: {
              ...current.moderation,
              reportDeadlineHours: {
                critical: current.moderation.reportDeadlineHours?.critical ?? 24,
                high: current.moderation.reportDeadlineHours?.high ?? 48,
                medium: current.moderation.reportDeadlineHours?.medium ?? 72,
                low: current.moderation.reportDeadlineHours?.low ?? 168,
                [priority]: hours,
              },
            },
          }
        : current,
    );

  const patchJarvis = (value: Partial<SettingsForm["jarvis"]>) =>
    setForm((current) => (current ? { ...current, jarvis: { ...current.jarvis, ...value } } : current));

  const patchSecurity = (value: Partial<SettingsForm["security"]>) =>
    setForm((current) => (current ? { ...current, security: { ...current.security, ...value } } : current));

  const save = async () => {
    if (sensitive && confirmText !== "CONFIRM") {
      toast("Type CONFIRM to apply this sensitive change.", "error");
      return;
    }
    setSaving(true);
    try {
      const response = await portalSettingsApi.update({ ...form, confirmation: confirmText || undefined });
      const next = toForm(response.data);
      setForm(next);
      setInitial(JSON.stringify(next));
      setConfirmText("");
      toast("Platform settings saved.");
    } catch (caught) {
      toast(caught instanceof Error ? caught.message : "Could not save settings", "error");
    } finally {
      setSaving(false);
    }
  };

  const addCategory = () =>
    patch("jobCategories", [...form.jobCategories, { name: "", slug: "", active: true }]);

  const updateCategory = (index: number, value: Partial<SettingsForm["jobCategories"][number]>) =>
    patch(
      "jobCategories",
      form.jobCategories.map((item, position) => (position === index ? { ...item, ...value } : item)),
    );

  const removeCategory = (index: number) =>
    patch("jobCategories", form.jobCategories.filter((_, position) => position !== index));

  return (
    <div>
      <PageHeader
        title="Platform settings"
        description="Operational defaults for the integrated HireMate platform. Sensitive security and maintenance changes require explicit confirmation."
        actions={
          <>
            <Button variant="secondary" size="sm" icon={<FiRefreshCw size={13} />} onClick={reload} loading={loading}>
              Reload
            </Button>
            <Button size="sm" icon={<FiSave size={14} />} onClick={save} loading={saving}>
              Save settings
            </Button>
          </>
        }
      />

      <div className="space-y-5">
        <SectionCard title="Platform" description="Public identity and maintenance behaviour">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Platform name">
              <Input value={form.platform.name} onChange={(event) => patchPlatform({ name: event.target.value })} />
            </Field>
            <Field label="Support email">
              <Input type="email" value={form.platform.supportEmail} onChange={(event) => patchPlatform({ supportEmail: event.target.value })} />
            </Field>
            <Field label="Timezone">
              <Input value={form.platform.timezone} onChange={(event) => patchPlatform({ timezone: event.target.value })} />
            </Field>
            <Field label="Maintenance message">
              <Input value={form.platform.maintenanceMessage} onChange={(event) => patchPlatform({ maintenanceMessage: event.target.value })} placeholder="Shown when maintenance mode is on" />
            </Field>
          </div>
          <div className="mt-4 border-t border-slate-100 pt-4">
            <Toggle
              label="Maintenance mode"
              description="Show the maintenance message to Worker and Employer users. Requires CONFIRM."
              checked={form.platform.maintenanceMode}
              onChange={(next) => patchPlatform({ maintenanceMode: next })}
            />
          </div>
        </SectionCard>

        <SectionCard
          title="Job categories"
          description="Category suggestions used across the platform"
          actions={
            <Button size="sm" variant="secondary" icon={<FiPlus size={13} />} onClick={addCategory}>
              Add category
            </Button>
          }
        >
          {form.jobCategories.length ? (
            <div className="space-y-2">
              {form.jobCategories.map((category, index) => (
                <div key={index} className="flex flex-wrap items-center gap-2">
                  <Input
                    className="flex-1"
                    value={category.name}
                    placeholder="Display name"
                    onChange={(event) => updateCategory(index, { name: event.target.value })}
                  />
                  <Input
                    className="flex-1"
                    value={category.slug}
                    placeholder="slug-with-dashes"
                    onChange={(event) => updateCategory(index, { slug: event.target.value })}
                  />
                  <label className="flex items-center gap-1.5 text-xs text-slate-600">
                    <input type="checkbox" checked={category.active} onChange={(event) => updateCategory(index, { active: event.target.checked })} />
                    Active
                  </label>
                  <Button size="sm" variant="ghost" className="text-danger-600 hover:bg-danger-50" icon={<FiTrash2 size={13} />} onClick={() => removeCategory(index)}>
                    Remove
                  </Button>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-slate-500">No categories configured.</p>
          )}
        </SectionCard>

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <SectionCard title="Languages" description="Comma-separated list of supported languages">
            <Field label="Languages">
              <Input
                value={form.languages.join(", ")}
                onChange={(event) => patch("languages", event.target.value.split(",").map((value) => value.trim()).filter(Boolean))}
                placeholder="English, Hindi, Marathi"
              />
            </Field>
          </SectionCard>

          <SectionCard title="Notifications" description="Delivery expectations for platform messaging">
            <div className="space-y-4">
              <Toggle label="Email notifications" checked={form.notifications.emailEnabled} onChange={(next) => patchNotifications({ emailEnabled: next })} />
              <Toggle label="SMS notifications" checked={form.notifications.smsEnabled} onChange={(next) => patchNotifications({ smsEnabled: next })} />
              <Toggle label="Announcement digest" checked={form.notifications.announcementDigest} onChange={(next) => patchNotifications({ announcementDigest: next })} />
              <Toggle label="Moderation alerts" checked={form.notifications.moderationAlerts} onChange={(next) => patchNotifications({ moderationAlerts: next })} />
            </div>
          </SectionCard>
        </div>

        <SectionCard title="Moderation" description="Default policy for jobs and new employer accounts">
          <div className="grid gap-5 sm:grid-cols-2">
            <div className="space-y-4">
              <Toggle label="Auto-approve new jobs" checked={form.moderation.autoApproveJobs} onChange={(next) => patchModeration({ autoApproveJobs: next })} />
              <Toggle
                label="Require reason for suspension"
                checked={form.moderation.requireReasonForSuspension}
                onChange={(next) => patchModeration({ requireReasonForSuspension: next })}
              />
              <Toggle
                label="Require approval for new employers"
                checked={form.moderation.requireApprovalForNewEmployers}
                onChange={(next) => patchModeration({ requireApprovalForNewEmployers: next })}
              />
            </div>
            <Field label="Default report priority">
              <Select
                value={form.moderation.defaultReportPriority}
                onChange={(event) => patchModeration({ defaultReportPriority: event.target.value as PortalReportPriority })}
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="critical">Critical</option>
              </Select>
            </Field>
          </div>
          <div className="mt-4 border-t border-slate-100 pt-4">
            <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
              Report review deadline hours (1–720)
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {(["critical", "high", "medium", "low"] as const).map((prio) => (
                <Field key={prio} label={`${titleCase(prio)} (hours)`}>
                  <Input
                    type="number"
                    min={1}
                    max={720}
                    value={form.moderation.reportDeadlineHours?.[prio] ?? { critical: 24, high: 48, medium: 72, low: 168 }[prio]}
                    onChange={(event) => patchDeadlineHours(prio, Number(event.target.value))}
                  />
                </Field>
              ))}
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-3">
              <Field label="Appeal window (days)" hint="Days after an action or decision when an appeal may be filed (1–90).">
                <Input
                  type="number"
                  min={1}
                  max={90}
                  value={form.moderation.appealWindowDays ?? 14}
                  onChange={(event) => patchModeration({ appealWindowDays: Number(event.target.value) })}
                />
              </Field>
              <Field label="Serial reporter min reports (90d)" hint="Minimum reports in 90 days before flagging (1–100).">
                <Input
                  type="number"
                  min={1}
                  max={100}
                  value={form.moderation.serialReporterMinReports ?? 5}
                  onChange={(event) => patchModeration({ serialReporterMinReports: Number(event.target.value) })}
                />
              </Field>
              <Field label="Serial reporter dismissed %" hint="Flag when dismissed share is above this % (1–100).">
                <Input
                  type="number"
                  min={1}
                  max={100}
                  value={form.moderation.serialReporterDismissedPct ?? 70}
                  onChange={(event) => patchModeration({ serialReporterDismissedPct: Number(event.target.value) })}
                />
              </Field>
            </div>
          </div>
        </SectionCard>

        <SectionCard title="JARVIS" description="Assistant availability and telemetry retention">
          <div className="grid gap-5 sm:grid-cols-2">
            <div className="space-y-4">
              <Toggle label="JARVIS enabled" checked={form.jarvis.enabled} onChange={(next) => patchJarvis({ enabled: next })} />
              <Toggle label="Voice input enabled" checked={form.jarvis.voiceEnabled} onChange={(next) => patchJarvis({ voiceEnabled: next })} />
              <Toggle
                label="Allow conversation review"
                description="Unavailable by design: transcripts are never stored."
                checked={form.jarvis.allowConversationReview}
                onChange={() => toast("Conversation-content review is intentionally unavailable.", "info")}
                disabled
              />
            </div>
            <div className="space-y-4">
              <Field label="JARVIS languages" hint="Comma-separated">
                <Input
                  value={form.jarvis.languages.join(", ")}
                  onChange={(event) => patchJarvis({ languages: event.target.value.split(",").map((value) => value.trim()).filter(Boolean) })}
                />
              </Field>
              <Field label="Telemetry retention (days)" hint="Between 30 and 730 days.">
                <Input
                  type="number"
                  min={30}
                  max={730}
                  value={form.jarvis.analyticsRetentionDays}
                  onChange={(event) => patchJarvis({ analyticsRetentionDays: Number(event.target.value) })}
                />
              </Field>
            </div>
          </div>
        </SectionCard>

        <SectionCard title="Security" description="Administrator session and password policy. Changes require CONFIRM.">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Session length (hours)">
              <Input
                type="number"
                min={1}
                max={336}
                value={form.security.sessionHours}
                onChange={(event) => patchSecurity({ sessionHours: Number(event.target.value) })}
              />
            </Field>
            <Field label="Password minimum length">
              <Input
                type="number"
                min={12}
                max={72}
                value={form.security.passwordMinLength}
                onChange={(event) => patchSecurity({ passwordMinLength: Number(event.target.value) })}
              />
            </Field>
            <Field label="Failed attempts before lockout">
              <Input
                type="number"
                min={5}
                max={20}
                value={form.security.maxLoginAttemptsPer15Minutes}
                onChange={(event) => patchSecurity({ maxLoginAttemptsPer15Minutes: Number(event.target.value) })}
              />
            </Field>
            <div className="flex items-end pb-2">
              <Toggle
                label="Require MFA for staff admins"
                description="Forces MFA enrolment at next sign-in."
                checked={form.security.enforceMfaForAdmins}
                onChange={(next) => patchSecurity({ enforceMfaForAdmins: next })}
              />
            </div>
          </div>
        </SectionCard>

        {sensitive && (
          <Card className="border-warning-100 bg-warning-50 p-4">
            <div className="flex flex-wrap items-end gap-3">
              <div className="min-w-[240px] flex-1">
                <p className="text-sm font-medium text-warning-800">Sensitive change detected</p>
                <p className="mt-0.5 text-xs text-warning-700/80">Type CONFIRM to apply security or maintenance changes.</p>
              </div>
              <Input
                className="max-w-[200px]"
                value={confirmText}
                onChange={(event) => setConfirmText(event.target.value.toUpperCase())}
                placeholder="CONFIRM"
              />
            </div>
          </Card>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-slate-400">Last updated {formatDateTime(data?.updatedAt)}</p>
          <Button icon={<FiSave size={14} />} onClick={save} loading={saving}>
            Save settings
          </Button>
        </div>
      </div>
    </div>
  );
}
