"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  FiImage,
  FiPlus,
  FiRefreshCw,
  FiSave,
  FiTrash2,
  FiUpload,
  FiX,
} from "react-icons/fi";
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
import WakeWordsSection from "@/features/admin/WakeWordsSection";
import { useAsyncData } from "@/hooks/usePortalData";
import { readCategoryImageFile, resolveMediaUrl } from "@/lib/jobPhotos";
import { PLATFORM_REFRESH_EVENT } from "@/lib/platformEvents";
import { DEFAULT_TYPES, workerGroupOf } from "@/lib/workerGroups";
import { portalSettingsApi } from "@/services/adminPortalApi";
import { toast } from "@/components/ui/Toast";
import type { PortalSettings, PortalReportPriority } from "@/types/adminPortal";

type CategoryRow = PortalSettings["jobCategories"][number] & {
  _rowKey?: string;
};
type SettingsForm = Omit<
  PortalSettings,
  "id" | "updatedAt" | "jobCategories"
> & {
  jobCategories: CategoryRow[];
};

interface CategoryImageDraft {
  previewDataUrl?: string;
  filename?: string;
  remove?: boolean;
  saving?: boolean;
  error?: string;
}

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const slugifyName = (value: string) =>
  value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

let rowSeq = 0;
const nextRowKey = () => `cat-${Date.now()}-${++rowSeq}`;

function toForm(settings: PortalSettings): SettingsForm {
  const copy = JSON.parse(JSON.stringify(settings)) as PortalSettings;
  return {
    ...copy,
    jobCategories: (copy.jobCategories || []).map((cat) => ({
      ...cat,
      type: cat.type?.trim() || workerGroupOf(cat.slug),
      _rowKey: nextRowKey(),
    })),
  };
}

function comparableSnapshot(form: SettingsForm): string {
  return JSON.stringify({
    ...form,
    jobCategories: form.jobCategories.map(({ name, slug, type, active }) => ({
      name,
      slug,
      type,
      active,
    })),
  });
}

