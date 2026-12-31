"use client";

import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import { useRouter } from "next/navigation";
import {
  FiCamera,
  FiCheck,
  FiCopy,
  FiLogOut,
  FiSave,
  FiTrash2,
} from "react-icons/fi";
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

const LANGUAGES: { code: Language; label: string; english: string }[] = [
  { code: "en", label: LANGUAGE_META.en.label, english: "English" },
  { code: "hi", label: LANGUAGE_META.hi.label, english: "Hindi" },
  { code: "mr", label: LANGUAGE_META.mr.label, english: "Marathi" },
];

const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];
const PHOTO_SIZE = 256;

const inputCls =
  "w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-[13.5px] text-slate-900 outline-none focus:border-brand focus:ring-2 focus:ring-brand/15";

/** Centre-crops the picked image to a square and returns a small JPEG data URL (~20-40 KB). */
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

export default function EmployerProfile() {
  const { tr } = useEmployerT();
  const router = useRouter();
  const { employer, logout, setEmployer } = useAuth();
  const { language, setLanguage, enabledLanguages } = useLanguage();

  const [copied, setCopied] = useState(false);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const photoInput = useRef<HTMLInputElement | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoError, setPhotoError] = useState("");
  const [photo, setPhoto] = useState(employer?.photo || "");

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
  const [email, setEmail] = useState(employer?.email || "");
  const [loadingProfile, setLoadingProfile] = useState(true);
  const [savingProfile, setSavingProfile] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);

  useEffect(() => {
    getEmployerProfile()
      .then((p) => {
        setEmail(p.email || employer?.email || "");
        setPhoto(p.photo || "");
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
    return () => {
      if (copyTimer.current) clearTimeout(copyTimer.current);
    };
  }, [employer?.email]);

  const company =
    form.companyName?.trim() || employer?.companyName?.trim() || "—";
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
      setEmployer({
        ...(employer || { _id: updated._id }),
        companyName: updated.companyName,
        contactName: updated.contactName,
        phone: updated.phone,
        industry: updated.industry,
        address: updated.address,
        city: updated.city,
        state: updated.state,
        pincode: updated.pincode,
        website: updated.website,
        about: updated.about,
        governmentIdType: updated.governmentIdType,
        governmentIdMasked: updated.governmentIdMasked,
      });
      setForm((f) => ({
        ...f,
        website: updated.website ?? f.website,
        governmentIdNumber: "",
        governmentIdType: updated.governmentIdType || f.governmentIdType,
        governmentIdMasked: updated.governmentIdMasked || f.governmentIdMasked,
      }));
      setRefreshTick((t) => t + 1);
      toast(tr("pf_saved"), "success");
    } catch (caught) {
      toast(
        caught instanceof ApiError ? caught.message : tr("pf_saveFailed"),
        "error",
      );
    } finally {
      setSavingProfile(false);
    }
  };

  const handlePhotoPick = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!PHOTO_TYPES.includes(file.type)) {
      setPhotoError(tr("pf_photoInvalid"));
      return;
    }
    setPhotoBusy(true);
    setPhotoError("");
    try {
      const dataUrl = await resizePhoto(file);
      const updated = await updateEmployerProfile({ photo: dataUrl });
      const nextPhoto = updated.photo ?? dataUrl;
      setPhoto(nextPhoto);
      if (employer) setEmployer({ ...employer, photo: nextPhoto });
      toast(tr("pf_saved"), "success");
    } catch (caught) {
      setPhotoError(
        caught instanceof ApiError ? caught.message : tr("pf_photoFailed"),
      );
    } finally {
      setPhotoBusy(false);
    }
  };

  const handlePhotoRemove = async () => {
    setPhotoBusy(true);
    setPhotoError("");
    try {
      await updateEmployerProfile({ photo: "" });
      setPhoto("");
      if (employer) setEmployer({ ...employer, photo: "" });
      toast(tr("pf_saved"), "success");
    } catch (caught) {
      setPhotoError(
        caught instanceof ApiError ? caught.message : tr("pf_photoFailed"),
      );
    } finally {
      setPhotoBusy(false);
    }
  };

  const handleCopy = async () => {
    if (!email) return;
    try {
      await navigator.clipboard.writeText(email);
      setCopied(true);
      if (copyTimer.current) clearTimeout(copyTimer.current);
      copyTimer.current = setTimeout(() => setCopied(false), 1800);
    } catch {
      /* clipboard unavailable */
    }
  };

  const handleLogout = () => {
    logout();
    router.push(ROLE_LOGIN.employer);
  };

  return (
    <EmployerShell>
      <div className="mx-auto flex max-w-[780px] flex-col gap-5 px-4 py-6 sm:px-6">
        <div>
          <h1 className="m-0 text-[20px] font-semibold tracking-tight text-slate-900 sm:text-[22px]">
            {tr("pf_title")}
          </h1>
          <p className="m-0 mt-1 text-[13.5px] text-slate-500">
            {tr("pf_sub")}
          </p>
        </div>

        <section className="hm-glass rounded-2xl p-5 sm:p-6">
          <h2 className="m-0 mb-4 text-[11.5px] font-semibold uppercase tracking-wider text-slate-500">
            {tr("pf_account")}
          </h2>

          <div className="mb-5 flex flex-wrap items-center gap-4">
            <span className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-full border border-brand/20 bg-brand-light text-[18px] font-semibold text-brand">
              {photo ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  loading="lazy"
                  decoding="async"
                  src={photo}
                  alt=""
                  className="h-full w-full object-cover"
                />
              ) : (
                initials
              )}
            </span>

            <dl className="m-0 grid min-w-0 flex-1 gap-3 sm:grid-cols-2">
              <div className="min-w-0">
                <dt className="text-[12px] text-slate-500">
                  {tr("pf_company")}
                </dt>
                <dd className="m-0 mt-0.5 truncate text-[14.5px] font-semibold text-slate-900">
                  {company}
                </dd>
              </div>
              <div className="min-w-0">
                <dt className="text-[12px] text-slate-500">{tr("pf_email")}</dt>
                <dd className="m-0 mt-0.5 flex items-center gap-2 text-[14.5px] font-semibold text-slate-900">
                  <span className="truncate">{email || "—"}</span>
                  {email && (
                    <button
                      type="button"
                      onClick={() => void handleCopy()}
                      title={copied ? tr("pf_copied") : tr("pf_copy")}
                      aria-label={copied ? tr("pf_copied") : tr("pf_copy")}
                      className={`flex h-7 shrink-0 cursor-pointer items-center gap-1 rounded-md px-2 text-[11.5px] font-medium transition-colors ${copied ? "bg-emerald-50 text-emerald-700" : "text-slate-500 hover:bg-slate-100 hover:text-brand"}`}
                    >
                      {copied ? <FiCheck /> : <FiCopy />}
                      <span className="hidden sm:inline">
                        {copied ? tr("pf_copied") : tr("pf_copy")}
                      </span>
                    </button>
                  )}
                </dd>
              </div>
            </dl>

            <div className="flex items-center gap-2">
              <input
                ref={photoInput}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={(e) => void handlePhotoPick(e)}
              />
              <button
                type="button"
                disabled={photoBusy}
                onClick={() => photoInput.current?.click()}
                className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-[12.5px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                <FiCamera size={13} />
                {photo ? tr("pf_changePhoto") : tr("pf_addPhoto")}
              </button>
              {photo && (
                <button
                  type="button"
                  disabled={photoBusy}
                  onClick={() => void handlePhotoRemove()}
                  aria-label={tr("pf_removePhoto")}
                  className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-[12.5px] font-medium text-rose-600 hover:border-rose-200 hover:bg-rose-50 disabled:opacity-50"
                >
                  <FiTrash2 size={13} />
                </button>
              )}
            </div>
          </div>

          {photoError && (
            <p
              role="alert"
              className="mb-3 mt-0 text-[12.5px] font-medium text-rose-600"
            >
              {photoError}
            </p>
          )}

          <form
            onSubmit={(e) => void handleSave(e)}
            className="border-t border-slate-100 pt-4"
          >
            <div className="grid gap-3.5 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1 block text-[12px] font-medium text-slate-700">
                  Company / business name *
                </span>
                <input
                  value={form.companyName}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, companyName: e.target.value }))
                  }
                  className={inputCls}
                  disabled={loadingProfile}
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-[12px] font-medium text-slate-700">
                  Contact person name *
                </span>
                <input
                  value={form.contactName}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, contactName: e.target.value }))
                  }
                  placeholder="Full name"
                  className={inputCls}
                  disabled={loadingProfile}
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-[12px] font-medium text-slate-700">
                  Phone number *
                </span>
                <input
                  value={form.phone}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, phone: e.target.value }))
                  }
                  placeholder="10-digit mobile number"
                  className={inputCls}
                  disabled={loadingProfile}
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-[12px] font-medium text-slate-700">
                  Industry / business type *
                </span>
                <input
                  value={form.industry}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, industry: e.target.value }))
                  }
                  placeholder="e.g. Hospitality, Construction, Logistics"
                  className={inputCls}
                  disabled={loadingProfile}
                />
              </label>
              <label className="block sm:col-span-2">
                <span className="mb-1 block text-[12px] font-medium text-slate-700">
                  Complete business address *
                </span>
                <input
                  value={form.address}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, address: e.target.value }))
                  }
                  placeholder="Shop / building no., street, landmark"
                  className={inputCls}
                  disabled={loadingProfile}
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-[12px] font-medium text-slate-700">
                  City *
                </span>
                <input
                  value={form.city}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, city: e.target.value }))
                  }
                  placeholder="e.g. Nashik"
                  className={inputCls}
                  disabled={loadingProfile}
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-[12px] font-medium text-slate-700">
                  State *
                </span>
                <input
                  value={form.state}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, state: e.target.value }))
                  }
                  placeholder="e.g. Maharashtra"
                  className={inputCls}
                  disabled={loadingProfile}
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-[12px] font-medium text-slate-700">
                  PIN Code *
                </span>
                <input
                  value={form.pincode}
                  onChange={(e) =>
                    setForm((f) => ({
                      ...f,
                      pincode: e.target.value.replace(/\D/g, "").slice(0, 6),
                    }))
                  }
                  placeholder="6-digit PIN code"
                  maxLength={6}
                  className={inputCls}
                  disabled={loadingProfile}
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-[12px] font-medium text-slate-700">
                  Company size
                </span>
                <input
                  value={form.companySize}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, companySize: e.target.value }))
                  }
                  placeholder="e.g. 10-50 employees"
                  className={inputCls}
                  disabled={loadingProfile}
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-[12px] font-medium text-slate-700">
                  Government ID type *
                </span>
                <select
                  value={form.governmentIdType}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, governmentIdType: e.target.value }))
                  }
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
                  Government ID number *
                  {form.governmentIdMasked
                    ? ` (Saved: ${form.governmentIdMasked})`
                    : ""}
                </span>
                <input
                  value={form.governmentIdNumber}
                  onChange={(e) =>
                    setForm((f) => ({
                      ...f,
                      governmentIdNumber: e.target.value,
                    }))
                  }
                  placeholder={
                    form.governmentIdMasked
                      ? "Enter only to replace saved ID"
                      : "Enter ID number (masked automatically)"
                  }
                  className={inputCls}
                  disabled={loadingProfile}
                />
              </label>
              <label className="block sm:col-span-2">
                <span className="mb-1 block text-[12px] font-medium text-slate-700">
                  Website URL{" "}
                  <span className="font-normal text-slate-400">(optional)</span>
                </span>
                <input
                  value={form.website}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, website: e.target.value }))
                  }
                  placeholder="Optional (e.g. https://company.com)"
                  className={inputCls}
                  disabled={loadingProfile}
                />
              </label>
            </div>
            <label className="mt-3.5 block">
              <span className="mb-1 block text-[12px] font-medium text-slate-700">
                Business description / about company *
              </span>
              <textarea
                rows={3}
                value={form.about}
                onChange={(e) =>
                  setForm((f) => ({ ...f, about: e.target.value }))
                }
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
                <FiSave size={14} />{" "}
                {savingProfile ? tr("pf_saving") : tr("pf_save")}
              </button>
            </div>
          </form>
        </section>

        <ProfileVerificationSection
          role="employer"
          refreshTrigger={refreshTick}
        />

        <section className="hm-glass rounded-2xl p-5 sm:p-6">
          <h2 className="m-0 text-[11.5px] font-semibold uppercase tracking-wider text-slate-500">
            {tr("pf_language")}
          </h2>
          <p className="m-0 mb-4 mt-1 text-[13px] text-slate-500">
            {tr("pf_languageSub")}
          </p>
          <div
            className="flex flex-wrap gap-2"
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
                    className={`flex h-9 cursor-pointer items-center gap-2 rounded-lg px-4 text-[13px] font-medium transition-colors ${on ? "bg-brand text-white" : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"}`}
                  >
                    {on && <FiCheck />}
                    <span>{l.label}</span>
                    <span
                      className={`text-[11px] ${on ? "text-white/80" : "text-slate-400"}`}
                    >
                      {l.english}
                    </span>
                  </button>
                );
              },
            )}
          </div>
        </section>

        <section className="hm-glass flex flex-wrap items-center justify-between gap-4 rounded-2xl p-5 sm:p-6">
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
            className="flex h-10 shrink-0 cursor-pointer items-center justify-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-4 text-[13.5px] font-medium text-rose-700 transition-colors hover:bg-rose-100"
          >
            <FiLogOut /> {tr("pf_logout")}
          </button>
        </section>
      </div>
    </EmployerShell>
  );
}
