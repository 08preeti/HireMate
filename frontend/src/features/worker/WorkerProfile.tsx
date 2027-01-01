"use client";

import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type ReactNode,
} from "react";
import Link from "next/link";
import {
  FiArrowRight,
  FiBriefcase,
  FiCamera,
  FiCheck,
  FiCheckCircle,
  FiClock,
  FiEdit2,
  FiEye,
  FiHome,
  FiMapPin,
  FiPhone,
  FiPlus,
  FiShield,
  FiStar,
  FiTool,
  FiTrash2,
  FiUser,
  FiX,
} from "react-icons/fi";
import ProfileVerificationSection from "@/components/profile/ProfileVerificationSection";
import GenderPicker, { type Gender } from "@/components/ui/GenderPicker";
import { toast } from "@/components/ui/Toast";
import TranslatedText from "@/components/ui/TranslatedText";
import {
  CARD,
  ErrorPanel,
  LoadingCards,
  PageContainer,
  PageHeader,
  Stars,
} from "@/components/worker/WorkerUi";
import { useAuth } from "@/context/AuthContext";
import { useL } from "@/hooks/useL";
import { localizedTradeLabel } from "@/i18n/jobLabels";
import { localizedLocation } from "@/i18n/locationLabels";
import { onAssistantDataChanged } from "@/lib/assistantEvents";
import {
  COMPLETION_LABELS,
  profileCompletion,
  type CompletionKey,
} from "@/lib/profileCompletion";
import {
  dateOf,
  isCompleted,
  jobTitleOf,
  splitSkills,
} from "@/lib/workerApplications";
import { ApiError } from "@/services/api";
import {
  getMyJobs,
  getWorkerProfile,
  updateWorkerProfile,
} from "@/services/workers";
import type { Application, ProfileVerificationSummary, Worker } from "@/types";

const SKILL_OPTIONS = [
  "Electrician",
  "Plumber",
  "Cook",
  "Driver",
  "Carpenter",
  "Painter",
  "Cleaner",
  "Security Guard",
  "Gardener",
  "Delivery Boy",
  "Mechanic",
  "Mason",
  "House Maid",
  "Waiter",
  "Helper",
  "Welder",
];

const DAYS: { key: string; en: string; hi: string; mr: string }[] = [
  { key: "mon", en: "Mon", hi: "सोम", mr: "सोम" },
  { key: "tue", en: "Tue", hi: "मंगल", mr: "मंगळ" },
  { key: "wed", en: "Wed", hi: "बुध", mr: "बुध" },
  { key: "thu", en: "Thu", hi: "गुरु", mr: "गुरु" },
  { key: "fri", en: "Fri", hi: "शुक्र", mr: "शुक्र" },
  { key: "sat", en: "Sat", hi: "शनि", mr: "शनि" },
  { key: "sun", en: "Sun", hi: "रवि", mr: "रवि" },
];

type SectionKey =
  | "personal"
  | "contact"
  | "identity"
  | "skills"
  | "experience"
  | "preferred"
  | "availability"
  | "about";

const COMPLETION_TO_SECTION: Record<CompletionKey, SectionKey> = {
  name: "personal",
  phone: "contact",
  skills: "skills",
  location: "contact",
  about: "about",
  experience: "experience",
  preferred: "preferred",
  availability: "availability",
};

interface Draft {
  name: string;
  gender: Gender | "";
  location: string;
  address: string;
  city: string;
  state: string;
  pincode: string;
  governmentIdType: string;
  governmentIdNumber: string;
  skills: string[];
  experienceYears: string;
  experienceDetails: string;
  preferred: string;
  isAvailable: boolean;
  days: string[];
  from: string;
  to: string;
  about: string;
}

const draftFrom = (w: Worker): Draft => ({
  name: w.name || "",
  gender: w.gender || "",
  location: w.location || "",
  address: w.address || "",
  city: w.city || "",
  state: w.state || "",
  pincode: w.pincode || "",
  governmentIdType: w.governmentIdType || "",
  governmentIdNumber: "",
  skills: splitSkills(w.skills),
  experienceYears: w.experienceYears != null ? String(w.experienceYears) : "",
  experienceDetails: w.experienceDetails || "",
  preferred: (w.serviceAreas || []).join(", "),
  isAvailable: w.availability?.isAvailable !== false,
  days: w.availability?.days || [],
  from: w.availability?.from || "",
  to: w.availability?.to || "",
  about: w.about || "",
});

const inputCls =
  "min-h-[44px] w-full rounded-xl border border-[var(--w-border-strong)] bg-[var(--w-surface-subtle)] px-3.5 py-2.5 text-[16px] leading-snug text-[var(--w-text)] transition-colors placeholder:text-[var(--w-text-dim)] focus:border-[var(--w-accent)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--w-accent)]";

const chipCls = (on: boolean) =>
  `inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-[13.5px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--w-accent)] ${
    on
      ? "border-[var(--w-accent)] bg-[var(--w-accent-soft)] text-[var(--w-accent-text)]"
      : "border-[var(--w-border)] bg-[var(--w-surface)] text-[var(--w-text-secondary)] hover:border-[var(--w-border-strong)] hover:bg-[var(--w-surface-subtle)]"
  }`;

function Field({
  label,
  hint,
  error,
  children,
}: {
  label: string;
  hint?: string;
  error?: string;
  children: (props: {
    id: string;
    describedBy?: string;
    invalid?: boolean;
  }) => ReactNode;
}) {
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  const errId = error ? `${id}-err` : undefined;
  const describedBy = [hintId, errId].filter(Boolean).join(" ") || undefined;

  return (
    <div className="flex flex-col gap-1.5">
      <label
        htmlFor={id}
        className="text-[13px] font-semibold text-[var(--w-text-secondary)]"
      >
        {label}
      </label>
      {hint && (
        <span id={hintId} className="text-[12px] text-[var(--w-text-muted)]">
          {hint}
        </span>
      )}
      {children({ id, describedBy, invalid: Boolean(error) || undefined })}
      {error && (
        <span
          id={errId}
          role="alert"
          className="text-[12.5px] font-medium text-[var(--w-danger-text)]"
        >
          {error}
        </span>
      )}
    </div>
  );
}

function InfoTile({
  label,
  icon,
  children,
  className = "",
}: {
  label: string;
  icon?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  const hasValue =
    children !== null && children !== undefined && children !== "";
  return (
    <div className={`hm-worker-glass-subtle rounded-xl px-4 py-3 ${className}`}>
      <dt className="flex items-center gap-1.5 text-[11.5px] font-semibold uppercase tracking-wider text-[var(--w-text-dim)]">
        {icon}
        <span>{label}</span>
      </dt>
      <dd
        className={`m-0 mt-1 text-[15px] font-medium ${hasValue ? "text-[var(--w-text)]" : "text-[var(--w-text-dim)]"}`}
      >
        {hasValue ? children : "—"}
      </dd>
    </div>
  );
}

function EmptyPrompt({
  text,
  actionLabel,
  onAction,
  disabled,
}: {
  text: string;
  actionLabel: string;
  onAction: () => void;
  disabled?: boolean;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-[var(--w-border-dashed)] bg-[var(--w-surface-subtle)] px-4 py-3.5">
      <p className="m-0 text-[13.5px] text-[var(--w-text-muted)]">{text}</p>
      <button
        type="button"
        onClick={onAction}
        disabled={disabled}
        className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--w-accent-soft-border)] bg-[var(--w-accent-soft)] px-3 py-1.5 text-[13px] font-semibold text-[var(--w-accent-text)] transition-colors hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--w-accent)] disabled:cursor-not-allowed disabled:opacity-40"
      >
        <FiPlus size={14} aria-hidden="true" />
        {actionLabel}
      </button>
    </div>
  );
}