export default function AdminSettings() {
  const { data, loading, error, reload } = useAsyncData(
    () => portalSettingsApi.get().then((response) => response.data),
    [],
  );
  const [form, setForm] = useState<SettingsForm | null>(null);
  const [initial, setInitial] = useState<string>("");
  const [saving, setSaving] = useState(false);
  const [confirmText, setConfirmText] = useState("");
  const [imageDrafts, setImageDrafts] = useState<
    Record<string, CategoryImageDraft>
  >({});
  const [brokenPreviewUrls, setBrokenPreviewUrls] = useState<
    Record<string, boolean>
  >({});
  const fileInputsRef = useRef<Record<string, HTMLInputElement | null>>({});

  useEffect(() => {
    if (data) {
      const next = toForm(data);
      setForm(next);
      setInitial(comparableSnapshot(next));
      setConfirmText("");
      setImageDrafts({});
      setBrokenPreviewUrls({});
    }
  }, [data]);

  const sensitive = useMemo(() => {
    if (!form) return false;
    const original = JSON.parse(initial || "{}") as Partial<PortalSettings>;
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
        <ErrorState
          message={error || "Settings unavailable"}
          onRetry={reload}
        />
      </Card>
    );
  }

  const patch = <K extends keyof SettingsForm>(
    key: K,
    value: SettingsForm[K],
  ) => setForm((current) => (current ? { ...current, [key]: value } : current));

  const patchPlatform = (value: Partial<SettingsForm["platform"]>) =>
    setForm((current) =>
      current
        ? { ...current, platform: { ...current.platform, ...value } }
        : current,
    );

  const patchNotifications = (value: Partial<SettingsForm["notifications"]>) =>
    setForm((current) =>
      current
        ? { ...current, notifications: { ...current.notifications, ...value } }
        : current,
    );

  const patchModeration = (value: Partial<SettingsForm["moderation"]>) =>
    setForm((current) =>
      current
        ? { ...current, moderation: { ...current.moderation, ...value } }
        : current,
    );

  const patchDeadlineHours = (
    priority: "critical" | "high" | "medium" | "low",
    hours: number,
  ) =>
    setForm((current) =>
      current
        ? {
            ...current,
            moderation: {
              ...current.moderation,
              reportDeadlineHours: {
                critical:
                  current.moderation.reportDeadlineHours?.critical ?? 24,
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
    setForm((current) =>
      current
        ? { ...current, jarvis: { ...current.jarvis, ...value } }
        : current,
    );

  const patchSecurity = (value: Partial<SettingsForm["security"]>) =>
    setForm((current) =>
      current
        ? { ...current, security: { ...current.security, ...value } }
        : current,
    );

  // Rows added with "Add category" but never filled in (no name AND no slug) are not real categories.
  // Sending them makes the API reject the whole request ("Category name must be at least 2 characters"),
  // which also blocked saving an image on a different row, so they are left out of every save.
  const cleanCategoriesPayload = (rows: CategoryRow[]) =>
    rows
      .map(({ name, slug, type, active }) => ({
        name: name.trim(),
        slug: slug.trim(),
        type: (type || "").trim(),
        active: active !== false,
      }))
      .filter((row) => row.name !== "" || row.slug !== "");

  const savedCategorySlugs = () => {
    try {
      const parsed = JSON.parse(initial || "{}") as Partial<PortalSettings>;
      return new Set((parsed.jobCategories || []).map((c) => c.slug));
    } catch {
      return new Set<string>();
    }
  };

  const setRowDraft = (
    rowKey: string,
    updater: (prev: CategoryImageDraft) => CategoryImageDraft,
  ) =>
    setImageDrafts((prev) => ({
      ...prev,
      [rowKey]: updater(prev[rowKey] || {}),
    }));

  const clearRowDraft = (rowKey: string) =>
    setImageDrafts((prev) => {
      const next = { ...prev };
      delete next[rowKey];
      return next;
    });

  const handleCategoryFilePick = async (
    rowKey: string,
    files: FileList | null,
  ) => {
    const file = files?.[0];
    if (!file) return;
    setRowDraft(rowKey, (prev) => ({ ...prev, error: "" }));
    try {
      const previewDataUrl = await readCategoryImageFile(file);
      setRowDraft(rowKey, (prev) => ({
        ...prev,
        previewDataUrl,
        filename: file.name,
        remove: false,
        error: "",
      }));
    } catch (caught) {
      setRowDraft(rowKey, (prev) => ({
        ...prev,
        error:
          caught instanceof Error
            ? caught.message
            : "Could not read selected image.",
      }));
    } finally {
      const input = fileInputsRef.current[rowKey];
      if (input) input.value = "";
    }
  };

  const handleCategoryRemoveClick = (category: CategoryRow, rowKey: string) => {
    const draft = imageDrafts[rowKey];
    if (draft?.previewDataUrl && !category.imageUrl) {
      clearRowDraft(rowKey);
      return;
    }
    if (draft?.previewDataUrl) {
      setRowDraft(rowKey, () => ({ error: "" }));
      return;
    }
    if (category.imageUrl) {
      setRowDraft(rowKey, () => ({ remove: true, error: "" }));
    }
  };

  const saveCategoryImage = async (index: number) => {
    if (!form) return;
    const category = form.jobCategories[index];
    const rowKey = category?._rowKey || `idx-${index}`;
    const draft = imageDrafts[rowKey];
    if (!category || (!draft?.previewDataUrl && !draft?.remove)) return;

    const cleanName = category.name.trim();
    const cleanSlug = category.slug.trim();
    if (cleanName.length < 2) {
      setRowDraft(rowKey, (prev) => ({
        ...prev,
        error: "Enter a category name (at least 2 characters) first.",
      }));
      return;
    }
    if (!SLUG_PATTERN.test(cleanSlug)) {
      setRowDraft(rowKey, (prev) => ({
        ...prev,
        error:
          "Enter a valid slug using lowercase letters, numbers, and dashes only.",
      }));
      return;
    }

    setRowDraft(rowKey, (prev) => ({ ...prev, saving: true, error: "" }));
    try {
      const knownSlugs = savedCategorySlugs();
      if (!knownSlugs.has(cleanSlug)) {
        await portalSettingsApi.update({
          jobCategories: cleanCategoriesPayload(form.jobCategories),
        });
      }

      const result = draft.previewDataUrl
        ? (
            await portalSettingsApi.uploadCategoryImage(cleanSlug, {
              image: draft.previewDataUrl,
              filename: draft.filename,
            })
          ).data
        : (await portalSettingsApi.removeCategoryImage(cleanSlug)).data;

      setForm((current) => {
        if (!current) return current;
        const updatedRows = current.jobCategories.map((item, pos) =>
          (item._rowKey || `idx-${pos}`) === rowKey
            ? {
                ...item,
                name: cleanName,
                slug: cleanSlug,
                imageUrl: result.imageUrl || null,
                imageVersion: result.imageVersion ?? null,
              }
            : item,
        );
        return { ...current, jobCategories: updatedRows };
      });
      setInitial((prevInitial) => {
        try {
          const parsed = JSON.parse(prevInitial || "{}") as SettingsForm;
          const baseCats = (parsed.jobCategories || []).some(
            (c) => c.slug === cleanSlug,
          )
            ? parsed.jobCategories
            : cleanCategoriesPayload(form.jobCategories);
          return comparableSnapshot({
            ...parsed,
            jobCategories: baseCats.map((item) =>
              item.slug === cleanSlug
                ? {
                    ...item,
                    name: cleanName,
                    slug: cleanSlug,
                    imageUrl: result.imageUrl || null,
                    imageVersion: result.imageVersion ?? null,
                  }
                : item,
            ),
          });
        } catch {
          return prevInitial;
        }
      });
      clearRowDraft(rowKey);
      if (typeof window !== "undefined")
        window.dispatchEvent(new Event(PLATFORM_REFRESH_EVENT));
      toast(
        draft.previewDataUrl
          ? `Saved image for ${cleanName}.`
          : `Removed image for ${cleanName}.`,
      );
    } catch (caught) {
      const msg =
        caught instanceof Error
          ? caught.message
          : "Could not save category image.";
      setRowDraft(rowKey, (prev) => ({ ...prev, saving: false, error: msg }));
      toast(msg, "error");
    }
  };

  const save = async () => {
    if (sensitive && confirmText !== "CONFIRM") {
      toast("Type CONFIRM to apply this sensitive change.", "error");
      return;
    }
    setSaving(true);
    try {
      // The server asks for CONFIRM whenever these are sent, so send them only when they changed.
      const original = JSON.parse(initial || "{}") as Partial<PortalSettings>;
      const { security, platform, ...rest } = form;
      const { maintenanceMode, ...platformFields } = platform;
      const response = await portalSettingsApi.update({
        ...rest,
        platform:
          maintenanceMode !== original.platform?.maintenanceMode
            ? platform
            : platformFields,
        ...(JSON.stringify(security) !== JSON.stringify(original.security)
          ? { security }
          : {}),
        jobCategories: cleanCategoriesPayload(form.jobCategories),
        confirmation: confirmText || undefined,
      });

      const currentRows = form.jobCategories;
      const pendingEntries = currentRows
        .map((cat, idx) => {
          const key = cat._rowKey || `idx-${idx}`;
          return { cat, key, draft: imageDrafts[key] };
        })
        .filter((item) => item.draft?.previewDataUrl || item.draft?.remove);

      const imageUpdates = new Map<
        string,
        { imageUrl: string | null; imageVersion?: number | null }
      >();
      let imageErrorCount = 0;

      for (const { cat, key, draft } of pendingEntries) {
        if (!draft) continue;
        const cleanSlug = cat.slug.trim();
        if (!SLUG_PATTERN.test(cleanSlug)) continue;
        setRowDraft(key, (prev) => ({ ...prev, saving: true, error: "" }));
        try {
          const res = draft.previewDataUrl
            ? (
                await portalSettingsApi.uploadCategoryImage(cleanSlug, {
                  image: draft.previewDataUrl,
                  filename: draft.filename,
                })
              ).data
            : (await portalSettingsApi.removeCategoryImage(cleanSlug)).data;
          imageUpdates.set(cleanSlug, {
            imageUrl: res.imageUrl || null,
            imageVersion: res.imageVersion ?? null,
          });
          clearRowDraft(key);
        } catch (caught) {
          imageErrorCount += 1;
          setRowDraft(key, (prev) => ({
            ...prev,
            saving: false,
            error:
              caught instanceof Error
                ? caught.message
                : "Could not save category image.",
          }));
        }
      }

      const next = toForm(response.data);
      next.jobCategories = next.jobCategories.map((cat) => {
        const match = currentRows.find((r) => r.slug.trim() === cat.slug);
        const img = imageUpdates.get(cat.slug);
        return {
          ...cat,
          _rowKey: match?._rowKey || cat._rowKey,
          ...(img
            ? { imageUrl: img.imageUrl, imageVersion: img.imageVersion }
            : {}),
        };
      });
      setForm(next);
      setInitial(comparableSnapshot(next));
      setConfirmText("");
      if (typeof window !== "undefined")
        window.dispatchEvent(new Event(PLATFORM_REFRESH_EVENT));
      if (imageErrorCount > 0) {
        toast(
          "Settings saved, but one or more category images failed to save.",
          "error",
        );
      } else {
        toast("Platform settings saved.");
      }
    } catch (caught) {
      toast(
        caught instanceof Error ? caught.message : "Could not save settings",
        "error",
      );
    } finally {
      setSaving(false);
    }
  };

  const addCategory = () =>
    patch("jobCategories", [
      ...form.jobCategories,
      {
        name: "",
        slug: "",
        type: "",
        active: true,
        imageUrl: null,
        _rowKey: nextRowKey(),
      },
    ]);

  const updateCategory = (index: number, value: Partial<CategoryRow>) =>
    patch(
      "jobCategories",
      form.jobCategories.map((item, position) => {
        if (position !== index) return item;
        const next = { ...item, ...value };
        // Auto-fill slug only when the admin edits the name of a category whose slug is still blank or auto-derived.
        if (
          value.name !== undefined &&
          value.slug === undefined &&
          (!item.slug || item.slug === slugifyName(item.name))
        ) {
          next.slug = slugifyName(value.name);
        }
        return next;
      }),
    );

  const removeCategory = (index: number) => {
    const target = form.jobCategories[index];
    if (target?._rowKey) clearRowDraft(target._rowKey);
    patch(
      "jobCategories",
      form.jobCategories.filter((_, position) => position !== index),
    );
  };

  return (
    <div>
      <PageHeader
        title="Platform settings"
        description="Operational defaults for the integrated HireMate platform. Sensitive security and maintenance changes require explicit confirmation."
        actions={
          <>
            <Button
              variant="secondary"
              size="sm"
              icon={<FiRefreshCw size={13} />}
              onClick={reload}
              loading={loading}
            >
              Reload
            </Button>
            <Button
              size="sm"
              icon={<FiSave size={14} />}
              onClick={save}
              loading={saving}
            >
              Save settings
            </Button>
          </>
        }
      />

      <div className="space-y-5">
        <WakeWordsSection />

        <SectionCard
          title="Platform"
          description="Public identity and maintenance behaviour"
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Platform name">
              <Input
                value={form.platform.name}
                onChange={(event) =>
                  patchPlatform({ name: event.target.value })
                }
              />
            </Field>
            <Field label="Support email">
              <Input
                type="email"
                value={form.platform.supportEmail}
                onChange={(event) =>
                  patchPlatform({ supportEmail: event.target.value })
                }
              />
            </Field>
            <Field label="Timezone">
              <Input
                value={form.platform.timezone}
                onChange={(event) =>
                  patchPlatform({ timezone: event.target.value })
                }
              />
            </Field>
            <Field label="Maintenance message">
              <Input
                value={form.platform.maintenanceMessage}
                onChange={(event) =>
                  patchPlatform({ maintenanceMessage: event.target.value })
                }
                placeholder="Shown when maintenance mode is on"
              />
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
          description="Each category has a type it is listed under when employers post a job. Cover images: JPG, PNG, or WebP, max 5 MB."
          actions={
            <Button
              size="sm"
              variant="secondary"
              icon={<FiPlus size={13} />}
              onClick={addCategory}
            >
              Add category
            </Button>
          }
        >
          {form.jobCategories.length ? (
            <div className="space-y-3">
              <datalist id="category-type-options">
                {Array.from(
                  new Set([
                    ...DEFAULT_TYPES,
                    ...form.jobCategories
                      .map((c) => (c.type || "").trim())
                      .filter(Boolean),
                  ]),
                ).map((t) => (
                  <option key={t} value={t} />
                ))}
              </datalist>
              {form.jobCategories.map((category, index) => {
                const rowKey = category._rowKey || `idx-${index}`;
                const draft = imageDrafts[rowKey];
                const savedUrl = resolveMediaUrl(category.imageUrl);
                const previewSrc =
                  draft?.previewDataUrl ||
                  (!draft?.remove && savedUrl && !brokenPreviewUrls[savedUrl]
                    ? savedUrl
                    : null);
                const hasAnyImage = Boolean(
                  draft?.previewDataUrl ||
                  (!draft?.remove && category.imageUrl),
                );
                const isDirtyImage = Boolean(
                  draft?.previewDataUrl || draft?.remove,
                );

                return (
                  <div
                    key={rowKey}
                    className="rounded-xl border border-slate-200 bg-slate-50/60 p-3"
                  >
                    <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
                      <div className="relative h-16 w-24 shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-white">
                        {previewSrc ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            loading="lazy"
                            decoding="async"
                            src={previewSrc}
                            alt={
                              category.name
                                ? `${category.name} category`
                                : "Category preview"
                            }
                            onError={() => {
                              if (!draft?.previewDataUrl && savedUrl) {
                                setBrokenPreviewUrls((prev) => ({
                                  ...prev,
                                  [savedUrl]: true,
                                }));
                              }
                            }}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="flex h-full w-full flex-col items-center justify-center gap-0.5 text-[10px] font-medium text-slate-400">
                            <FiImage size={16} />
                            <span>
                              {draft?.remove ? "Removed" : "No image"}
                            </span>
                          </div>
                        )}
                        {isDirtyImage && (
                          <span className="absolute bottom-1 left-1 rounded bg-slate-900/75 px-1.5 py-0.5 text-[9px] font-semibold text-white">
                            {draft?.remove ? "Pending delete" : "Pending save"}
                          </span>
                        )}
                      </div>

                      <div className="grid flex-1 gap-2 sm:grid-cols-3">
                        <Input
                          value={category.name}
                          placeholder="Display name"
                          onChange={(event) =>
                            updateCategory(index, { name: event.target.value })
                          }
                        />
                        <Input
                          value={category.slug}
                          placeholder="slug-with-dashes"
                          onChange={(event) =>
                            updateCategory(index, { slug: event.target.value })
                          }
                        />
                        <Input
                          value={category.type || ""}
                          list="category-type-options"
                          placeholder="Type (choose or type new)"
                          aria-label={`Type for ${category.name || "category"}`}
                          onChange={(event) =>
                            updateCategory(index, { type: event.target.value })
                          }
                        />
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          ref={(el) => {
                            fileInputsRef.current[rowKey] = el;
                          }}
                          type="file"
                          accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
                          className="hidden"
                          onChange={(event) =>
                            void handleCategoryFilePick(
                              rowKey,
                              event.target.files,
                            )
                          }
                        />

                        <Button
                          size="sm"
                          variant="secondary"
                          icon={<FiUpload size={13} />}
                          disabled={Boolean(draft?.saving)}
                          onClick={() => fileInputsRef.current[rowKey]?.click()}
                        >
                          {hasAnyImage ? "Replace image" : "Upload image"}
                        </Button>

                        {hasAnyImage && (
                          <Button
                            size="sm"
                            variant="ghost"
                            className="text-slate-600 hover:bg-slate-200/70"
                            icon={<FiX size={13} />}
                            disabled={Boolean(draft?.saving)}
                            onClick={() =>
                              handleCategoryRemoveClick(category, rowKey)
                            }
                          >
                            Remove image
                          </Button>
                        )}

                        {draft?.remove && (
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={Boolean(draft?.saving)}
                            onClick={() => clearRowDraft(rowKey)}
                          >
                            Undo
                          </Button>
                        )}

                        {isDirtyImage && (
                          <Button
                            size="sm"
                            icon={<FiSave size={13} />}
                            loading={Boolean(draft?.saving)}
                            onClick={() => void saveCategoryImage(index)}
                          >
                            Save image
                          </Button>
                        )}

                        <label className="ml-1 flex items-center gap-1.5 text-xs text-slate-600">
                          <input
                            type="checkbox"
                            checked={category.active}
                            onChange={(event) =>
                              updateCategory(index, {
                                active: event.target.checked,
                              })
                            }
                          />
                          Active
                        </label>

                        <Button
                          size="sm"
                          variant="ghost"
                          className="text-danger-600 hover:bg-danger-50"
                          icon={<FiTrash2 size={13} />}
                          disabled={Boolean(draft?.saving)}
                          onClick={() => removeCategory(index)}
                        >
                          Remove
                        </Button>
                      </div>
                    </div>

                    {draft?.error && (
                      <p
                        role="alert"
                        className="mt-2 text-xs font-medium text-danger-600"
                      >
                        {draft.error}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="text-sm text-slate-500">No categories configured.</p>
          )}
        </SectionCard>

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <SectionCard
            title="Languages"
            description="Comma-separated list of supported languages"
          >
            <Field label="Languages">
              <Input
                value={form.languages.join(", ")}
                onChange={(event) =>
                  patch(
                    "languages",
                    event.target.value
                      .split(",")
                      .map((value) => value.trim())
                      .filter(Boolean),
                  )
                }
                placeholder="English, Hindi, Marathi"
              />
            </Field>
          </SectionCard>

          <SectionCard
            title="Notifications"
            description="Delivery expectations for platform messaging"
          >
            <div className="space-y-4">
              <Toggle
                label="Email notifications"
                checked={form.notifications.emailEnabled}
                onChange={(next) => patchNotifications({ emailEnabled: next })}
              />
              <Toggle
                label="SMS notifications"
                checked={form.notifications.smsEnabled}
                onChange={(next) => patchNotifications({ smsEnabled: next })}
              />
              <Toggle
                label="Announcement digest"
                checked={form.notifications.announcementDigest}
                onChange={(next) =>
                  patchNotifications({ announcementDigest: next })
                }
              />
              <Toggle
                label="Moderation alerts"
                checked={form.notifications.moderationAlerts}
                onChange={(next) =>
                  patchNotifications({ moderationAlerts: next })
                }
              />
            </div>
          </SectionCard>
        </div>

        <SectionCard
          title="Moderation"
          description="Default policy for jobs and new employer accounts"
        >
          <div className="grid gap-5 sm:grid-cols-2">
            <div className="space-y-4">
              <Toggle
                label="Auto-approve new jobs"
                checked={form.moderation.autoApproveJobs}
                onChange={(next) => patchModeration({ autoApproveJobs: next })}
              />
              <Toggle
                label="Require reason for suspension"
                checked={form.moderation.requireReasonForSuspension}
                onChange={(next) =>
                  patchModeration({ requireReasonForSuspension: next })
                }
              />
              <Toggle
                label="Require approval for new employers"
                checked={form.moderation.requireApprovalForNewEmployers}
                onChange={(next) =>
                  patchModeration({ requireApprovalForNewEmployers: next })
                }
              />
            </div>
            <Field label="Default report priority">
              <Select
                value={form.moderation.defaultReportPriority}
                onChange={(event) =>
                  patchModeration({
                    defaultReportPriority: event.target
                      .value as PortalReportPriority,
                  })
                }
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
                    value={
                      form.moderation.reportDeadlineHours?.[prio] ??
                      { critical: 24, high: 48, medium: 72, low: 168 }[prio]
                    }
                    onChange={(event) =>
                      patchDeadlineHours(prio, Number(event.target.value))
                    }
                  />
                </Field>
              ))}
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-3">
              <Field
                label="Appeal window (days)"
                hint="Days after an action or decision when an appeal may be filed (1–90)."
              >
                <Input
                  type="number"
                  min={1}
                  max={90}
                  value={form.moderation.appealWindowDays ?? 14}
                  onChange={(event) =>
                    patchModeration({
                      appealWindowDays: Number(event.target.value),
                    })
                  }
                />
              </Field>
              <Field
                label="Serial reporter min reports (90d)"
                hint="Minimum reports in 90 days before flagging (1–100)."
              >
                <Input
                  type="number"
                  min={1}
                  max={100}
                  value={form.moderation.serialReporterMinReports ?? 5}
                  onChange={(event) =>
                    patchModeration({
                      serialReporterMinReports: Number(event.target.value),
                    })
                  }
                />
              </Field>
              <Field
                label="Serial reporter dismissed %"
                hint="Flag when dismissed share is above this % (1–100)."
              >
                <Input
                  type="number"
                  min={1}
                  max={100}
                  value={form.moderation.serialReporterDismissedPct ?? 70}
                  onChange={(event) =>
                    patchModeration({
                      serialReporterDismissedPct: Number(event.target.value),
                    })
                  }
                />
              </Field>
            </div>
          </div>
        </SectionCard>

        <SectionCard
          title="JARVIS"
          description="Assistant availability and telemetry retention"
        >
          <div className="grid gap-5 sm:grid-cols-2">
            <div className="space-y-4">
              <Toggle
                label="JARVIS enabled"
                checked={form.jarvis.enabled}
                onChange={(next) => patchJarvis({ enabled: next })}
              />
              <Toggle
                label="Voice input enabled"
                checked={form.jarvis.voiceEnabled}
                onChange={(next) => patchJarvis({ voiceEnabled: next })}
              />
              <Toggle
                label="Allow conversation review"
                description="Unavailable by design: transcripts are never stored."
                checked={form.jarvis.allowConversationReview}
                onChange={() =>
                  toast(
                    "Conversation-content review is intentionally unavailable.",
                    "info",
                  )
                }
                disabled
              />
            </div>
            <div className="space-y-4">
              <Field label="JARVIS languages" hint="Comma-separated">
                <Input
                  value={form.jarvis.languages.join(", ")}
                  onChange={(event) =>
                    patchJarvis({
                      languages: event.target.value
                        .split(",")
                        .map((value) => value.trim())
                        .filter(Boolean),
                    })
                  }
                />
              </Field>
              <Field
                label="Telemetry retention (days)"
                hint="Between 30 and 730 days."
              >
                <Input
                  type="number"
                  min={30}
                  max={730}
                  value={form.jarvis.analyticsRetentionDays}
                  onChange={(event) =>
                    patchJarvis({
                      analyticsRetentionDays: Number(event.target.value),
                    })
                  }
                />
              </Field>
            </div>
          </div>
        </SectionCard>

        <SectionCard
          title="Security"
          description="Administrator session and password policy. Changes require CONFIRM."
        >
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Session length (hours)">
              <Input
                type="number"
                min={1}
                max={336}
                value={form.security.sessionHours}
                onChange={(event) =>
                  patchSecurity({ sessionHours: Number(event.target.value) })
                }
              />
            </Field>
            <Field label="Password minimum length">
              <Input
                type="number"
                min={12}
                max={72}
                value={form.security.passwordMinLength}
                onChange={(event) =>
                  patchSecurity({
                    passwordMinLength: Number(event.target.value),
                  })
                }
              />
            </Field>
            <Field label="Failed attempts before lockout">
              <Input
                type="number"
                min={5}
                max={20}
                value={form.security.maxLoginAttemptsPer15Minutes}
                onChange={(event) =>
                  patchSecurity({
                    maxLoginAttemptsPer15Minutes: Number(event.target.value),
                  })
                }
              />
            </Field>
            <div className="flex items-end pb-2">
              <Toggle
                label="Require MFA for staff admins"
                description="Forces MFA enrolment at next sign-in."
                checked={form.security.enforceMfaForAdmins}
                onChange={(next) =>
                  patchSecurity({ enforceMfaForAdmins: next })
                }
              />
            </div>
          </div>
        </SectionCard>

        {sensitive && (
          <Card className="border-warning-100 bg-warning-50 p-4">
            <div className="flex flex-wrap items-end gap-3">
              <div className="min-w-[240px] flex-1">
                <p className="text-sm font-medium text-warning-800">
                  Sensitive change detected
                </p>
                <p className="mt-0.5 text-xs text-warning-700/80">
                  Type CONFIRM to apply security or maintenance changes.
                </p>
              </div>
              <Input
                className="max-w-[200px]"
                value={confirmText}
                onChange={(event) =>
                  setConfirmText(event.target.value.toUpperCase())
                }
                placeholder="CONFIRM"
              />
            </div>
          </Card>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-slate-400">
            Last updated {formatDateTime(data?.updatedAt)}
          </p>
          <Button icon={<FiSave size={14} />} onClick={save} loading={saving}>
            Save settings
          </Button>
        </div>
      </div>
    </div>
  );
}
