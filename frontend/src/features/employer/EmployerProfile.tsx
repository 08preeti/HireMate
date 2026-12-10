"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { FiCheck, FiLogOut, FiSave } from "react-icons/fi";
import EmployerShell from "@/components/layout/EmployerShell";
import ProfileVerificationSection from "@/components/profile/ProfileVerificationSection";
import { toast } from "@/components/ui/Toast";
import { useAuth } from "@/context/AuthContext";
import { LANGUAGE_META, useLanguage } from "@/context/LanguageContext";
import { useEmployerT } from "@/i18n/employerText";
import { ROLE_LOGIN } from "@/config/routes";
import { ApiError } from "@/services/api";
import { getEmployerProfile, updateEmployerProfile } from "@/services/employer";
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

const inputCls =
  "w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-[13.5px] text-slate-900 outline-none focus:border-brand focus:ring-2 focus:ring-brand/15";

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

  const [form, setForm] = useState({
    companyName: employer?.companyName || "",
    contactName: employer?.contactName || "",
    phone: employer?.phone || "",
    industry: employer?.industry || "",
    address: employer?.address || "",
    city: employer?.city || "",
    state: employer?.state || "",
    pincode: employer?.pincode || "",
    companySize: employer?.companySize || "",
    website: employer?.website || "",
    about: employer?.about || "",
    governmentIdType: employer?.governmentIdType || "",
    governmentIdNumber: "",
    governmentIdMasked: employer?.governmentIdMasked || "",
  });
  const [loadingProfile, setLoadingProfile] = useState(true);
  const [savingProfile, setSavingProfile] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);

  useEffect(() => {
    getEmployerProfile()
      .then((p) => {
        setForm({
          companyName: p.companyName || "",
          contactName: p.contactName || "",
          phone: p.phone || "",
          industry: p.industry || "",
          address: p.address || "",
          city: p.city || "",
          state: p.state || "",
          pincode: p.pincode || "",
          companySize: p.companySize || "",
          website: p.website || "",
          about: p.about || "",
          governmentIdType: p.governmentIdType || "",
          governmentIdNumber: "",
          governmentIdMasked: p.governmentIdMasked || "",
        });
      })
      .catch(() => {})
      .finally(() => setLoadingProfile(false));
  }, []);

  const company = form.companyName?.trim() || employer?.companyName?.trim() || "—";
  const initials =
    company
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0])
      .join("")
      .toUpperCase() || "E";

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const payload = {
        companyName: form.companyName,
        contactName: form.contactName,
        phone: form.phone,
        industry: form.industry,
        address: form.address,
        city: form.city,
        state: form.state,
        pincode: form.pincode,
        companySize: form.companySize.trim(),
        website: form.website.trim(),
        about: form.about.trim(),
        ...(form.governmentIdType && form.governmentIdNumber.trim()
          ? {
              governmentIdType: form.governmentIdType,
              governmentIdNumber: form.governmentIdNumber.trim(),
            }
          : {}),
      };
      const updated = await updateEmployerProfile(payload);
      setForm((f) => ({
        ...f,
        governmentIdNumber: "",
        governmentIdType: updated.governmentIdType || f.governmentIdType,
        governmentIdMasked: updated.governmentIdMasked || f.governmentIdMasked,
      }));
      setRefreshTick((t) => t + 1);
      toast("Company profile saved.", "success");
    } catch (caught) {
      toast(caught instanceof ApiError ? caught.message : "Could not save profile", "error");
    } finally {
      setSavingProfile(false);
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
      <div className="mx-auto flex max-w-[780px] flex-col gap-5 px-4 py-6 sm:px-6">
        <div>
          <h1 className="m-0 text-[20px] font-semibold tracking-tight text-slate-900 sm:text-[22px]">
            {tr("pf_title")}
          </h1>
          <p className="m-0 mt-1 text-[14px] text-slate-500">{tr("pf_sub")}</p>
        </div>

        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="m-0 mb-4 text-[11.5px] font-semibold uppercase tracking-wider text-slate-500">
            {tr("pf_account")}
          </h2>
          <div className="mb-5 flex items-center gap-4">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-brand/20 bg-brand-light text-[16px] font-semibold text-brand">
              {initials}
            </span>
            <dl className="m-0 grid flex-1 min-w-0 gap-3 sm:grid-cols-2">
              <div className="min-w-0">
                <dt className="text-[12px] text-slate-500">{tr("pf_company")}</dt>
                <dd className="m-0 mt-0.5 truncate text-[14.5px] font-semibold text-slate-900">{company}</dd>
              </div>
              <div className="min-w-0">
                <dt className="text-[12px] text-slate-500">{tr("pf_email")}</dt>
                <dd className="m-0 mt-0.5 truncate text-[14.5px] font-semibold text-slate-900">{employer?.email || "—"}</dd>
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

          <form onSubmit={(e) => void handleSave(e)} className="border-t border-slate-100 pt-4">
            <div className="grid gap-3.5 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1 block text-[12px] font-medium text-slate-700">Company / business name *</span>
                <input
                  value={form.companyName}
                  onChange={(e) => setForm((f) => ({ ...f, companyName: e.target.value }))}
                  className={inputCls}
                  disabled={loadingProfile}
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-[12px] font-medium text-slate-700">Contact person name *</span>
                <input
                  value={form.contactName}
                  onChange={(e) => setForm((f) => ({ ...f, contactName: e.target.value }))}
                  placeholder="Full name"
                  className={inputCls}
                  disabled={loadingProfile}
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-[12px] font-medium text-slate-700">Phone number *</span>
                <input
                  value={form.phone}
                  onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
                  placeholder="10-digit mobile number"
                  className={inputCls}
                  disabled={loadingProfile}
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-[12px] font-medium text-slate-700">Industry / business type *</span>
                <input
                  value={form.industry}
                  onChange={(e) => setForm((f) => ({ ...f, industry: e.target.value }))}
                  placeholder="e.g. Hospitality, Construction, Logistics"
                  className={inputCls}
                  disabled={loadingProfile}
                />
              </label>
              <label className="block sm:col-span-2">
                <span className="mb-1 block text-[12px] font-medium text-slate-700">Complete business address *</span>
                <input
                  value={form.address}
                  onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))}
                  placeholder="Shop / building no., street, landmark"
                  className={inputCls}
                  disabled={loadingProfile}
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-[12px] font-medium text-slate-700">City *</span>
                <input
                  value={form.city}
                  onChange={(e) => setForm((f) => ({ ...f, city: e.target.value }))}
                  placeholder="e.g. Nashik"
                  className={inputCls}
                  disabled={loadingProfile}
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-[12px] font-medium text-slate-700">State *</span>
                <input
                  value={form.state}
                  onChange={(e) => setForm((f) => ({ ...f, state: e.target.value }))}
                  placeholder="e.g. Maharashtra"
                  className={inputCls}
                  disabled={loadingProfile}
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-[12px] font-medium text-slate-700">PIN Code *</span>
                <input
                  value={form.pincode}
                  onChange={(e) => setForm((f) => ({ ...f, pincode: e.target.value.replace(/\D/g, "").slice(0, 6) }))}
                  placeholder="6-digit PIN code"
                  maxLength={6}
                  className={inputCls}
                  disabled={loadingProfile}
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-[12px] font-medium text-slate-700">Company size</span>
                <input
                  value={form.companySize}
                  onChange={(e) => setForm((f) => ({ ...f, companySize: e.target.value }))}
                  placeholder="e.g. 10-50 employees"
                  className={inputCls}
                  disabled={loadingProfile}
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-[12px] font-medium text-slate-700">Government ID type *</span>
                <select
                  value={form.governmentIdType}
                  onChange={(e) => setForm((f) => ({ ...f, governmentIdType: e.target.value }))}
                  className={inputCls}
                  disabled={loadingProfile}
                >
                  <option value="">Select ID type</option>
                  <option value="aadhaar">Aadhaar Card</option>
                  <option value="pan">PAN Card</option>
                  <option value="driving_license">Driving License</option>
                  <option value="voter_id">Voter ID</option>
                  <option value="passport">Passport</option>
                </select>
              </label>
              <label className="block">
                <span className="mb-1 block text-[12px] font-medium text-slate-700">
                  Government ID number *{form.governmentIdMasked ? ` (Saved: ${form.governmentIdMasked})` : ""}
                </span>
                <input
                  value={form.governmentIdNumber}
                  onChange={(e) => setForm((f) => ({ ...f, governmentIdNumber: e.target.value }))}
                  placeholder={form.governmentIdMasked ? "Enter only to replace saved ID" : "Enter ID number (masked automatically)"}
                  className={inputCls}
                  disabled={loadingProfile}
                />
              </label>
              <label className="block sm:col-span-2">
                <span className="mb-1 block text-[12px] font-medium text-slate-700">
                  Website URL <span className="font-normal text-slate-400">(optional)</span>
                </span>
                <input
                  value={form.website}
                  onChange={(e) => setForm((f) => ({ ...f, website: e.target.value }))}
                  placeholder="Optional (e.g. https://company.com)"
                  className={inputCls}
                  disabled={loadingProfile}
                />
              </label>
            </div>
            <label className="mt-3.5 block">
              <span className="mb-1 block text-[12px] font-medium text-slate-700">Business description / about company *</span>
              <textarea
                rows={3}
                value={form.about}
                onChange={(e) => setForm((f) => ({ ...f, about: e.target.value }))}
                placeholder="Brief overview of your business"
                className={inputCls}
                disabled={loadingProfile}
              />
            </label>
            <div className="mt-4 flex justify-end">
              <button
                type="submit"
                disabled={savingProfile || loadingProfile}
                className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-brand px-4 py-2 text-[13px] font-semibold text-white hover:opacity-95 disabled:opacity-60"
              >
                <FiSave size={14} /> {savingProfile ? "Saving…" : "Save company details"}
              </button>
            </div>
          </form>
        </section>

        <ProfileVerificationSection role="employer" refreshTrigger={refreshTick} />

        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="m-0 text-[11.5px] font-semibold uppercase tracking-wider text-slate-500">
            {tr("pf_language")}
          </h2>
          <p className="m-0 mb-4 mt-1 text-[13px] text-slate-500">
            {tr("pf_languageSub")}
          </p>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={tr("pf_language")}>
            {LANGUAGES.filter((l) => enabledLanguages.includes(l.code)).map((l) => {
              const on = language === l.code;
              return (
                <button
                  key={l.code}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => setLanguage(l.code)}
                  className={`flex h-9 cursor-pointer items-center gap-2 rounded-lg px-4 text-[13px] font-medium transition-colors ${on ? "bg-brand text-white" : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"}`}
                >
                  {on && <FiCheck />} {l.label}
                </button>
              );
            })}
          </div>
        </section>

        <button
          type="button"
          onClick={handleLogout}
          className="flex h-9 cursor-pointer items-center gap-2 self-start rounded-lg border border-slate-200 bg-white px-4 text-[13px] font-medium text-slate-700 transition-colors hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700"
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