"use client";

import { useEffect, useRef, useState, type ChangeEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import {
  FiBriefcase,
  FiCamera,
  FiCheck,
  FiCopy,
  FiEdit2,
  FiGlobe,
  FiLogOut,
  FiMail,
  FiShield,
  FiTrash2,
} from "react-icons/fi";
import EmployerShell from "@/components/layout/EmployerShell";
import { useAuth } from "@/context/AuthContext";
import { LANGUAGE_META, useLanguage } from "@/context/LanguageContext";
import { useEmployerT } from "@/i18n/employerText";
import { ROLE_LOGIN } from "@/config/routes";
import { ApiError } from "@/services/api";
import {
  getEmployerProfile,
  updateEmployerProfile,
  type EmployerProfileData,
} from "@/services/employer";
import type { Language } from "@/types";

interface Draft {
  companyName: string;
  contactName: string;
  phone: string;
  city: string;
  state: string;
}
type DraftErrors = Partial<Record<"companyName" | "phone", string>>;

const draftFrom = (p: EmployerProfileData): Draft => ({
  companyName: p.companyName || "",
  contactName: p.contactName || "",
  phone: p.phone || "",
  city: p.city || "",
  state: p.state || "",
});

const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];
const PHOTO_SIZE = 256;

/** Centre-crops the picked image to a square and returns a small JPEG data URL (≈20–40 KB). */
function resizePhoto(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const side = Math.min(img.naturalWidth, img.naturalHeight);
      if (!side) return reject(new Error("empty image"));
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = PHOTO_SIZE;
      const ctx = canvas.getContext("2d");
      if (!ctx) return reject(new Error("no canvas"));
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, PHOTO_SIZE, PHOTO_SIZE);
      ctx.drawImage(
        img,
        (img.naturalWidth - side) / 2,
        (img.naturalHeight - side) / 2,
        side,
        side,
        0,
        0,
        PHOTO_SIZE,
        PHOTO_SIZE,
      );
      resolve(canvas.toDataURL("image/jpeg", 0.85));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("bad image"));
    };
    img.src = url;
  });
}

/** Language name in English, shown small under the native script label. */
const LANGUAGES: { code: Language; label: string; english: string }[] = [
  { code: "en", label: LANGUAGE_META.en.label, english: "English" },
  { code: "hi", label: LANGUAGE_META.hi.label, english: "Hindi" },
  { code: "mr", label: LANGUAGE_META.mr.label, english: "Marathi" },
];

const CARD =
  "rounded-2xl border border-slate-200/80 bg-white shadow-card overflow-hidden";

const INPUT =
  "w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-[14px] text-slate-900 outline-none transition-colors placeholder:text-slate-400 focus:border-brand focus:ring-2 focus:ring-brand/15";

function Field({
  label,
  error,
  children,
}: {
  label: string;
  error?: string;
  children: ReactNode;
}) {
  return (
    <label className="block min-w-0">
      <span className="mb-1.5 block text-[12.5px] font-medium text-slate-600">
        {label}
      </span>
      {children}
      {error && (
        <span role="alert" className="mt-1 block text-[12px] font-medium text-danger-700">
          {error}
        </span>
      )}
    </label>
  );
}

function SectionHeading({
  icon,
  title,
  sub,
}: {
  icon: ReactNode;
  title: string;
  sub?: string;
}) {
  return (
    <div className="flex items-start gap-3">
      <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-light text-[15px] text-brand">
        {icon}
      </span>
      <div className="min-w-0">
        <h2 className="m-0 text-[15px] font-semibold tracking-tight text-slate-900">
          {title}
        </h2>
        {sub && <p className="m-0 mt-0.5 text-[13px] text-slate-500">{sub}</p>}
      </div>
    </div>
  );
}