export default function WorkerProfile() {
  const { L, language } = useL();
  const { worker: sessionWorker, setWorker: cacheWorker } = useAuth();
  const [worker, setWorker] = useState<Worker | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [editing, setEditing] = useState<SectionKey | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [errors, setErrors] = useState<Partial<Record<string, string>>>({});
  const [saving, setSaving] = useState(false);
  const [photo, setPhoto] = useState<string | null>(null);
  const [apps, setApps] = useState<Application[]>([]);
  const [preview, setPreview] = useState(false);
  const photoRef = useRef<HTMLInputElement>(null);
  const previewDialogRef = useRef<HTMLDialogElement>(null);

  const id = sessionWorker?._id ?? sessionWorker?.id;
  const photoKey = `workerPhoto_${sessionWorker?._id || sessionWorker?.phone}`;

  const load = () => {
    if (!sessionWorker || !id) return;
    setLoadError(false);
    getWorkerProfile(id)
      .then((d) => setWorker(d && d._id ? d : sessionWorker))
      .catch(() => {
        setWorker(sessionWorker);
        setLoadError(true);
      });
  };

  useEffect(() => {
    load();
    try {
      const saved = localStorage.getItem(photoKey);
      if (saved) setPhoto(saved);
    } catch {
      /* storage unavailable */
    }
    if (sessionWorker?.phone) {
      getMyJobs(sessionWorker.phone)
        .then((d) => setApps(Array.isArray(d) ? d : []))
        .catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  // The assistant saved a profile change (after the user confirmed it): show the fresh profile.
  useEffect(
    () =>
      onAssistantDataChanged("profile", ({ worker: fresh }) => {
        if (fresh?._id) setWorker(fresh);
      }),
    [],
  );

  // Keep native <dialog> top-layer modal synced with `preview` state.
  useEffect(() => {
    const dialog = previewDialogRef.current;
    if (!dialog) return;
    if (preview && !dialog.open) dialog.showModal();
    else if (!preview && dialog.open) dialog.close();
  }, [preview]);

  const completion = useMemo(() => profileCompletion(worker), [worker]);
  const reviews = useMemo(
    () =>
      apps
        .filter((a) => isCompleted(a) && (a.rating ?? 0) > 0)
        .sort(
          (a, b) =>
            new Date(b.updatedAt ?? 0).getTime() -
            new Date(a.updatedAt ?? 0).getTime(),
        ),
    [apps],
  );

  if (!worker) {
    return (
      <PageContainer>
        <PageHeader
          title={L("My Profile", "मेरी प्रोफ़ाइल", "माझी प्रोफाइल")}
          subtitle={L()
          // "Keep your details up to date to get better job matches.",
          // "बेहतर नौकरी के लिए अपनी जानकारी अपडेट रखें।",
          // "चांगल्या नोकऱ्यांसाठी माहिती अद्ययावत ठेवा.",
          }
        />
        <LoadingCards count={4} />
      </PageContainer>
    );
  }

  const rating = parseFloat(String(worker.rating ?? "")) || 0;
  const totalReviews = worker.totalReviews || 0;
  const skills = splitSkills(worker.skills);
  const areas = worker.serviceAreas || [];
  const av = worker.availability;
  const isAvailable = av?.isAvailable !== false;

  const startEdit = (key: SectionKey) => {
    setDraft(draftFrom(worker));
    setErrors({});
    setEditing(key);
  };

  const jumpToSection = (key: SectionKey) => {
    startEdit(key);
    requestAnimationFrame(() => {
      document
        .getElementById(`card-${key}`)
        ?.scrollIntoView({ behavior: "smooth", block: "center" });
    });
  };

  const cancelEdit = () => {
    setEditing(null);
    setDraft(null);
    setErrors({});
  };

  const patch = (p: Partial<Draft>) =>
    setDraft((d) => (d ? { ...d, ...p } : d));

  const validate = (key: SectionKey, d: Draft): Record<string, string> => {
    const e: Record<string, string> = {};
    if (key === "personal") {
      const n = d.name.trim();
      if (n.length < 2)
        e.name = L(
          "Enter your name (at least 2 characters).",
          "अपना नाम लिखें (कम से कम 2 अक्षर)।",
          "तुमचे नाव लिहा (किमान 2 अक्षरे).",
        );
      else if (n.length > 60)
        e.name = L(
          "Name can be at most 60 characters.",
          "नाम अधिकतम 60 अक्षर का हो सकता है।",
          "नाव जास्तीत जास्त 60 अक्षरांचे असू शकते.",
        );
    }
    if (key === "contact") {
      if (d.location.length > 100)
        e.location = L(
          "At most 100 characters.",
          "अधिकतम 100 अक्षर।",
          "जास्तीत जास्त 100 अक्षरे.",
        );
      if (d.address.trim() && d.address.trim().length < 5)
        e.address = L(
          "Enter full street/house address (min 5 chars).",
          "पूरा घर/सड़क पता लिखें (कम से कम 5 अक्षर)।",
          "संपूर्ण पत्ता लिहा (किमान 5 अक्षरे).",
        );
      if (d.pincode.trim() && !/^\d{6}$/.test(d.pincode.trim()))
        e.pincode = L(
          "PIN code must be 6 digits.",
          "पिन कोड 6 अंकों का होना चाहिए।",
          "पिन कोड 6 अंकी असावा.",
        );
    }
    if (key === "identity") {
      if (!d.governmentIdType)
        e.governmentIdType = L(
          "Select a government ID type.",
          "सरकारी पहचान पत्र चुनें।",
          "शासकीय ओळखपत्र प्रकार निवडा.",
        );
      if (!worker.governmentIdMasked && !d.governmentIdNumber.trim())
        e.governmentIdNumber = L(
          "Enter your government ID number.",
          "सरकारी पहचान पत्र नंबर लिखें।",
          "ओळखपत्र क्रमांक लिहा.",
        );
    }
    if (key === "skills") {
      if (d.skills.length === 0)
        e.skills = L(
          "Choose at least one skill.",
          "कम से कम एक कौशल चुनें।",
          "किमान एक कौशल्य निवडा.",
        );
      else if (d.skills.join(", ").length > 200)
        e.skills = L(
          "Too many skills selected.",
          "बहुत ज़्यादा कौशल चुने गए।",
          "खूप कौशल्ये निवडली.",
        );
    }
    if (key === "experience") {
      if (d.experienceYears.trim() !== "") {
        const n = Number(d.experienceYears);
        if (!Number.isInteger(n) || n < 0 || n > 60)
          e.experienceYears = L(
            "Enter whole years between 0 and 60.",
            "0 से 60 के बीच पूरे वर्ष लिखें।",
            "0 ते 60 दरम्यान पूर्ण वर्षे लिहा.",
          );
      }
      if (d.experienceDetails.length > 500)
        e.experienceDetails = L(
          "At most 500 characters.",
          "अधिकतम 500 अक्षर।",
          "जास्तीत जास्त 500 अक्षरे.",
        );
    }
    if (key === "preferred") {
      const list = d.preferred
        .split(",")
        .map((x) => x.trim())
        .filter(Boolean);
      if (list.length > 10)
        e.preferred = L(
          "Add at most 10 areas.",
          "अधिकतम 10 इलाके जोड़ें।",
          "जास्तीत जास्त 10 परिसर जोडा.",
        );
      else if (list.some((x) => x.length > 60))
        e.preferred = L(
          "Each area can be at most 60 characters.",
          "हर इलाका अधिकतम 60 अक्षर का हो।",
          "प्रत्येक परिसर जास्तीत जास्त 60 अक्षरांचा असावा.",
        );
    }
    if (key === "availability" && d.from && d.to && d.from >= d.to)
      e.to = L(
        "End time must be after start time.",
        "समाप्ति समय शुरू के बाद होना चाहिए।",
        "समाप्ती वेळ सुरुवातीनंतर असावी.",
      );
    if (key === "about" && d.about.length > 500)
      e.about = L(
        "At most 500 characters.",
        "अधिकतम 500 अक्षर।",
        "जास्तीत जास्त 500 अक्षरे.",
      );
    return e;
  };

  const payloadFor = (
    key: SectionKey,
    d: Draft,
  ): Parameters<typeof updateWorkerProfile>[1] => {
    switch (key) {
      case "personal":
        return { name: d.name.trim(), gender: d.gender };
      case "contact":
        return {
          location: d.location.trim(),
          address: d.address.trim(),
          city: d.city.trim(),
          state: d.state.trim(),
          pincode: d.pincode.trim(),
        };
      case "identity":
        return {
          governmentIdType: d.governmentIdType,
          ...(d.governmentIdNumber.trim()
            ? { governmentIdNumber: d.governmentIdNumber.trim() }
            : {}),
        };
      case "skills":
        return { skills: d.skills.join(", ") };
      case "experience":
        return {
          experienceYears:
            d.experienceYears.trim() === "" ? null : Number(d.experienceYears),
          experienceDetails: d.experienceDetails,
        };
      case "preferred":
        return {
          serviceAreas: d.preferred
            .split(",")
            .map((x) => x.trim())
            .filter(Boolean),
        };
      case "availability":
        return {
          availability: {
            isAvailable: d.isAvailable,
            days: d.days,
            from: d.from,
            to: d.to,
          },
        };
      case "about":
        return { about: d.about };
    }
  };

  const save = async () => {
    if (!editing || !draft || !id) return;
    const found = validate(editing, draft);
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    setSaving(true);
    try {
      const updated = await updateWorkerProfile(id, payloadFor(editing, draft));
      const merged: Worker = {
        ...worker,
        ...updated,
        rating: worker.rating,
        totalReviews: worker.totalReviews,
      };
      setWorker(merged);
      cacheWorker(merged);
      cancelEdit();
      toast(
        L("Profile saved.", "प्रोफ़ाइल सेव हो गई।", "प्रोफाइल सेव्ह झाली."),
        "success",
      );
    } catch (caught) {
      toast(
        caught instanceof ApiError && caught.message
          ? caught.message
          : L(
              "Could not save. Please try again.",
              "सेव नहीं हो सका। फिर कोशिश करें।",
              "सेव्ह करता आले नाही. पुन्हा प्रयत्न करा.",
            ),
        "error",
      );
    }
    setSaving(false);
  };

  const onPhoto = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/"))
      return void toast(
        L(
          "Please choose an image.",
          "कृपया एक फोटो चुनें।",
          "कृपया फोटो निवडा.",
        ),
        "error",
      );
    if (file.size > 2 * 1024 * 1024)
      return void toast(
        L(
          "Photo must be under 2 MB.",
          "फोटो 2 MB से छोटा होना चाहिए।",
          "फोटो 2 MB पेक्षा लहान असावा.",
        ),
        "error",
      );
    const reader = new FileReader();
    reader.onloadend = () => {
      const data = reader.result as string;
      try {
        localStorage.setItem(photoKey, data);
        setPhoto(data);
        toast(
          L(
            "Photo updated on this device.",
            "फोटो इस डिवाइस पर अपडेट हुआ।",
            "फोटो या डिव्हाइसवर अपडेट झाला.",
          ),
          "success",
        );
      } catch {
        toast(
          L(
            "Not enough storage on this device.",
            "इस डिवाइस पर जगह कम है।",
            "या डिव्हाइसवर जागा कमी आहे.",
          ),
          "error",
        );
      }
    };
    reader.readAsDataURL(file);
  };

  const removePhoto = () => {
    try {
      localStorage.removeItem(photoKey);
    } catch {
      /* ignore */
    }
    setPhoto(null);
  };

  const initial = (worker.name || "W").trim().charAt(0).toUpperCase();
  const dayLabel = (k: string) => {
    const item = DAYS.find((x) => x.key === k);
    return item
      ? language === "hi"
        ? item.hi
        : language === "mr"
          ? item.mr
          : item.en
      : k;
  };
  const availabilityText = av?.days?.length
    ? `${av.days.map(dayLabel).join(", ")}${av.from && av.to ? ` • ${av.from}–${av.to}` : ""}`
    : "";

  const isVerified =
    worker.verified === true || worker.verificationStatus === "approved";
  const missingItems = completion.items.filter((i) => !i.done);
  const doneCount = completion.items.length - missingItems.length;

  const section = (
    key: SectionKey,
    title: string,
    icon: ReactNode,
    view: ReactNode,
    form: ReactNode,
    subtitle?: string,
  ) => {
    const isEditing = editing === key && draft;
    return (
      <section
        id={`card-${key}`}
        className={`${CARD} p-5 transition-colors hover:border-[var(--w-border-strong)] sm:p-6`}
        aria-labelledby={`sec-${key}`}
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <span
              aria-hidden="true"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--w-accent-soft)] text-[var(--w-accent-text)]"
            >
              {icon}
            </span>
            <div className="min-w-0">
              <h2
                id={`sec-${key}`}
                className="m-0 text-[16.5px] font-bold text-[var(--w-text)]"
              >
                {title}
              </h2>
              {subtitle && (
                <p className="m-0 mt-0.5 text-[12.5px] text-[var(--w-text-muted)]">
                  {subtitle}
                </p>
              )}
            </div>
          </div>
          {!isEditing && (
            <button
              type="button"
              onClick={() => startEdit(key)}
              disabled={editing !== null}
              aria-label={`${L("Edit", "बदलें", "बदला")} ${title}`}
              className="inline-flex min-h-[36px] shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--w-border)] bg-[var(--w-surface-subtle)] px-3 py-1.5 text-[13px] font-semibold text-[var(--w-accent-text)] transition-colors hover:border-[var(--w-accent)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--w-accent)] disabled:cursor-not-allowed disabled:opacity-40"
            >
              <FiEdit2 size={13} aria-hidden="true" />
              <span>{L("Edit", "बदलें", "बदला")}</span>
            </button>
          )}
        </div>

        {isEditing ? (
          <form
            aria-labelledby={`sec-${key}`}
            onSubmit={(e) => {
              e.preventDefault();
              void save();
            }}
            className="space-y-4 border-t border-[var(--w-divider)] pt-4"
            noValidate
          >
            {form}
            <div className="flex flex-wrap justify-end gap-2.5 pt-1">
              <button
                type="button"
                onClick={cancelEdit}
                disabled={saving}
                className="min-h-[42px] cursor-pointer rounded-xl border border-[var(--w-border)] bg-[var(--w-surface-subtle)] px-4 py-2 text-[14px] font-medium text-[var(--w-text)] transition-colors hover:bg-[var(--w-surface-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--w-accent)] disabled:opacity-50"
              >
                {L("Cancel", "रद्द करें", "रद्द करा")}
              </button>
              <button
                type="submit"
                disabled={saving}
                className="hm-worker-btn-primary min-h-[42px] cursor-pointer rounded-xl px-5 py-2 text-[14px] font-semibold text-white transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--w-accent)] disabled:opacity-60"
              >
                {saving
                  ? "…"
                  : L("Save changes", "बदलाव सेव करें", "बदल सेव्ह करा")}
              </button>
            </div>
          </form>
        ) : (
          view
        )}
      </section>
    );
  };

  const d = draft;
  const err = (k: string) => errors[k];
  const genderLabel =
    worker.gender === "male"
      ? L("Male", "पुरुष", "पुरुष")
      : worker.gender === "female"
        ? L("Female", "महिला", "महिला")
        : "";
  const idTypeLabel = worker.governmentIdType
    ? worker.governmentIdType.replace(/_/g, " ").toUpperCase()
    : "";

  return (
    <PageContainer>
      <PageHeader
        title={L("My Profile", "मेरी प्रोफ़ाइल", "माझी प्रोफाइल")}
        subtitle={L()
        // "Keep your details up to date to get better job matches.",
        // "बेहतर नौकरी के लिए अपनी जानकारी अपडेट रखें।",
        // "चांगल्या नोकऱ्यांसाठी माहिती अद्ययावत ठेवा.",
        }
        action={
          <button
            type="button"
            onClick={() => setPreview(true)}
            className="hm-worker-glass-subtle inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl px-4 py-2.5 text-[14px] font-semibold text-[var(--w-text)] transition-colors hover:border-[var(--w-accent)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--w-accent)]"
          >
            <FiEye
              size={16}
              className="text-[var(--w-accent-text)]"
              aria-hidden="true"
            />
            {L(
              "Preview as employer",
              "नियोक्ता के रूप में देखें",
              "मालकाच्या दृष्टीने पहा",
            )}
          </button>
        }
      />

      {loadError && (
        <ErrorPanel
          message={L(
            "Could not refresh your profile from the server.",
            "सर्वर से प्रोफ़ाइल रिफ्रेश नहीं हो सकी।",
            "सर्व्हरवरून प्रोफाइल रिफ्रेश करता आली नाही.",
          )}
          onRetry={load}
        />
      )}

      {/* Hero Identity & Photo Card */}
      <section
        aria-labelledby="profile-hero-name"
        className="hm-worker-glass-hero relative overflow-hidden rounded-2xl p-5 sm:p-6"
      >
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 flex-col gap-4 sm:flex-row sm:items-center sm:gap-5">
            {/* Avatar + quick photo picker */}
            <div className="relative self-start sm:self-auto">
              <div className="h-24 w-24 overflow-hidden rounded-full border-4 border-[var(--w-accent-soft-border)] bg-[var(--w-accent-soft)] shadow-sm">
                {photo ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    loading="lazy"
                    decoding="async"
                    src={photo}
                    alt={L(
                      "Your profile photo",
                      "आपकी प्रोफ़ाइल फोटो",
                      "तुमचा प्रोफाइल फोटो",
                    )}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <span className="flex h-full w-full items-center justify-center text-[32px] font-bold text-[var(--w-accent-text)]">
                    {initial}
                  </span>
                )}
              </div>
              <input
                ref={photoRef}
                type="file"
                accept="image/*"
                className="sr-only"
                onChange={onPhoto}
                aria-label={L(
                  "Upload profile photo",
                  "प्रोफ़ाइल फोटो अपलोड करें",
                  "प्रोफाइल फोटो अपलोड करा",
                )}
              />
              <button
                type="button"
                onClick={() => photoRef.current?.click()}
                aria-label={
                  photo
                    ? L("Change photo", "फोटो बदलें", "फोटो बदला")
                    : L("Add photo", "फोटो जोड़ें", "फोटो जोडा")
                }
                className="hm-worker-btn-primary absolute -bottom-1 -right-1 flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border-2 border-[var(--w-surface)] text-white transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--w-accent)]"
              >
                <FiCamera size={15} aria-hidden="true" />
              </button>
            </div>

            {/* Identity & badges */}
            <div className="min-w-0 space-y-2">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2
                  id="profile-hero-name"
                  className="m-0 truncate text-[22px] font-bold tracking-tight text-[var(--w-text)] sm:text-[24px]"
                >
                  {worker.name}
                </h2>
                {isVerified ? (
                  <span className="inline-flex items-center gap-1 rounded-full border border-[var(--w-success-border)] bg-[var(--w-success-bg)] px-2.5 py-0.5 text-[12px] font-semibold text-[var(--w-success-text)]">
                    <FiCheckCircle size={12} aria-hidden="true" />
                    {L("Verified Active", "सत्यापित सक्रिय", "सत्यापित सक्रिय")}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full border border-[var(--w-warn-border)] bg-[var(--w-warn-bg)] px-2.5 py-0.5 text-[12px] font-semibold text-[var(--w-warn-text)]">
                    <FiClock size={12} aria-hidden="true" />
                    {L(
                      "Verification Pending",
                      "सत्यापन लंबित",
                      "पडताळणी प्रलंबित",
                    )}
                  </span>
                )}
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[12px] font-semibold ${
                    isAvailable
                      ? "border-[var(--w-success-border)] bg-[var(--w-success-bg)] text-[var(--w-success-text)]"
                      : "border-[var(--w-border)] bg-[var(--w-surface-subtle)] text-[var(--w-text-muted)]"
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`h-1.5 w-1.5 rounded-full ${
                      isAvailable ? "bg-[#10b981]" : "bg-[var(--w-text-dim)]"
                    }`}
                  />
                  {isAvailable
                    ? L(
                        "Available for work",
                        "काम के लिए उपलब्ध",
                        "कामासाठी उपलब्ध",
                      )
                    : L("Not available", "उपलब्ध नहीं", "उपलब्ध नाही")}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[13.5px] text-[var(--w-text-muted)]">
                {skills.length > 0 && (
                  <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--w-accent-text)]">
                    <FiTool size={13} aria-hidden="true" />
                    {skills
                      .slice(0, 3)
                      .map((s) => localizedTradeLabel(s, language))
                      .join(" · ")}
                    {skills.length > 3 ? ` +${skills.length - 3}` : ""}
                  </span>
                )}
                {worker.location && (
                  <span className="inline-flex items-center gap-1">
                    <FiMapPin
                      size={13}
                      className="text-[var(--w-text-dim)]"
                      aria-hidden="true"
                    />
                    {localizedLocation(worker.location, language)}
                  </span>
                )}
                {worker.experienceYears != null && (
                  <span className="inline-flex items-center gap-1">
                    <FiBriefcase
                      size={13}
                      className="text-[var(--w-text-dim)]"
                      aria-hidden="true"
                    />
                    {worker.experienceYears}{" "}
                    {L("yrs exp", "वर्ष अनुभव", "वर्षे अनुभव")}
                  </span>
                )}
                {totalReviews > 0 && (
                  <span className="inline-flex items-center gap-1 font-semibold text-[var(--w-text)]">
                    <FiStar
                      size={13}
                      className="fill-[#f5b301] text-[#f5b301]"
                      aria-hidden="true"
                    />
                    {rating.toFixed(1)}
                    <span className="font-normal text-[var(--w-text-muted)]">
                      ({totalReviews})
                    </span>
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                <button
                  type="button"
                  onClick={() => photoRef.current?.click()}
                  className="inline-flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--w-border)] bg-[var(--w-surface)] px-3 py-1 text-[12.5px] font-semibold text-[var(--w-text)] transition-colors hover:bg-[var(--w-surface-subtle)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--w-accent)]"
                >
                  <FiCamera size={13} aria-hidden="true" />
                  {photo
                    ? L("Change photo", "फोटो बदलें", "फोटो बदला")
                    : L("Add photo", "फोटो जोड़ें", "फोटो जोडा")}
                </button>
                {photo && (
                  <button
                    type="button"
                    onClick={removePhoto}
                    className="inline-flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--w-danger-border)] bg-[var(--w-danger-bg)] px-3 py-1 text-[12.5px] font-semibold text-[var(--w-danger-text)] transition-colors hover:brightness-105 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d6203a]"
                  >
                    <FiTrash2 size={13} aria-hidden="true" />
                    {L("Remove", "हटाएँ", "काढा")}
                  </button>
                )}
                <span className="text-[12px] text-[var(--w-text-dim)]">
                  {L(
                    "Photo saved on this device only • Under 2 MB",
                    "फ़ोटो केवल इस डिवाइस पर सेव • 2 MB से कम",
                    "फोटो फक्त या डिव्हाइसवर सेव्ह • 2 MB पेक्षा लहान",
                  )}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Integrated Profile Strength Bar */}
        <div className="mt-5 border-t border-[var(--w-divider)] pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="text-[13px] font-semibold text-[var(--w-text)]">
                {L(
                  "Profile completeness",
                  "प्रोफ़ाइल पूर्णता",
                  "प्रोफाइल पूर्णता",
                )}
              </span>
              <span className="rounded-full bg-[var(--w-accent-soft)] px-2 py-0.5 text-[12px] font-bold text-[var(--w-accent-text)]">
                {doneCount}/{completion.items.length}
              </span>
            </div>
            <span className="text-[15px] font-bold text-[var(--w-text)]">
              {completion.percent}%
            </span>
          </div>

          <div
            className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-[var(--w-track)]"
            role="progressbar"
            aria-valuenow={completion.percent}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label={L(
              "Profile completion",
              "प्रोफ़ाइल पूर्णता",
              "प्रोफाइल पूर्णता",
            )}
          >
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                completion.percent === 100
                  ? "bg-[#10b981]"
                  : "bg-[var(--w-accent)]"
              }`}
              style={{ width: `${completion.percent}%` }}
            />
          </div>

          {completion.percent === 100 ? (
            <p className="mb-0 mt-2.5 inline-flex items-center gap-2 text-[13px] font-medium text-[var(--w-success-text)]">
              <FiCheckCircle size={15} aria-hidden="true" />
              {L(
                "Your profile is 100% complete — employers can discover you easily.",
                "आपकी प्रोफ़ाइल 100% पूरी है — नियोक्ता आपको आसानी से खोज सकते हैं।",
                "तुमची प्रोफाइल 100% पूर्ण आहे — मालक तुम्हाला सहज शोधू शकतात.",
              )}
            </p>
          ) : (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <span className="text-[12.5px] font-medium text-[var(--w-text-muted)]">
                {L("Complete next:", "आगे जोड़ें:", "पुढे पूर्ण करा:")}
              </span>
              {missingItems.map((item) => {
                const labelTuple = COMPLETION_LABELS[item.key];
                const label = L(labelTuple[0], labelTuple[1], labelTuple[2]);
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() =>
                      jumpToSection(COMPLETION_TO_SECTION[item.key])
                    }
                    className="inline-flex min-h-[30px] cursor-pointer items-center gap-1 rounded-full border border-[var(--w-border)] bg-[var(--w-surface-subtle)] px-2.5 py-1 text-[12px] font-semibold text-[var(--w-accent-text)] transition-colors hover:border-[var(--w-accent)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--w-accent)]"
                  >
                    <FiPlus size={12} aria-hidden="true" />
                    {label}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Main Responsive 2-Column Layout */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_350px]">
        {/* Primary Column */}
        <div className="min-w-0 space-y-5">
          {section(
            "personal",
            L("Personal Information", "व्यक्तिगत जानकारी", "वैयक्तिक माहिती"),
            <FiUser size={17} />,
            <dl className="m-0 grid gap-3 sm:grid-cols-2">
              <InfoTile label={L("Full Name", "पूरा नाम", "पूर्ण नाव")}>
                {worker.name}
              </InfoTile>
              <InfoTile label={L("Gender", "लिंग", "लिंग")}>
                {genderLabel}
              </InfoTile>
            </dl>,
            d && (
              <div className="space-y-4">
                <Field
                  label={L("Full Name *", "पूरा नाम *", "पूर्ण नाव *")}
                  error={err("name")}
                >
                  {({ id: fieldId, describedBy, invalid }) => (
                    <input
                      id={fieldId}
                      name="name"
                      autoComplete="name"
                      required
                      value={d.name}
                      onChange={(e) => patch({ name: e.target.value })}
                      maxLength={60}
                      aria-invalid={invalid}
                      aria-describedby={describedBy}
                      className={inputCls}
                    />
                  )}
                </Field>
                <div>
                  <span className="mb-1.5 block text-[13px] font-semibold text-[#3b3e66]">
                    {L("Gender", "लिंग", "लिंग")}
                  </span>
                  <GenderPicker
                    value={d.gender}
                    onChange={(g) => patch({ gender: g })}
                    maleLabel={L("Male", "पुरुष", "पुरुष")}
                    femaleLabel={L("Female", "महिला", "महिला")}
                  />
                </div>
              </div>
            ),
          )}

          {section(
            "skills",
            L("Skills & Trade", "कौशल और काम", "कौशल्ये आणि काम"),
            <FiTool size={17} />,
            skills.length ? (
              <div className="flex flex-wrap gap-2">
                {skills.map((s) => (
                  <span
                    key={s}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[#d6e4ff] bg-[#f0f1ff] px-3.5 py-1.5 text-[13.5px] font-semibold text-[#4338ca]"
                  >
                    {localizedTradeLabel(s, language)}
                  </span>
                ))}
              </div>
            ) : (
              <EmptyPrompt
                text={L(
                  "Add your trades so matching employers can find you.",
                  "अपना काम चुनें ताकि नियोक्ता आपको खोज सकें।",
                  "तुमची कौशल्ये जोडा जेणेकरून मालक तुम्हाला शोधू शकतील.",
                )}
                actionLabel={L("Add skills", "कौशल जोड़ें", "कौशल्ये जोडा")}
                onAction={() => startEdit("skills")}
                disabled={editing !== null}
              />
            ),
            d && (
              <div>
                <div
                  className="flex flex-wrap gap-2"
                  role="group"
                  aria-label={L("Skills", "कौशल", "कौशल्ये")}
                >
                  {[
                    ...SKILL_OPTIONS,
                    ...d.skills.filter(
                      (s) =>
                        !SKILL_OPTIONS.some(
                          (o) => o.toLowerCase() === s.toLowerCase(),
                        ),
                    ),
                  ].map((s) => {
                    const on = d.skills.some(
                      (x) => x.toLowerCase() === s.toLowerCase(),
                    );
                    return (
                      <button
                        key={s}
                        type="button"
                        aria-pressed={on}
                        onClick={() =>
                          patch({
                            skills: on
                              ? d.skills.filter(
                                  (x) => x.toLowerCase() !== s.toLowerCase(),
                                )
                              : [...d.skills, s],
                          })
                        }
                        className={chipCls(on)}
                      >
                        {on && <FiCheck size={13} aria-hidden="true" />}
                        {localizedTradeLabel(s, language)}
                      </button>
                    );
                  })}
                </div>
                {err("skills") && (
                  <span
                    role="alert"
                    className="mt-2 block text-[12.5px] font-medium text-[#d6203a]"
                  >
                    {err("skills")}
                  </span>
                )}
              </div>
            ),
            skills.length
              ? `${skills.length} ${L("selected", "चयनित", "निवडलेले")}`
              : undefined,
          )}

          {section(
            "about",
            L("About Me", "मेरे बारे में", "माझ्याबद्दल"),
            <FiUser size={17} />,
            worker.about ? (
              <p className="m-0 rounded-xl border border-[#eeeffa] bg-[#f9f9ff] px-4 py-3.5 whitespace-pre-line text-[14.5px] leading-relaxed text-[#2a2c52]">
                {worker.about}
              </p>
            ) : (
              <EmptyPrompt
                text={L(
                  "Tell employers about your work ethic, tools, or specialties.",
                  "नियोक्ताओं को अपने काम के अनुभव और खासियत के बारे में बताएं।",
                  "मालकांना तुमच्या कामाचा अनुभव आणि खासियतीबद्दल थोडे सांगा.",
                )}
                actionLabel={L("Write intro", "परिचय लिखें", "परिचय लिहा")}
                onAction={() => startEdit("about")}
                disabled={editing !== null}
              />
            ),
            d && (
              <Field
                label={L(
                  "A short introduction (optional)",
                  "संक्षिप्त परिचय (वैकल्पिक)",
                  "थोडक्यात परिचय (पर्यायी)",
                )}
                hint={`${d.about.length}/500`}
                error={err("about")}
              >
                {({ id: fieldId, describedBy, invalid }) => (
                  <textarea
                    id={fieldId}
                    name="about"
                    rows={4}
                    maxLength={500}
                    value={d.about}
                    onChange={(e) => patch({ about: e.target.value })}
                    aria-invalid={invalid}
                    aria-describedby={describedBy}
                    className={`${inputCls} resize-y`}
                  />
                )}
              </Field>
            ),
          )}

          {section(
            "experience",
            L("Work Experience", "कार्य अनुभव", "कामाचा अनुभव"),
            <FiBriefcase size={17} />,
            worker.experienceYears != null || worker.experienceDetails ? (
              <dl className="m-0 grid gap-3 sm:grid-cols-[180px_minmax(0,1fr)]">
                <InfoTile label={L("Years", "अनुभव", "वर्षे")}>
                  {worker.experienceYears != null
                    ? `${worker.experienceYears} ${L("years", "वर्ष", "वर्षे")}`
                    : ""}
                </InfoTile>
                <InfoTile label={L("Previous work", "पिछला काम", "मागील काम")}>
                  <span className="whitespace-pre-line font-normal text-[#2a2c52]">
                    {worker.experienceDetails}
                  </span>
                </InfoTile>
              </dl>
            ) : (
              <EmptyPrompt
                text={L(
                  "Share how many years you have worked and past roles.",
                  "बताएं कि आपको कितने वर्षों का अनुभव है।",
                  "तुमचा कामाचा अनुभव आणि मागील कामे जोडा.",
                )}
                actionLabel={L("Add experience", "अनुभव जोड़ें", "अनुभव जोडा")}
                onAction={() => startEdit("experience")}
                disabled={editing !== null}
              />
            ),
            d && (
              <div className="space-y-4">
                <Field
                  label={L(
                    "Years of experience",
                    "अनुभव के वर्ष",
                    "अनुभवाची वर्षे",
                  )}
                  error={err("experienceYears")}
                >
                  {({ id: fieldId, describedBy, invalid }) => (
                    <input
                      id={fieldId}
                      name="experienceYears"
                      type="number"
                      inputMode="numeric"
                      min={0}
                      max={60}
                      value={d.experienceYears}
                      onChange={(e) =>
                        patch({ experienceYears: e.target.value })
                      }
                      aria-invalid={invalid}
                      aria-describedby={describedBy}
                      className={inputCls}
                    />
                  )}
                </Field>
                <Field
                  label={L(
                    "Previous work (optional)",
                    "पिछला काम (वैकल्पिक)",
                    "मागील काम (पर्यायी)",
                  )}
                  hint={`${d.experienceDetails.length}/500`}
                  error={err("experienceDetails")}
                >
                  {({ id: fieldId, describedBy, invalid }) => (
                    <textarea
                      id={fieldId}
                      name="experienceDetails"
                      rows={4}
                      maxLength={500}
                      value={d.experienceDetails}
                      onChange={(e) =>
                        patch({ experienceDetails: e.target.value })
                      }
                      aria-invalid={invalid}
                      aria-describedby={describedBy}
                      className={`${inputCls} resize-y`}
                    />
                  )}
                </Field>
              </div>
            ),
          )}

          {section(
            "contact",
            L(
              "Contact & Residential Address",
              "संपर्क और आवासीय पता",
              "संपर्क आणि निवासी पत्ता",
            ),
            <FiHome size={17} />,
            <dl className="m-0 grid gap-3 sm:grid-cols-2">
              <InfoTile
                label={L("Phone", "फ़ोन", "फोन")}
                icon={<FiPhone size={12} aria-hidden="true" />}
              >
                {worker.phone || worker.contact}
              </InfoTile>
              <InfoTile
                label={L("Home area", "घर का इलाका", "घराचा परिसर")}
                icon={<FiMapPin size={12} aria-hidden="true" />}
              >
                {localizedLocation(worker.location, language)}
              </InfoTile>
              <InfoTile
                label={L("Residential address", "पूरा पता", "संपूर्ण पत्ता")}
                className="sm:col-span-2"
              >
                {worker.address}
              </InfoTile>
              <InfoTile
                label={L(
                  "City / State / PIN",
                  "शहर / राज्य / पिन",
                  "शहर / राज्य / पिन",
                )}
                className="sm:col-span-2"
              >
                {[worker.city, worker.state, worker.pincode]
                  .filter(Boolean)
                  .join(", ")}
              </InfoTile>
            </dl>,
            d && (
              <div className="space-y-4">
                <Field
                  label={L(
                    "Phone (used to sign in, cannot be changed)",
                    "फ़ोन (साइन इन के लिए, बदला नहीं जा सकता)",
                    "फोन (साइन इनसाठी, बदलता येत नाही)",
                  )}
                >
                  {({ id: fieldId }) => (
                    <input
                      id={fieldId}
                      name="phone"
                      type="tel"
                      autoComplete="tel"
                      value={worker.phone || worker.contact || ""}
                      readOnly
                      disabled
                      className={`${inputCls} cursor-not-allowed bg-[#f2f2fb] text-[#666b8f]`}
                    />
                  )}
                </Field>
                <Field
                  label={L("Home area", "घर का इलाका", "घराचा परिसर")}
                  error={err("location")}
                >
                  {({ id: fieldId, describedBy, invalid }) => (
                    <input
                      id={fieldId}
                      name="location"
                      value={d.location}
                      onChange={(e) => patch({ location: e.target.value })}
                      maxLength={100}
                      aria-invalid={invalid}
                      aria-describedby={describedBy}
                      className={inputCls}
                    />
                  )}
                </Field>
                <Field
                  label={L(
                    "Complete residential address *",
                    "पूरा आवासीय पता *",
                    "संपूर्ण निवासी पत्ता *",
                  )}
                  hint={L(
                    "House/flat no., street, landmark",
                    "मकान नंबर, गली, लैंडमार्क",
                    "घर क्र., रस्ता, खूण",
                  )}
                  error={err("address")}
                >
                  {({ id: fieldId, describedBy, invalid }) => (
                    <input
                      id={fieldId}
                      name="address"
                      autoComplete="street-address"
                      value={d.address}
                      onChange={(e) => patch({ address: e.target.value })}
                      maxLength={200}
                      aria-invalid={invalid}
                      aria-describedby={describedBy}
                      className={inputCls}
                    />
                  )}
                </Field>
                <div className="grid gap-4 sm:grid-cols-3">
                  <Field label={L("City *", "शहर *", "शहर *")}>
                    {({ id: fieldId }) => (
                      <input
                        id={fieldId}
                        name="city"
                        autoComplete="address-level2"
                        value={d.city}
                        onChange={(e) => patch({ city: e.target.value })}
                        maxLength={80}
                        className={inputCls}
                      />
                    )}
                  </Field>
                  <Field label={L("State *", "राज्य *", "राज्य *")}>
                    {({ id: fieldId }) => (
                      <input
                        id={fieldId}
                        name="state"
                        autoComplete="address-level1"
                        value={d.state}
                        onChange={(e) => patch({ state: e.target.value })}
                        maxLength={80}
                        className={inputCls}
                      />
                    )}
                  </Field>
                  <Field
                    label={L("PIN Code *", "पिन कोड *", "पिन कोड *")}
                    error={err("pincode")}
                  >
                    {({ id: fieldId, describedBy, invalid }) => (
                      <input
                        id={fieldId}
                        name="pincode"
                        type="text"
                        inputMode="numeric"
                        autoComplete="postal-code"
                        value={d.pincode}
                        onChange={(e) =>
                          patch({
                            pincode: e.target.value
                              .replace(/\D/g, "")
                              .slice(0, 6),
                          })
                        }
                        maxLength={6}
                        aria-invalid={invalid}
                        aria-describedby={describedBy}
                        className={inputCls}
                      />
                    )}
                  </Field>
                </div>
              </div>
            ),
          )}

          {section(
            "preferred",
            L(
              "Preferred Work Location",
              "पसंदीदा काम का स्थान",
              "पसंतीचे कामाचे ठिकाण",
            ),
            <FiMapPin size={17} />,
            areas.length ? (
              <div className="flex flex-wrap gap-2">
                {areas.map((a) => (
                  <span
                    key={a}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[#ffd8de] bg-[#fff3f5] px-3.5 py-1.5 text-[13.5px] font-medium text-[#b4233a]"
                  >
                    <FiMapPin size={13} aria-hidden="true" />
                    {a}
                  </span>
                ))}
              </div>
            ) : (
              <EmptyPrompt
                text={L(
                  "Add neighbourhoods or areas where you prefer to work.",
                  "वे इलाके जोड़ें जहाँ आप काम करना पसंद करते हैं।",
                  "तुम्हाला काम करायला आवडणारे परिसर जोडा.",
                )}
                actionLabel={L("Add areas", "इलाके जोड़ें", "परिसर जोडा")}
                onAction={() => startEdit("preferred")}
                disabled={editing !== null}
              />
            ),
            d && (
              <Field
                label={L(
                  "Areas, separated by commas (up to 10)",
                  "इलाके, कॉमा से अलग करें (अधिकतम 10)",
                  "परिसर, स्वल्पविरामाने वेगळे करा (कमाल 10)",
                )}
                hint={L(
                  "e.g. Dharampeth, Sitabuldi",
                  "जैसे धरमपेठ, सीताबर्डी",
                  "उदा. धरमपेठ, सीताबर्डी",
                )}
                error={err("preferred")}
              >
                {({ id: fieldId, describedBy, invalid }) => (
                  <input
                    id={fieldId}
                    name="preferredAreas"
                    value={d.preferred}
                    onChange={(e) => patch({ preferred: e.target.value })}
                    aria-invalid={invalid}
                    aria-describedby={describedBy}
                    className={inputCls}
                  />
                )}
              </Field>
            ),
          )}

          {section(
            "identity",
            L(
              "Government ID Proof",
              "सरकारी पहचान पत्र",
              "शासकीय ओळखपत्र पुरावा",
            ),
            <FiShield size={17} />,
            <dl className="m-0 grid gap-3 sm:grid-cols-2">
              <InfoTile label={L("ID Type", "पहचान प्रकार", "ओळखपत्र प्रकार")}>
                {idTypeLabel}
              </InfoTile>
              <InfoTile
                label={L("ID Number (Masked)", "पहचान नंबर", "ओळखपत्र क्रमांक")}
              >
                {worker.governmentIdMasked || ""}
              </InfoTile>
            </dl>,
            d && (
              <div className="grid gap-4 sm:grid-cols-2">
                <Field
                  label={L(
                    "Government ID Type *",
                    "सरकारी पहचान प्रकार *",
                    "शासकीय ओळखपत्र प्रकार *",
                  )}
                  error={err("governmentIdType")}
                >
                  {({ id: fieldId, describedBy, invalid }) => (
                    <select
                      id={fieldId}
                      name="governmentIdType"
                      value={d.governmentIdType}
                      onChange={(e) =>
                        patch({ governmentIdType: e.target.value })
                      }
                      aria-invalid={invalid}
                      aria-describedby={describedBy}
                      className={inputCls}
                    >
                      <option value="">
                        {L("Select ID type", "चुनें", "निवडा")}
                      </option>
                      <option value="aadhaar">Aadhaar Card</option>
                      <option value="pan">PAN Card</option>
                      <option value="driving_license">Driving License</option>
                      <option value="voter_id">Voter ID</option>
                      <option value="passport">Passport</option>
                    </select>
                  )}
                </Field>
                <Field
                  label={L("ID Number *", "पहचान नंबर *", "ओळखपत्र क्रमांक *")}
                  hint={
                    worker.governmentIdMasked
                      ? `${worker.governmentIdMasked} (${L("re-enter to change", "बदलने के लिए फिर लिखें", "बदलण्यासाठी पुन्हा लिहा")})`
                      : L(
                          "Enter Aadhaar / PAN / DL number",
                          "नंबर दर्ज करें",
                          "क्रमांक लिहा",
                        )
                  }
                  error={err("governmentIdNumber")}
                >
                  {({ id: fieldId, describedBy, invalid }) => (
                    <input
                      id={fieldId}
                      name="governmentIdNumber"
                      autoCorrect="off"
                      autoCapitalize="none"
                      spellCheck={false}
                      value={d.governmentIdNumber}
                      onChange={(e) =>
                        patch({ governmentIdNumber: e.target.value })
                      }
                      maxLength={30}
                      aria-invalid={invalid}
                      aria-describedby={describedBy}
                      className={inputCls}
                    />
                  )}
                </Field>
              </div>
            ),
            L(
              "Kept private & masked for account verification",
              "सत्यापन के लिए सुरक्षित और मास्क किया हुआ",
              "पडताळणीसाठी सुरक्षित आणि मास्क केलेले",
            ),
          )}

          <ProfileVerificationSection
            role="worker"
            refreshTrigger={`${worker.name}|${worker.skills}|${worker.location}|${worker.address ?? ""}|${worker.city ?? ""}|${worker.state ?? ""}|${worker.pincode ?? ""}|${worker.governmentIdType ?? ""}|${worker.governmentIdMasked ?? ""}|${worker.about}|${worker.gender ?? ""}|${worker.experienceYears ?? ""}|${worker.experienceDetails ?? ""}`}
            onStatusChanged={(s: ProfileVerificationSummary) => {
              setWorker((prev) =>
                prev
                  ? {
                      ...prev,
                      verified: s.verified,
                      verificationStatus: s.status,
                      rejectionReason: s.rejectionReason,
                      verificationNotes: s.notes,
                      verificationMissingFields: s.missingFields,
                    }
                  : prev,
              );
              if (
                sessionWorker &&
                (sessionWorker.verified !== s.verified ||
                  sessionWorker.verificationStatus !== s.status)
              ) {
                cacheWorker({
                  ...sessionWorker,
                  verified: s.verified,
                  verificationStatus: s.status,
                  rejectionReason: s.rejectionReason,
                  verificationNotes: s.notes,
                  verificationMissingFields: s.missingFields,
                });
              }
            }}
          />
        </div>

        {/* Sticky Sidebar Column */}
        <aside className="min-w-0 space-y-5 lg:sticky lg:top-24 lg:self-start">
          {section(
            "availability",
            L("Work Availability", "काम की उपलब्धता", "कामाची उपलब्धता"),
            <FiClock size={17} />,
            <div className="space-y-4">
              <div
                className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-[13.5px] font-semibold ${
                  isAvailable
                    ? "border-[var(--w-success-border)] bg-[var(--w-success-bg)] text-[var(--w-success-text)]"
                    : "border-[var(--w-border)] bg-[var(--w-surface-subtle)] text-[var(--w-text-muted)]"
                }`}
              >
                <span className="inline-flex items-center gap-2">
                  <span
                    aria-hidden="true"
                    className={`h-2 w-2 rounded-full ${
                      isAvailable ? "bg-[#10b981]" : "bg-[var(--w-text-dim)]"
                    }`}
                  />
                  {isAvailable
                    ? L(
                        "Available for work",
                        "काम के लिए उपलब्ध",
                        "कामासाठी उपलब्ध",
                      )
                    : L(
                        "Not available for work",
                        "काम के लिए उपलब्ध नहीं",
                        "कामासाठी उपलब्ध नाही",
                      )}
                </span>
              </div>

              <div>
                <div className="mb-2 text-[11.5px] font-semibold uppercase tracking-wider text-[var(--w-text-dim)]">
                  {L("Working days", "काम के दिन", "कामाचे दिवस")}
                </div>
                <div className="grid grid-cols-7 gap-1.5">
                  {DAYS.map((day) => {
                    const active = (av?.days ?? []).includes(day.key);
                    return (
                      <span
                        key={day.key}
                        className={`flex h-9 items-center justify-center rounded-lg border text-[11.5px] font-semibold ${
                          active
                            ? "border-[var(--w-accent)] bg-[var(--w-accent-soft)] text-[var(--w-accent-text)]"
                            : "border-[var(--w-border)] bg-[var(--w-surface-subtle)] text-[var(--w-text-dim)]"
                        }`}
                      >
                        {dayLabel(day.key)}
                      </span>
                    );
                  })}
                </div>
              </div>

              <InfoTile
                label={L("Working hours", "काम का समय", "कामाची वेळ")}
                icon={<FiClock size={12} aria-hidden="true" />}
              >
                {av?.from && av?.to
                  ? `${av.from} – ${av.to}`
                  : L("Not set", "सेट नहीं", "सेट नाही")}
              </InfoTile>
            </div>,
            d && (
              <div className="space-y-4">
                <label className="flex min-h-[44px] cursor-pointer items-center gap-3 rounded-xl border border-[var(--w-border)] bg-[var(--w-surface-subtle)] px-3.5 py-2.5 text-[14.5px] font-semibold text-[var(--w-text)]">
                  <input
                    type="checkbox"
                    checked={d.isAvailable}
                    onChange={(e) => patch({ isAvailable: e.target.checked })}
                    className="h-4 w-4 accent-[#9d7147]"
                  />
                  {L(
                    "I am available for work",
                    "मैं काम के लिए उपलब्ध हूँ",
                    "मी कामासाठी उपलब्ध आहे",
                  )}
                </label>

                <div>
                  <span className="mb-1.5 block text-[13px] font-semibold text-[var(--w-text-secondary)]">
                    {L("Working days", "काम के दिन", "कामाचे दिवस")}
                  </span>
                  <div className="flex flex-wrap gap-2" role="group">
                    {DAYS.map((day) => {
                      const on = d.days.includes(day.key);
                      return (
                        <button
                          key={day.key}
                          type="button"
                          aria-pressed={on}
                          onClick={() =>
                            patch({
                              days: on
                                ? d.days.filter((x) => x !== day.key)
                                : [...d.days, day.key],
                            })
                          }
                          className={chipCls(on)}
                        >
                          {dayLabel(day.key)}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label={L("From", "से", "पासून")}>
                    {({ id: fieldId }) => (
                      <input
                        id={fieldId}
                        name="availableFrom"
                        type="time"
                        value={d.from}
                        onChange={(e) => patch({ from: e.target.value })}
                        className={inputCls}
                      />
                    )}
                  </Field>
                  <Field label={L("To", "तक", "पर्यंत")} error={err("to")}>
                    {({ id: fieldId, describedBy, invalid }) => (
                      <input
                        id={fieldId}
                        name="availableTo"
                        type="time"
                        value={d.to}
                        onChange={(e) => patch({ to: e.target.value })}
                        aria-invalid={invalid}
                        aria-describedby={describedBy}
                        className={inputCls}
                      />
                    )}
                  </Field>
                </div>
              </div>
            ),
          )}

          {/* Profile Checklist Card */}
          <section
            className={`${CARD} p-5 shadow-[0_1px_2px_rgba(27,26,63,0.03)] sm:p-6`}
            aria-labelledby="sec-checklist"
          >
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2
                id="sec-checklist"
                className="m-0 text-[16px] font-bold text-[#1b1a3f]"
              >
                {L(
                  "Profile Checklist",
                  "प्रोफ़ाइल चेकलिस्ट",
                  "प्रोफाइल तपासणी यादी",
                )}
              </h2>
              <span className="text-[12.5px] font-bold text-[var(--w-accent-text)]">
                {completion.percent}%
              </span>
            </div>
            <ul className="m-0 list-none space-y-2 p-0">
              {completion.items.map((item) => {
                const labelTuple = COMPLETION_LABELS[item.key];
                const label = L(labelTuple[0], labelTuple[1], labelTuple[2]);
                return (
                  <li key={item.key}>
                    {item.done ? (
                      <div className="flex items-center justify-between rounded-xl border border-[var(--w-success-border)] bg-[var(--w-success-bg)] px-3 py-2 text-[13.5px] font-medium text-[var(--w-success-text)]">
                        <span>{label}</span>
                        <FiCheckCircle
                          size={15}
                          className="shrink-0"
                          aria-hidden="true"
                        />
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() =>
                          jumpToSection(COMPLETION_TO_SECTION[item.key])
                        }
                        className="flex w-full cursor-pointer items-center justify-between rounded-xl border border-[var(--w-border)] bg-[var(--w-surface-subtle)] px-3 py-2 text-left text-[13.5px] font-medium text-[var(--w-text-secondary)] transition-colors hover:border-[var(--w-accent)] hover:bg-[var(--w-accent-soft)] hover:text-[var(--w-accent-text)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--w-accent)]"
                      >
                        <span>{label}</span>
                        <span className="inline-flex items-center gap-1 text-[12px] font-semibold text-[var(--w-accent-text)]">
                          <FiPlus size={13} aria-hidden="true" />
                          {L("Add", "जोड़ें", "जोडा")}
                        </span>
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>

          {/* Ratings & Reviews Card */}
          <section
            className={`${CARD} p-5 sm:p-6`}
            aria-labelledby="sec-ratings"
          >
            <div className="mb-4 flex items-center gap-3">
              <span
                aria-hidden="true"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--w-warn-bg)] text-[var(--w-warn-text)]"
              >
                <FiStar size={17} />
              </span>
              <h2
                id="sec-ratings"
                className="m-0 text-[16.5px] font-bold text-[var(--w-text)]"
              >
                {L(
                  "Ratings & Reviews",
                  "रेटिंग और समीक्षाएं",
                  "रेटिंग आणि पुनरावलोकने",
                )}
              </h2>
            </div>

            {totalReviews > 0 ? (
              <div className="mb-4 flex items-center gap-3.5 rounded-xl border border-[var(--w-warn-border)] bg-[var(--w-warn-bg)] p-3.5">
                <span className="text-[32px] font-bold leading-none text-[var(--w-text)]">
                  {rating.toFixed(1)}
                </span>
                <div>
                  <Stars value={rating} size={17} />
                  <div className="mt-1 text-[12.5px] font-medium text-[var(--w-text-muted)]">
                    {totalReviews}{" "}
                    {L("completed jobs", "पूरे काम", "पूर्ण कामे")}
                  </div>
                </div>
              </div>
            ) : (
              <p className="m-0 rounded-xl border border-[var(--w-border)] bg-[var(--w-surface-subtle)] p-3.5 text-[13.5px] text-[var(--w-text-muted)]">
                {L(
                  "No ratings yet. They appear after employers rate your completed jobs.",
                  "अभी कोई रेटिंग नहीं। पूरे काम पर नियोक्ता रेटिंग देंगे तो यहाँ दिखेगी।",
                  "अजून रेटिंग नाही. पूर्ण कामांवर मालकांनी रेटिंग दिल्यावर येथे दिसेल.",
                )}
              </p>
            )}

            {reviews.length > 0 && (
              <ul className="m-0 list-none space-y-2.5 p-0">
                {reviews.slice(0, 4).map((a) => (
                  <li
                    key={a._id}
                    className="rounded-xl border border-[var(--w-border)] bg-[var(--w-surface-subtle)] px-3.5 py-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[13.5px] font-semibold text-[var(--w-text)]">
                        {jobTitleOf(a, language)}
                      </span>
                      <Stars value={a.rating!} size={13} />
                    </div>
                    {a.review && (
                      <p className="mb-0 mt-1.5 text-[13.5px] italic text-[var(--w-text-secondary)]">
                        &ldquo;
                        <TranslatedText text={a.review} />
                        &rdquo;
                      </p>
                    )}
                    <p className="mb-0 mt-1 text-[12px] text-[var(--w-text-dim)]">
                      {a.job?.companyName}{" "}
                      {dateOf(a.updatedAt, language) &&
                        `• ${dateOf(a.updatedAt, language)}`}
                    </p>
                  </li>
                ))}
              </ul>
            )}

            <div className="mt-4 border-t border-[var(--w-divider)] pt-3">
              <Link
                href="/work-history"
                className="inline-flex items-center gap-1.5 text-[13.5px] font-semibold text-[var(--w-accent-text)] no-underline hover:underline"
              >
                {L(
                  "See Work History",
                  "कार्य इतिहास देखें",
                  "कामाचा इतिहास पहा",
                )}
                <FiArrowRight size={14} aria-hidden="true" />
              </Link>
            </div>
          </section>
        </aside>
      </div>

      {/* Native Top-Layer Employer Preview Modal */}
      <dialog
        ref={previewDialogRef}
        aria-labelledby="preview-title"
        onCancel={(e) => {
          e.preventDefault();
          setPreview(false);
        }}
        onClick={(e) => {
          if (e.target === previewDialogRef.current) setPreview(false);
        }}
        className="m-auto w-[min(100%-2rem,520px)] max-h-[90dvh] overflow-y-auto overscroll-contain rounded-2xl border border-[var(--w-border-strong)] bg-[var(--w-surface-strong)] p-0 text-[var(--w-text)] shadow-2xl backdrop:bg-[rgba(0,0,0,0.62)]"
      >
        <div className="border-b border-[var(--w-divider)] bg-[var(--w-surface-subtle)] p-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2
                id="preview-title"
                className="m-0 text-[18px] font-bold text-[var(--w-text)]"
              >
                {L(
                  "How employers see you",
                  "नियोक्ता आपको कैसे देखते हैं",
                  "मालक तुम्हाला कसे पाहतात",
                )}
              </h2>
              <p className="mb-0 mt-1 text-[12.5px] leading-relaxed text-[var(--w-text-muted)]">
                {L(
                  "Your phone number is shared only after an employer accepts your application. Documents and live location are never shown here.",
                  "आपका फ़ोन नंबर तभी साझा होता है जब नियोक्ता आवेदन स्वीकार करे। दस्तावेज़ और लाइव लोकेशन यहाँ कभी नहीं दिखते।",
                  "मालकाने अर्ज स्वीकारल्यावरच तुमचा फोन नंबर शेअर होतो. कागदपत्रे आणि लाइव्ह लोकेशन येथे कधीही दिसत नाहीत.",
                )}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setPreview(false)}
              aria-label={L("Close", "बंद करें", "बंद करा")}
              className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full border border-[var(--w-border)] bg-[var(--w-surface)] text-[var(--w-text-secondary)] transition-colors hover:bg-[var(--w-surface-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--w-accent)]"
            >
              <FiX size={18} aria-hidden="true" />
            </button>
          </div>

          <div className="mt-5 flex items-center gap-4">
            {photo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                loading="lazy"
                decoding="async"
                src={photo}
                alt=""
                className="h-16 w-16 shrink-0 rounded-full border-2 border-[var(--w-accent-soft-border)] object-cover shadow-sm"
              />
            ) : (
              <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full border-2 border-[var(--w-accent-soft-border)] bg-[var(--w-accent-soft)] text-[22px] font-bold text-[var(--w-accent-text)] shadow-sm">
                {initial}
              </span>
            )}
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[19px] font-bold text-[var(--w-text)]">
                  {worker.name}
                </span>
                {isVerified && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-[var(--w-success-border)] bg-[var(--w-success-bg)] px-2 py-0.5 text-[11.5px] font-semibold text-[var(--w-success-text)]">
                    <FiCheckCircle size={11} aria-hidden="true" />
                    {L("Verified", "सत्यापित", "सत्यापित")}
                  </span>
                )}
              </div>
              {totalReviews > 0 && (
                <div className="mt-1 flex items-center gap-2 text-[13px] text-[var(--w-text-muted)]">
                  <Stars value={rating} size={14} />
                  {rating.toFixed(1)} ({totalReviews})
                </div>
              )}
            </div>
          </div>
        </div>

        <dl className="m-0 space-y-3 p-6">
          <InfoTile label={L("Skills", "कौशल", "कौशल्ये")}>
            {skills.length > 0 ? (
              <div className="mt-1 flex flex-wrap gap-1.5">
                {skills.map((s) => (
                  <span
                    key={s}
                    className="rounded-full border border-[var(--w-accent-soft-border)] bg-[var(--w-accent-soft)] px-2.5 py-1 text-[12.5px] font-semibold text-[var(--w-accent-text)]"
                  >
                    {localizedTradeLabel(s, language)}
                  </span>
                ))}
              </div>
            ) : (
              ""
            )}
          </InfoTile>
          <div className="grid gap-3 sm:grid-cols-2">
            <InfoTile label={L("Location", "स्थान", "ठिकाण")}>
              {localizedLocation(worker.location, language)}
            </InfoTile>
            <InfoTile label={L("Availability", "उपलब्धता", "उपलब्धता")}>
              {av?.isAvailable === false
                ? L(
                    "Not available for work",
                    "काम के लिए उपलब्ध नहीं",
                    "कामासाठी उपलब्ध नाही",
                  )
                : availabilityText ||
                  L(
                    "Available for work",
                    "काम के लिए उपलब्ध",
                    "कामासाठी उपलब्ध",
                  )}
            </InfoTile>
          </div>
          {areas.length > 0 && (
            <InfoTile
              label={L(
                "Preferred work locations",
                "पसंदीदा काम के स्थान",
                "पसंतीची कामाची ठिकाणे",
              )}
            >
              {localizedLocation(areas.join(", "), language)}
            </InfoTile>
          )}
          {worker.experienceYears != null && (
            <InfoTile label={L("Experience", "अनुभव", "अनुभव")}>
              {`${worker.experienceYears} ${L("years", "वर्ष", "वर्षे")}`}
            </InfoTile>
          )}
          {worker.experienceDetails && (
            <InfoTile label={L("Previous work", "पिछला काम", "मागील काम")}>
              {worker.experienceDetails}
            </InfoTile>
          )}
          {worker.about && (
            <InfoTile label={L("About", "परिचय", "परिचय")}>
              {worker.about}
            </InfoTile>
          )}
        </dl>
      </dialog>
    </PageContainer>
  );
}
