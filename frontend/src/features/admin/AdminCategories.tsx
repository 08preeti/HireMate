"use client";

import { useState } from "react";
import { FiPlus, FiRefreshCw, FiTrash2 } from "react-icons/fi";
import {
  Button,
  Card,
  ErrorState,
  Field,
  Input,
  LoadingBlock,
  PageHeader,
  SectionCard,
} from "@/components/admin/portal/PortalUI";
import { useAsyncData } from "@/hooks/usePortalData";
import { PLATFORM_REFRESH_EVENT } from "@/lib/platformEvents";
import { DEFAULT_TYPES, workerGroupOf } from "@/lib/workerGroups";
import { portalSettingsApi } from "@/services/adminPortalApi";
import { toast } from "@/components/ui/Toast";
import type { PortalSettings } from "@/types/adminPortal";

type Category = PortalSettings["jobCategories"][number];

const slugify = (value: string) =>
  value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

const toPayload = (list: Category[]) =>
  list.map(({ name, slug, type, active }) => ({
    name,
    slug,
    type: type || "",
    active: active !== false,
  }));

// One-click suggestions for trades that are not in the list yet.
const SUGGESTIONS: { name: string; type: string }[] = [
  { name: "Gardener", type: "Gardening & Outdoor" },
];

export default function AdminCategories() {
  const { data, loading, error, reload } = useAsyncData(
    () => portalSettingsApi.get().then((response) => response.data),
    [],
  );
  const [name, setName] = useState("");
  const [type, setType] = useState("");
  const [busy, setBusy] = useState(false);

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
        <ErrorState
          message={error || "Categories unavailable"}
          onRetry={reload}
        />
      </Card>
    );
  }

  const categories = data.jobCategories || [];
  const types = Array.from(
    new Set([
      ...DEFAULT_TYPES,
      ...categories.map((c) => (c.type || "").trim()).filter(Boolean),
    ]),
  );

  // Always starts from the latest saved list so two admins do not overwrite each other.
  const saveList = async (
    change: (latest: Category[]) => Category[],
    success: string,
  ) => {
    setBusy(true);
    try {
      const latest = (await portalSettingsApi.get()).data.jobCategories || [];
      await portalSettingsApi.update({
        jobCategories: toPayload(change(latest)),
      });
      if (typeof window !== "undefined")
        window.dispatchEvent(new Event(PLATFORM_REFRESH_EVENT));
      toast(success);
      reload();
      return true;
    } catch (caught) {
      toast(
        caught instanceof Error ? caught.message : "Could not save category",
        "error",
      );
      return false;
    } finally {
      setBusy(false);
    }
  };

  const addCategory = async (rawName: string, rawType: string) => {
    const cleanName = rawName.trim();
    const slug = slugify(cleanName);
    if (cleanName.length < 2 || !slug) {
      toast("Enter a category name (at least 2 characters).", "error");
      return false;
    }
    if (
      categories.some(
        (c) =>
          c.slug === slug || c.name.toLowerCase() === cleanName.toLowerCase(),
      )
    ) {
      toast(`"${cleanName}" already exists.`, "error");
      return false;
    }
    const cleanType = rawType.trim() || workerGroupOf(slug);
    return saveList(
      (latest) => [
        ...latest,
        {
          name: cleanName,
          slug,
          type: cleanType,
          active: true,
          imageUrl: null,
        },
      ],
      `Category "${cleanName}" added.`,
    );
  };

  const submit = async () => {
    if (await addCategory(name, type)) {
      setName("");
      setType("");
    }
  };

  const toggle = (slug: string, active: boolean) =>
    saveList(
      (latest) => latest.map((c) => (c.slug === slug ? { ...c, active } : c)),
      active ? "Category enabled." : "Category disabled.",
    );

  const remove = (category: Category) => {
    if (
      !window.confirm(
        `Remove "${category.name}"? Existing jobs keep their category, but employers can no longer pick it.`,
      )
    )
      return;
    void saveList(
      (latest) => latest.filter((c) => c.slug !== category.slug),
      "Category removed.",
    );
  };

  const missing = SUGGESTIONS.filter(
    (s) => !categories.some((c) => c.slug === slugify(s.name)),
  );

  return (
    <div>
      <PageHeader
        title="Job categories"
        description="Create the trades employers can choose when posting a job. Changes apply immediately."
        actions={
          <Button
            variant="secondary"
            size="sm"
            icon={<FiRefreshCw size={13} />}
            onClick={reload}
            loading={loading}
          >
            Reload
          </Button>
        }
      />

      <div className="space-y-5">
        <SectionCard
          title="Add a category"
          description="The URL slug is created from the name automatically."
        >
          <datalist id="category-types">
            {types.map((t) => (
              <option key={t} value={t} />
            ))}
          </datalist>
          <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
            <Field label="Category name">
              <Input
                value={name}
                placeholder="e.g. Gardener"
                onChange={(event) => setName(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") void submit();
                }}
              />
            </Field>
            <Field label="Type (optional)">
              <Input
                value={type}
                list="category-types"
                placeholder="Choose or type a new group"
                onChange={(event) => setType(event.target.value)}
              />
            </Field>
            <Button
              icon={<FiPlus size={14} />}
              onClick={() => void submit()}
              loading={busy}
            >
              Add category
            </Button>
          </div>

          {missing.length > 0 && (
            <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4">
              <span className="text-xs text-slate-500">Quick add:</span>
              {missing.map((s) => (
                <Button
                  key={s.name}
                  size="sm"
                  variant="secondary"
                  icon={<FiPlus size={12} />}
                  disabled={busy}
                  onClick={() => void addCategory(s.name, s.type)}
                >
                  {s.name}
                </Button>
              ))}
            </div>
          )}
        </SectionCard>

        <SectionCard
          title={`All categories (${categories.length})`}
          description="Disabled categories stay on existing jobs but cannot be chosen for new ones. To add a cover image, use Platform settings."
        >
          {categories.length ? (
            <div className="space-y-2">
              {categories.map((category) => (
                <div
                  key={category.slug}
                  className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2.5"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-slate-900">
                      {category.name}
                    </p>
                    <p className="truncate text-xs text-slate-500">
                      {category.slug} ·{" "}
                      {category.type?.trim() || workerGroupOf(category.slug)}
                    </p>
                  </div>
                  <label className="flex items-center gap-1.5 text-xs text-slate-600">
                    <input
                      type="checkbox"
                      checked={category.active}
                      disabled={busy}
                      onChange={(event) =>
                        void toggle(category.slug, event.target.checked)
                      }
                    />
                    Active
                  </label>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-danger-600 hover:bg-danger-50"
                    icon={<FiTrash2 size={13} />}
                    disabled={busy}
                    onClick={() => remove(category)}
                  >
                    Remove
                  </Button>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-slate-500">
              No categories yet. Add the first one above.
            </p>
          )}
        </SectionCard>
      </div>
    </div>
  );
}