export default function EmployerProfile() {
  const { tr } = useEmployerT();
  const router = useRouter();
  const { employer, logout, setEmployer } = useAuth();
  const { language, setLanguage, enabledLanguages } = useLanguage();
  const [copied, setCopied] = useState(false);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const noteTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const detailsRef = useRef<HTMLElement | null>(null);
  const photoInput = useRef<HTMLInputElement | null>(null);

  const [profile, setProfile] = useState<EmployerProfileData | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [errors, setErrors] = useState<DraftErrors>({});
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [savedNote, setSavedNote] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoError, setPhotoError] = useState("");

  const loadProfile = () => {
    setLoadFailed(false);
    getEmployerProfile()
      .then(setProfile)
      .catch(() => setLoadFailed(true));
  };

  useEffect(() => {
    loadProfile();
    return () => {
      if (copyTimer.current) clearTimeout(copyTimer.current);
      if (noteTimer.current) clearTimeout(noteTimer.current);
    };
  }, []);

  const company = employer?.companyName?.trim() || "—";
  const email = employer?.email || "";
  const photo = profile?.photo ?? employer?.photo ?? "";
  const initials =
    company
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0])
      .join("")
      .toUpperCase() || "E";

  /** Keeps the header (name + photo) in step with what was just saved. */
  const syncSession = (saved: EmployerProfileData) => {
    if (employer)
      setEmployer({ ...employer, companyName: saved.companyName, photo: saved.photo });
  };

  const flashSaved = () => {
    setSavedNote(true);
    if (noteTimer.current) clearTimeout(noteTimer.current);
    noteTimer.current = setTimeout(() => setSavedNote(false), 3500);
  };

  const startEdit = () => {
    if (!profile) return;
    setDraft(draftFrom(profile));
    setErrors({});
    setSaveError("");
    setSavedNote(false);
    setEditing(true);
    requestAnimationFrame(() =>
      detailsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }),
    );
  };

  const cancelEdit = () => {
    setEditing(false);
    setErrors({});
    setSaveError("");
  };

  const setField = (key: keyof Draft, value: string) =>
    setDraft((d) => (d ? { ...d, [key]: value } : d));

  const validate = (d: Draft): DraftErrors => {
    const e: DraftErrors = {};
    const name = d.companyName.trim();
    if (name.length < 2 || name.length > 100) e.companyName = tr("pf_errName");
    const phone = d.phone.replace(/[\s-]/g, "");
    if (phone && !/^\+?\d{10,15}$/.test(phone)) e.phone = tr("pf_errPhone");
    return e;
  };

  const handleSave = async () => {
    if (!draft || saving) return;
    const found = validate(draft);
    setErrors(found);
    if (Object.keys(found).length) return;
    setSaving(true);
    setSaveError("");
    try {
      const saved = await updateEmployerProfile(draft);
      setProfile(saved);
      syncSession(saved);
      setEditing(false);
      flashSaved();
    } catch (err) {
      setSaveError(err instanceof ApiError && err.message ? err.message : tr("pf_saveFailed"));
    } finally {
      setSaving(false);
    }
  };

  const savePhoto = async (value: string) => {
    setPhotoBusy(true);
    setPhotoError("");
    try {
      const saved = await updateEmployerProfile({ photo: value });
      setProfile(saved);
      syncSession(saved);
    } catch (err) {
      setPhotoError(err instanceof ApiError && err.message ? err.message : tr("pf_photoFailed"));
    } finally {
      setPhotoBusy(false);
    }
  };

  const handlePhotoPick = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ""; // lets the same file be picked again
    if (!file || !profile) return;
    if (!PHOTO_TYPES.includes(file.type)) {
      setPhotoError(tr("pf_photoInvalid"));
      return;
    }
    setPhotoError("");
    setPhotoBusy(true);
    try {
      await savePhoto(await resizePhoto(file));
    } catch {
      setPhotoBusy(false);
      setPhotoError(tr("pf_photoInvalid"));
    }
  };

  const handleLogout = () => {
    logout();
    router.push(ROLE_LOGIN.employer);
  };

  const handleCopy = async () => {
    if (!email) return;
    try {
      await navigator.clipboard.writeText(email);
      setCopied(true);
      if (copyTimer.current) clearTimeout(copyTimer.current);
      copyTimer.current = setTimeout(() => setCopied(false), 1800);
    } catch {
      /* clipboard unavailable — ignore */
    }
  };

  const location = profile ? [profile.city, profile.state].filter(Boolean).join(", ") : "";

  return (
    <EmployerShell>
      <div className="mx-auto flex max-w-[760px] flex-col gap-5 px-4 py-6 sm:px-6 sm:py-8">
        <div>
          <h1 className="m-0 text-[22px] font-semibold tracking-tight text-slate-900 sm:text-[26px]">
            {tr("pf_title")}
          </h1>
          <p className="m-0 mt-1 text-[14px] text-slate-500">{tr("pf_sub")}</p>
        </div>

        {/* ── Identity hero ── */}
        <section className={CARD}>
          <div
            className="relative h-24 sm:h-28"
            style={{
              backgroundImage:
                "radial-gradient(circle at 15% 20%, rgba(255,255,255,.22) 0, transparent 38%), radial-gradient(circle at 85% 90%, rgba(255,255,255,.14) 0, transparent 42%), linear-gradient(120deg, #004f73 0%, #006491 55%, #0a86b8 100%)",
            }}
            aria-hidden
          >
            <span className="absolute right-4 top-4 inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-[11.5px] font-medium text-white ring-1 ring-inset ring-white/30 backdrop-blur-sm">
              <FiShield className="text-[12px]" />
              {tr("pf_badge")}
            </span>
          </div>

          <div className="relative px-5 pb-5 sm:px-6 sm:pb-6">
            <div className="-mt-9 flex flex-wrap items-end gap-x-4 gap-y-3 sm:-mt-10">
              {/* Avatar with photo upload */}
              <div className="relative shrink-0">
                <span className="flex h-[72px] w-[72px] items-center justify-center overflow-hidden rounded-2xl border-4 border-white bg-brand-light text-[24px] font-semibold text-brand shadow-lift sm:h-20 sm:w-20 sm:text-[26px]">
                  {photo ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={photo}
                      alt={company}
                      className={`h-full w-full object-cover transition-opacity ${photoBusy ? "opacity-50" : ""}`}
                    />
                  ) : (
                    initials
                  )}
                </span>
                <input
                  ref={photoInput}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={handlePhotoPick}
                />
                <button
                  type="button"
                  onClick={() => photoInput.current?.click()}
                  disabled={!profile || photoBusy}
                  title={photo ? tr("pf_changePhoto") : tr("pf_addPhoto")}
                  aria-label={photo ? tr("pf_changePhoto") : tr("pf_addPhoto")}
                  className="absolute -bottom-1.5 -right-1.5 flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border-2 border-white bg-brand text-[13px] text-white shadow-card transition-colors hover:bg-brand-dark disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <FiCamera />
                </button>
                {photo && (
                  <button
                    type="button"
                    onClick={() => void savePhoto("")}
                    disabled={photoBusy}
                    title={tr("pf_removePhoto")}
                    aria-label={tr("pf_removePhoto")}
                    className="absolute -bottom-1.5 -left-1.5 flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border-2 border-white bg-white text-[12px] text-slate-500 shadow-card transition-colors hover:bg-danger-50 hover:text-danger-700 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    <FiTrash2 />
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={startEdit}
                disabled={!profile || editing}
                className="order-last ml-auto flex h-9 shrink-0 cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 text-[13px] font-medium text-slate-700 transition-colors hover:border-brand/40 hover:bg-brand-light hover:text-brand disabled:cursor-not-allowed disabled:opacity-50"
              >
                <FiEdit2 className="text-[14px]" /> {tr("pf_edit")}
              </button>
              <div className="min-w-0 flex-1 pb-1">
                <p className="m-0 truncate text-[20px] font-semibold tracking-tight text-slate-900 sm:text-[22px]">
                  {company}
                </p>
              </div>
            </div>

            {photoError && (
              <p
                role="alert"
                className="m-0 mt-4 rounded-lg bg-danger-50 px-3 py-2 text-[13px] font-medium text-danger-700"
              >
                {photoError}
              </p>
            )}

            <div className="mt-5 flex min-w-0 items-center gap-3 rounded-xl border border-slate-200/80 bg-slate-25 px-4 py-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white text-[16px] text-brand ring-1 ring-slate-200">
                <FiMail />
              </span>
              <div className="min-w-0 flex-1">
                <p className="m-0 text-[11.5px] font-medium uppercase tracking-wider text-slate-500">
                  {tr("pf_email")}
                </p>
                <p className="m-0 mt-0.5 truncate text-[14.5px] font-semibold text-slate-900">
                  {email || "—"}
                </p>
              </div>
              {email && (
                <button
                  type="button"
                  onClick={handleCopy}
                  title={copied ? tr("pf_copied") : tr("pf_copy")}
                  aria-label={copied ? tr("pf_copied") : tr("pf_copy")}
                  className={`flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg px-2.5 text-[12px] font-medium transition-colors ${copied ? "bg-success-50 text-success-700" : "text-slate-500 hover:bg-white hover:text-brand"}`}
                >
                  {copied ? <FiCheck /> : <FiCopy />}
                  <span className="hidden sm:inline">
                    {copied ? tr("pf_copied") : tr("pf_copy")}
                  </span>
                </button>
              )}
            </div>
          </div>
        </section>

        {/* ── Company details (view + edit) ── */}
        <section ref={detailsRef} className={`${CARD} scroll-mt-24 p-5 sm:p-6`}>
          <div className="flex items-start justify-between gap-3">
            <SectionHeading
              icon={<FiBriefcase />}
              title={tr("pf_details")}
              sub={tr("pf_detailsSub")}
            />
            {!editing && profile && (
              <button
                type="button"
                onClick={startEdit}
                className="flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg px-2.5 text-[12.5px] font-medium text-brand transition-colors hover:bg-brand-light"
              >
                <FiEdit2 /> {tr("pf_edit")}
              </button>
            )}
          </div>

          {savedNote && (
            <p
              role="status"
              className="m-0 mt-4 flex items-center gap-2 rounded-lg bg-success-50 px-3 py-2 text-[13px] font-medium text-success-700"
            >
              <FiCheck /> {tr("pf_saved")}
            </p>
          )}

          {!profile && !loadFailed && (
            <div className="mt-5 grid gap-4 sm:grid-cols-2" aria-hidden>
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="h-10 animate-pulse-soft rounded-lg bg-slate-100" />
              ))}
            </div>
          )}

          {loadFailed && (
            <div className="mt-4 flex items-center justify-between gap-3 rounded-lg bg-danger-50 px-3 py-2.5 text-[13px] text-danger-700">
              <span>{tr("pf_loadFailed")}</span>
              <button
                type="button"
                onClick={loadProfile}
                className="cursor-pointer font-semibold underline underline-offset-2"
              >
                {tr("pf_retry")}
              </button>
            </div>
          )}

          {profile && !editing && (
            <dl className="m-0 mt-5 grid gap-x-6 gap-y-4 sm:grid-cols-2">
              {(
                [
                  ["pf_company", profile.companyName],
                  ["pf_contactName", profile.contactName],
                  ["pf_phone", profile.phone],
                  ["pf_location", location],
                ] as const
              ).map(([key, value]) => (
                <div key={key} className="min-w-0">
                  <dt className="text-[11.5px] font-medium uppercase tracking-wider text-slate-500">
                    {tr(key)}
                  </dt>
                  <dd
                    className={`m-0 mt-1 break-words text-[14.5px] ${value ? "font-medium text-slate-900" : "text-slate-400"}`}
                  >
                    {value || tr("pf_notAdded")}
                  </dd>
                </div>
              ))}
            </dl>
          )}

          {editing && draft && (
            <form
              className="mt-5"
              noValidate
              onSubmit={(e) => {
                e.preventDefault();
                void handleSave();
              }}
            >
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <Field label={`${tr("pf_company")} *`} error={errors.companyName}>
                    <input
                      className={INPUT}
                      value={draft.companyName}
                      maxLength={100}
                      onChange={(e) => setField("companyName", e.target.value)}
                      autoFocus
                    />
                  </Field>
                </div>
                <Field label={tr("pf_contactName")}>
                  <input
                    className={INPUT}
                    value={draft.contactName}
                    maxLength={80}
                    onChange={(e) => setField("contactName", e.target.value)}
                  />
                </Field>
                <Field label={tr("pf_phone")} error={errors.phone}>
                  <input
                    className={INPUT}
                    type="tel"
                    inputMode="tel"
                    value={draft.phone}
                    placeholder="+91 98765 43210"
                    onChange={(e) => setField("phone", e.target.value)}
                  />
                </Field>
                <Field label={tr("pf_city")}>
                  <input
                    className={INPUT}
                    value={draft.city}
                    maxLength={60}
                    onChange={(e) => setField("city", e.target.value)}
                  />
                </Field>
                <Field label={tr("pf_state")}>
                  <input
                    className={INPUT}
                    value={draft.state}
                    maxLength={60}
                    onChange={(e) => setField("state", e.target.value)}
                  />
                </Field>
              </div>

              <p className="m-0 mt-3 text-[12.5px] text-slate-500">
                {tr("pf_emailLocked")}
              </p>

              {saveError && (
                <p
                  role="alert"
                  className="m-0 mt-3 rounded-lg bg-danger-50 px-3 py-2 text-[13px] font-medium text-danger-700"
                >
                  {saveError}
                </p>
              )}

              <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={cancelEdit}
                  disabled={saving}
                  className="h-10 cursor-pointer rounded-lg border border-slate-200 bg-white px-4 text-[13.5px] font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-60"
                >
                  {tr("pf_cancel")}
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="h-10 cursor-pointer rounded-lg bg-brand px-5 text-[13.5px] font-medium text-white transition-colors hover:bg-brand-dark disabled:cursor-not-allowed disabled:opacity-70"
                >
                  {saving ? tr("pf_saving") : tr("pf_save")}
                </button>
              </div>
            </form>
          )}
        </section>

        {/* ── Language ── */}
        <section className={`${CARD} p-5 sm:p-6`}>
          <SectionHeading
            icon={<FiGlobe />}
            title={tr("pf_language")}
            sub={tr("pf_languageSub")}
          />
          <div
            className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3"
            role="radiogroup"
            aria-label={tr("pf_language")}
          >
            {LANGUAGES.filter((l) => enabledLanguages.includes(l.code)).map(
              (l) => {
                const on = language === l.code;
                return (
                  <button
                    key={l.code}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => setLanguage(l.code)}
                    className={`group relative flex cursor-pointer items-center justify-between gap-3 rounded-xl border px-4 py-3.5 text-left transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 ${on ? "border-brand bg-brand-light/60 shadow-card ring-1 ring-brand" : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-25"}`}
                  >
                    <span className="min-w-0">
                      <span
                        className={`block text-[16px] font-semibold ${on ? "text-brand-dark" : "text-slate-900"}`}
                      >
                        {l.label}
                      </span>
                      {l.english !== l.label && (
                        <span className="mt-0.5 block text-[12px] text-slate-500">
                          {l.english}
                        </span>
                      )}
                    </span>
                    <span
                      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-[11px] transition-colors ${on ? "border-brand bg-brand text-white" : "border-slate-300 bg-white text-transparent group-hover:border-slate-400"}`}
                    >
                      <FiCheck />
                    </span>
                  </button>
                );
              },
            )}
          </div>
        </section>

        {/* ── Session ── */}
        <section
          className={`${CARD} flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6`}
        >
          <div className="min-w-0">
            <h2 className="m-0 text-[15px] font-semibold tracking-tight text-slate-900">
              {tr("pf_session")}
            </h2>
            <p className="m-0 mt-0.5 text-[13px] text-slate-500">
              {tr("pf_logoutSub")}
            </p>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="flex h-10 shrink-0 cursor-pointer items-center justify-center gap-2 rounded-lg border border-danger-100 bg-danger-50 px-4 text-[13.5px] font-medium text-danger-700 transition-colors hover:border-danger-500/40 hover:bg-danger-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-danger-500/40"
          >
            <FiLogOut /> {tr("pf_logout")}
          </button>
        </section>
      </div>
    </EmployerShell>
  );
}