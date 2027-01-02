"use client";

import { useDebouncedValue } from "@/hooks/usePortalData";
import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  FiArrowRight,
  FiBookmark,
  FiBox,
  FiBriefcase,
  FiChevronDown,
  FiCoffee,
  FiCreditCard,
  FiDroplet,
  FiHome,
  FiLayers,
  FiImage,
  FiMapPin,
  FiNavigation,
  FiPenTool,
  FiPhoneCall,
  FiSearch,
  FiSettings,
  FiShare2,
  FiShield,
  FiSliders,
  FiStar,
  FiSun,
  FiTool,
  FiTruck,
  FiUsers,
  FiWind,
  FiX,
  FiZap,
} from "react-icons/fi";
import type { IconType } from "react-icons";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { usePlatformSettings } from "@/context/PlatformSettingsContext";
import { translations } from "@/i18n/translations";
import { localizedLocation } from "@/i18n/locationLabels";
import {
  localizedCategory,
  localizedSkillText,
  localizedTradeLabel,
} from "@/i18n/jobLabels";
import { paymentMethodLabel } from "@/i18n/formatters";
import { haversine } from "@/lib/geo";
import { jobPhotoUrl, resolveMediaUrl } from "@/lib/jobPhotos";
import { PLATFORM_REFRESH_EVENT } from "@/lib/platformEvents";
import {
  isClientAccountVerified,
  noticeFromSessionUser,
  publishVerificationGate,
} from "@/lib/verificationGate";
import { getJobs } from "@/services/jobs";
import type { PublicJobCategory } from "@/services/publicSettings";
import { getMyJobs } from "@/services/workers";
import type { Job, Language, LatLng } from "@/types";

const SAVED_KEY = "hm_saved_jobs";
const RADIUS_OPTIONS = [0, 5, 10, 25, 50] as const; // 0 = any distance
type SortKey = "default" | "pay" | "near";

const normalizeCategorySlug = (value?: string): string =>
  String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

const rawCategoryText = (job: Job): string =>
  typeof job.category === "string" ? job.category : job.category?.en || "";

const resolveJobCategoryInfo = (
  job: Job,
  platformCategories: PublicJobCategory[],
): { slug: string; name: string; imageUrl: string | null } => {
  const rawName = rawCategoryText(job).trim();
  const candidateSlug = normalizeCategorySlug(job.categorySlug || rawName);
  const bySlugOrName = platformCategories.find((c) => {
    const cSlug = normalizeCategorySlug(c.slug || c.name);
    return (
      (candidateSlug !== "" && cSlug === candidateSlug) ||
      (rawName !== "" && c.name.trim().toLowerCase() === rawName.toLowerCase())
    );
  });
  const slug = bySlugOrName?.slug || candidateSlug || "other";
  const name = bySlugOrName?.name || rawName || "Other";
  const imageUrl = bySlugOrName
    ? (bySlugOrName.imageUrl ?? null)
    : (job.categoryImageUrl ?? null);
  return { slug, name, imageUrl };
};

const getJobIcon = (categoryOrTitle?: string): IconType => {
  const t = (categoryOrTitle || "").toLowerCase();
  if (t.includes("electric") || t.includes("weld")) return FiZap;
  if (t.includes("driver") || t.includes("auto")) return FiTruck;
  if (t.includes("plumb")) return FiDroplet;
  if (t.includes("clean") || t.includes("sweep") || t.includes("housekeep"))
    return FiWind;
  if (t.includes("cook") || t.includes("chef") || t.includes("waiter"))
    return FiCoffee;
  if (t.includes("security") || t.includes("guard")) return FiShield;
  if (t.includes("helper") || t.includes("labour")) return FiUsers;
  if (t.includes("deliver")) return FiBox;
  if (t.includes("paint")) return FiPenTool;
  if (t.includes("carpenter")) return FiTool;
  if (t.includes("maid") || t.includes("house")) return FiHome;
  if (t.includes("garden") || t.includes("mali")) return FiSun;
  if (t.includes("mason") || t.includes("construct")) return FiLayers;
  if (t.includes("mechanic")) return FiSettings;
  return FiBriefcase;
};

const skillsOf = (job: Job, language: Language): string[] =>
  localizedSkillText(job.skills?.[language] || job.skills?.en || "", language)
    .split(/[,،;、]/)
    .map((x) => x.trim())
    .filter(Boolean);

const BANNERS = [
  "bg-[linear-gradient(120deg,#0f3a73,#1a6cf0)]",
  "bg-[linear-gradient(120deg,#3730a3,#818cf8)]",
  "bg-[linear-gradient(120deg,#1e3a8a,#0ea5e9)]",
  "bg-[linear-gradient(120deg,#312e81,#6366f1)]",
  "bg-[linear-gradient(120deg,#134e4a,#14b8a6)]",
  "bg-[linear-gradient(120deg,#7c2d12,#f59e0b)]",
];

function payPeriod(salary: number | string | undefined, language: Language) {
  const s = Number(salary);
  if (s <= 2000)
    return {
      title:
        language === "hi"
          ? "दैनिक वेतन"
          : language === "mr"
            ? "दैनिक वेतन"
            : "Daily Pay",
      per: language === "hi" ? "/दिन" : language === "mr" ? "/दिवस" : "/day",
    };
  if (s <= 20000)
    return {
      title:
        language === "hi"
          ? "मासिक वेतन"
          : language === "mr"
            ? "मासिक वेतन"
            : "Monthly Pay",
      per:
        language === "hi" ? "/महीना" : language === "mr" ? "/महिना" : "/month",
    };
  return {
    title:
      language === "hi"
        ? "काम का वेतन"
        : language === "mr"
          ? "कामाचे वेतन"
          : "Contract Pay",
    per: language === "hi" ? "/काम" : language === "mr" ? "/काम" : "/job",
  };
}

function shareOnWhatsApp(job: Job, language: Language): void {
  const title = localizedTradeLabel(
    job.jobTitle?.[language] || job.jobTitle?.en || "Job",
    language,
  );
  const location = localizedLocation(job.location, language);
  const salary = job.salary ? `₹${job.salary}` : "";
  const headline =
    language === "hi"
      ? `*${title}* नौकरी उपलब्ध!`
      : language === "mr"
        ? `*${title}* नोकरी उपलब्ध!`
        : `*${title}* job available!`;
  const cta =
    language === "hi"
      ? "HireMate पर देखें"
      : language === "mr"
        ? "HireMate वर पहा"
        : "View on HireMate";
  const text = `🔔 ${headline}\n📍 ${location}\n💰 ${salary}\n\n${cta}: https://hiremate-brown.vercel.app/jobs`;
  window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank");
}

export default function Jobs() {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  // The box updates on every key; the list is filtered once typing pauses.
  const query = useDebouncedValue(search, 250);
  const [area, setArea] = useState("");
  const [radius, setRadius] = useState<number>(0);
  const [filterUrgent, setFilterUrgent] = useState(false);
  const [filterPayment, setFilterPayment] = useState("");
  const [filterMinSalary, setFilterMinSalary] = useState(0);
  const [savedOnly, setSavedOnly] = useState(false);
  const [filterCategory, setFilterCategory] = useState("");
  const [filterSkill, setFilterSkill] = useState("");
  const [filterType, setFilterType] = useState<"" | "urgent" | "regular">("");
  const [loadError, setLoadError] = useState(false);
  const [appliedIds, setAppliedIds] = useState<string[]>([]);
  const [sort, setSort] = useState<SortKey>("default");
  const [moreOpen, setMoreOpen] = useState(false);
  const [pos, setPos] = useState<LatLng | null>(null);
  const [geoError, setGeoError] = useState(false);
  const [saved, setSaved] = useState<string[]>([]);
  const [failedImageKeys, setFailedImageKeys] = useState<
    Record<string, boolean>
  >({});

  const router = useRouter();
  const params = useSearchParams();
  const { role, worker, loading: authLoading } = useAuth();
  const { language } = useLanguage();
  const { jobCategories, refresh: refreshSettings } = usePlatformSettings();
  const t = translations[language];
  const L = (en: string, hi: string, mr: string) =>
    language === "hi" ? hi : language === "mr" ? mr : en;

  const workerBlockedByVerification =
    !authLoading &&
    role === "worker" &&
    Boolean(worker) &&
    !isClientAccountVerified(worker, "worker");

  useEffect(() => {
    if (authLoading) return;
    if (workerBlockedByVerification && worker) {
      setLoading(false);
      publishVerificationGate(noticeFromSessionUser(worker, "worker"));
      return;
    }
    let active = true;
    const loadLatestJobs = (initialLoad = false) => {
      getJobs()
        .then((data) => {
          if (!active) return;
          setJobs(data);
          setFailedImageKeys({});
          if (initialLoad) setLoading(false);
        })
        .catch(() => {
          if (!active) return;
          if (initialLoad) {
            setLoadError(true);
            setLoading(false);
          }
        });
    };
    loadLatestJobs(true);
    const onRefresh = () => {
      void refreshSettings();
      loadLatestJobs(false);
    };
    const onFocus = () => loadLatestJobs(false);
    window.addEventListener(PLATFORM_REFRESH_EVENT, onRefresh);
    window.addEventListener("focus", onFocus);
    return () => {
      active = false;
      window.removeEventListener(PLATFORM_REFRESH_EVENT, onRefresh);
      window.removeEventListener("focus", onFocus);
    };
  }, [authLoading, workerBlockedByVerification, worker, refreshSettings]);

  useEffect(() => {
    if (role !== "worker" || !worker?.phone) return;
    getMyJobs(worker.phone)
      .then((apps) =>
        setAppliedIds(
          apps.map((a) => a.job?._id).filter((x): x is string => !!x),
        ),
      )
      .catch(() => {});
  }, [role, worker?.phone]);

  const q = params.get("q") ?? "";
  useEffect(() => {
    setSearch(q);
  }, [q]);

  useEffect(() => {
    try {
      setSaved(JSON.parse(localStorage.getItem(SAVED_KEY) || "[]"));
    } catch {
      /* ignore */
    }
  }, []);
  const toggleSaved = (id: string) =>
    setSaved((prev) => {
      const next = prev.includes(id)
        ? prev.filter((x) => x !== id)
        : [...prev, id];
      try {
        localStorage.setItem(SAVED_KEY, JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });

  const allowLocation = () => {
    if (!navigator.geolocation) {
      setGeoError(true);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setPos({ lat: p.coords.latitude, lng: p.coords.longitude });
        setGeoError(false);
        setRadius((r) => (r === 0 ? 10 : r));
      },
      () => setGeoError(true),
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  const distOf = (job: Job): number | null =>
    pos && job.latitude && job.longitude
      ? haversine(pos.lat, pos.lng, job.latitude, job.longitude)
      : null;

  const filtered = jobs
    .filter((job) => {
      if (query) {
        const s = query.toLowerCase();
        const hay = [
          job.jobTitle?.[language],
          job.jobTitle?.en,
          localizedTradeLabel(job.jobTitle?.en || "", language),
          job.location?.[language],
          job.location?.en,
          localizedLocation(job.location, language),
          job.skills?.[language],
          job.skills?.en,
          localizedSkillText(job.skills?.en || "", language),
        ].map((x) => (x || "").toLowerCase());
        if (!hay.some((h) => h.includes(s))) return false;
      }
      if (area) {
        const a = area.toLowerCase();
        if (
          ![job.location?.[language], job.location?.en].some((x) =>
            (x || "").toLowerCase().includes(a),
          )
        )
          return false;
      }
      if (radius > 0) {
        const d = distOf(job);
        if (d !== null && d > radius) return false;
      }
      if (filterUrgent && !job.isUrgent) return false;
      if (filterPayment && job.paymentMethod !== filterPayment) return false;
      if (filterMinSalary > 0 && Number(job.salary) < filterMinSalary)
        return false;
      if (savedOnly && !saved.includes(job._id)) return false;
      if (
        filterCategory &&
        resolveJobCategoryInfo(job, jobCategories).slug !== filterCategory
      )
        return false;
      if (
        filterSkill &&
        !skillsOf(job, language).some(
          (x) => x.toLowerCase() === filterSkill.toLowerCase(),
        )
      )
        return false;
      if (filterType === "urgent" && !job.isUrgent) return false;
      if (filterType === "regular" && job.isUrgent) return false;
      return true;
    })
    .sort(
      sort === "pay"
        ? (a, b) => Number(b.salary || 0) - Number(a.salary || 0)
        : sort === "near"
          ? (a, b) => (distOf(a) ?? 9999) - (distOf(b) ?? 9999)
          : () => 0,
    );

  const urgentCount = jobs.filter((j) => j.isUrgent).length;
  const categoryOptions = Array.from(
    new Map<string, { slug: string; name: string }>([
      ...jobCategories.map((c): [string, { slug: string; name: string }] => [
        c.slug,
        { slug: c.slug, name: c.name },
      ]),
      ...jobs
        .filter((j) => rawCategoryText(j).trim() !== "" || j.categorySlug)
        .map((j): [string, { slug: string; name: string }] => {
          const info = resolveJobCategoryInfo(j, jobCategories);
          return [info.slug, { slug: info.slug, name: info.name }];
        }),
    ]).values(),
  ).sort((a, b) => a.name.localeCompare(b.name));
  const skillOptions = Array.from(
    new Map(
      jobs
        .flatMap((j) => skillsOf(j, language))
        .map((x) => [x.toLowerCase(), x]),
    ).values(),
  ).sort();
  const hasFilters = !!(
    filterCategory ||
    filterSkill ||
    filterType ||
    filterUrgent ||
    filterPayment ||
    filterMinSalary > 0 ||
    savedOnly ||
    area ||
    sort !== "default"
  );
  const clearAll = () => {
    setFilterCategory("");
    setFilterSkill("");
    setFilterType("");
    setFilterUrgent(false);
    setFilterPayment("");
    setFilterMinSalary(0);
    setSavedOnly(false);
    setArea("");
    setSort("default");
  };

  if (workerBlockedByVerification && worker) {
    return (
      <div className="font-poppins mx-auto max-w-[640px] px-4 py-12">
        <div className="rounded-2xl border border-[var(--w-warn-border)] bg-[var(--w-warn-bg)] p-6 text-center shadow-sm">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl border border-[var(--w-warn-border)] bg-[var(--w-surface)] text-[var(--w-warn-text)]">
            <FiShield size={24} />
          </div>
          <h1 className="m-0 text-[20px] font-bold text-[var(--w-text)]">
            {L(
              "Profile Verification Required",
              "प्रोफ़ाइल सत्यापन आवश्यक है",
              "प्रोफाइल पडताळणी आवश्यक आहे",
            )}
          </h1>
          <p className="mb-0 mt-2 text-[14px] leading-relaxed text-[var(--w-warn-text)]">
            {L(
              "You can browse, view, and apply for jobs only after Admin verifies and approves your complete profile, address, and government ID document.",
              "एडमिन द्वारा आपकी प्रोफ़ाइल, पता और सरकारी पहचान दस्तावेज़ स्वीकृत करने के बाद ही आप नौकरियां देख और आवेदन कर सकते हैं।",
              "अ‍ॅडमिनने तुमची प्रोफाइल, पत्ता आणि शासकीय ओळखपत्र मंजूर केल्यानंतरच तुम्ही नोकऱ्या पाहू आणि अर्ज करू शकता.",
            )}
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={() =>
                publishVerificationGate(noticeFromSessionUser(worker, "worker"))
              }
              className="cursor-pointer rounded-xl border border-[var(--w-border)] bg-[var(--w-surface)] px-4 py-2.5 text-[13.5px] font-semibold text-[var(--w-text)] hover:bg-[var(--w-surface-subtle)]"
            >
              {L(
                "View Status Details",
                "स्थिति विवरण देखें",
                "स्थिती तपशील पहा",
              )}
            </button>
            <button
              type="button"
              onClick={() => router.push("/worker-profile#verification")}
              className="hm-worker-btn-primary cursor-pointer rounded-xl px-5 py-2.5 text-[13.5px] font-semibold text-white"
            >
              {L(
                "Complete Verification",
                "सत्यापन पूरा करें",
                "पडताळणी पूर्ण करा",
              )}
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (loading)
    return (
      <div className="font-poppins p-10 text-center text-[16px] text-[var(--w-text-muted)]">
        {t.loading}
      </div>
    );

  if (loadError)
    return (
      <div className="font-poppins p-10 text-center" role="alert">
        <p className="text-[15px] font-semibold text-[var(--w-text)]">
          {L(
            "Could not load jobs.",
            "नौकरियां लोड नहीं हो सकीं।",
            "नोकऱ्या लोड करता आल्या नाहीत.",
          )}
        </p>
        <button
          onClick={() => {
            setLoadError(false);
            setLoading(true);
            getJobs()
              .then((d) => {
                setJobs(d);
                setLoading(false);
              })
              .catch(() => {
                setLoadError(true);
                setLoading(false);
              });
          }}
          className="hm-worker-btn-primary mt-3 cursor-pointer rounded-lg px-5 py-2.5 text-[14px] font-semibold text-white"
        >
          {L("Try again", "फिर कोशिश करें", "पुन्हा प्रयत्न करा")}
        </button>
      </div>
    );

  const chip =
    "inline-flex cursor-pointer items-center gap-2 whitespace-nowrap rounded-xl border px-4 py-2.5 text-[13px] font-semibold transition";
  const idle =
    "border-[var(--w-border)] bg-[var(--w-surface)] text-[var(--w-text)] hover:border-[var(--w-border-strong)] hover:bg-[var(--w-surface-subtle)] shadow-sm";

  return (
    <div className="font-poppins mx-auto max-w-[1180px] px-4 py-5 text-[var(--w-text)] sm:px-6">
      <div className="mb-5 flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-[clamp(24px,2.4vw,32px)] font-extrabold leading-tight">
              {t.availableJobs}
            </h1>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--w-success-border)] bg-[var(--w-success-bg)] px-3 py-1 text-[12px] font-semibold text-[var(--w-success-text)]">
              <span className="h-2 w-2 rounded-full bg-[#1fb25a]" />{" "}
              {jobs.length} {L("Jobs Open", "नौकरियां खुली", "नोकऱ्या खुल्या")}
            </span>
          </div>
          <p className="mt-1 text-[14px] text-[var(--w-text-muted)]">
            {L(
              "",
              "अपने पास की नौकरी खोजें और आज ही कमाना शुरू करें।",
              "जवळची नोकरी शोधा आणि आजच कमवायला सुरुवात करा.",
            )}
          </p>
        </div>

        <div className="flex flex-wrap gap-3">
          <label className="hm-worker-glass-strong flex items-center gap-2.5 rounded-xl px-4 py-2.5 text-[13px] font-semibold focus-within:border-[var(--w-accent)]">
            <FiMapPin
              size={17}
              className="shrink-0 text-[var(--w-accent-text)]"
              aria-hidden="true"
            />
            <input
              value={area}
              onChange={(e) => setArea(e.target.value)}
              placeholder={
                worker?.location ||
                L("Area, e.g. Nashik", "इलाका, जैसे नासिक", "परिसर, उदा. नाशिक")
              }
              aria-label={L("Area", "इलाका", "परिसर")}
              className="w-[170px] bg-transparent font-semibold text-[var(--w-text)] outline-none placeholder:font-medium placeholder:text-[var(--w-text-dim)]"
            />
          </label>
          <label className="hm-worker-glass-strong relative flex items-center gap-2.5 rounded-xl px-4 py-2.5 text-[13px] font-semibold">
            <FiNavigation
              size={17}
              className="shrink-0 text-[var(--w-accent-text)]"
              aria-hidden="true"
            />
            <select
              value={radius}
              onChange={(e) => {
                setRadius(Number(e.target.value));
                if (!pos && Number(e.target.value) > 0) allowLocation();
              }}
              className="cursor-pointer appearance-none bg-transparent pr-6 font-semibold text-[var(--w-text)] outline-none"
              aria-label={L("Distance", "दूरी", "अंतर")}
            >
              {RADIUS_OPTIONS.map((r) => (
                <option
                  key={r}
                  value={r}
                  className="bg-[var(--w-surface-strong)] text-[var(--w-text)]"
                >
                  {r === 0
                    ? L("Any distance", "कोई भी दूरी", "कोणतेही अंतर")
                    : `${L("Within", "के अंदर", "आत")} ${r} km`}
                </option>
              ))}
            </select>
            <FiChevronDown
              size={15}
              className="pointer-events-none absolute right-3.5"
              aria-hidden="true"
            />
          </label>
        </div>
      </div>

      <label
        className={`mb-4 flex items-center gap-2.5 rounded-xl hm-worker-glass-strong px-4 py-2.5 focus-within:border-[var(--w-accent)] ${role === "worker" ? "md:hidden" : ""}`}
      >
        <FiSearch
          size={17}
          className="shrink-0 text-[var(--w-text-dim)]"
          aria-hidden="true"
        />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={L("Search jobs…", "नौकरी खोजें…", "नोकरी शोधा…")}
          className="w-full bg-transparent text-[14px] text-[var(--w-text)] outline-none placeholder:text-[var(--w-text-dim)]"
        />
      </label>

      <div className="relative mb-5 flex flex-wrap items-center gap-2.5">
        <button
          onClick={clearAll}
          className={`${chip} ${!hasFilters && !search ? "border-[var(--w-accent)] bg-[var(--w-accent-soft)] text-[var(--w-accent-text)]" : idle}`}
        >
          <FiBriefcase size={15} aria-hidden="true" />{" "}
          {L("All Jobs", "सभी नौकरियां", "सर्व नोकऱ्या")} ({jobs.length})
        </button>
        <button
          onClick={() => setFilterUrgent((v) => !v)}
          className={`${chip} ${filterUrgent ? "border-[#f0264a] bg-[#f0264a] text-white" : "border-[var(--w-danger-border)] bg-[var(--w-danger-bg)] text-[var(--w-danger-text)]"}`}
        >
          <FiZap size={15} aria-hidden="true" />{" "}
          {L("Urgent Hiring", "तत्काल भर्ती", "तातडीची भरती")}{" "}
          <span className="font-bold">{urgentCount}</span>
        </button>
        <button
          onClick={() => setFilterPayment((v) => (v === "Cash" ? "" : "Cash"))}
          className={`${chip} ${filterPayment === "Cash" ? "border-[#1fb25a] bg-[var(--w-success-bg)] text-[var(--w-success-text)]" : idle}`}
        >
          <span className="text-[14px]">💵</span>{" "}
          {L("Cash Pay", "नकद भुगतान", "रोख पेमेंट")}
        </button>
        <button
          onClick={() => setFilterMinSalary((v) => (v === 500 ? 0 : 500))}
          className={`${chip} ${filterMinSalary === 500 ? "border-[var(--w-accent)] bg-[var(--w-accent-soft)] text-[var(--w-accent-text)]" : idle}`}
        >
          <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[var(--w-success-bg)] text-[12px] font-bold text-[var(--w-success-text)]">
            ₹
          </span>{" "}
          ₹500+
        </button>
        <button
          onClick={() => setFilterMinSalary((v) => (v === 1000 ? 0 : 1000))}
          className={`${chip} ${filterMinSalary === 1000 ? "border-[var(--w-accent)] bg-[var(--w-accent-soft)] text-[var(--w-accent-text)]" : idle}`}
        >
          <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[var(--w-success-bg)] text-[12px] font-bold text-[var(--w-success-text)]">
            ₹
          </span>{" "}
          ₹1000+
        </button>

        <div className="relative ml-auto">
          <button
            onClick={() => setMoreOpen((v) => !v)}
            className={`${chip} ${moreOpen || savedOnly || filterCategory || filterSkill || filterType || filterPayment === "UPI" || sort !== "default" ? "border-[var(--w-accent)] bg-[var(--w-accent-soft)] text-[var(--w-accent-text)]" : idle}`}
            aria-expanded={moreOpen}
          >
            <FiSliders size={15} aria-hidden="true" />{" "}
            {L("More Filters", "और फ़िल्टर", "आणखी फिल्टर")}{" "}
            <FiChevronDown size={15} aria-hidden="true" />
          </button>
          {moreOpen && (
            <>
              <div
                className="fixed inset-0 z-[40]"
                onClick={() => setMoreOpen(false)}
              />
              <div className="hm-worker-glass-strong absolute right-0 z-[50] mt-2 w-[280px] rounded-2xl p-4 shadow-[0_16px_40px_rgba(0,0,0,0.35)]">
                <div className="mb-3">
                  <div className="mb-1.5 text-[12px] font-semibold text-[var(--w-text-muted)]">
                    {L("Payment", "भुगतान", "पेमेंट")}
                  </div>
                  <div className="flex gap-2">
                    {["", "Cash", "UPI"].map((p) => (
                      <button
                        key={p || "any"}
                        onClick={() => setFilterPayment(p)}
                        className={`flex-1 cursor-pointer rounded-lg border px-2 py-1.5 text-[12.5px] font-semibold ${filterPayment === p ? "border-[var(--w-accent)] bg-[var(--w-accent-soft)] text-[var(--w-accent-text)]" : "border-[var(--w-border)] bg-[var(--w-surface-subtle)] text-[var(--w-text-muted)]"}`}
                      >
                        {p
                          ? paymentMethodLabel(p, language)
                          : L("Any", "कोई भी", "कोणतेही")}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="mb-3">
                  <div className="mb-1.5 text-[12px] font-semibold text-[var(--w-text-muted)]">
                    {L("Category", "श्रेणी", "प्रवर्ग")}
                  </div>
                  <select
                    value={filterCategory}
                    onChange={(e) => setFilterCategory(e.target.value)}
                    className="w-full cursor-pointer rounded-lg border border-[var(--w-border)] bg-[var(--w-surface-subtle)] px-3 py-2 text-[13px] text-[var(--w-text)] outline-none focus:border-[var(--w-accent)]"
                  >
                    <option value="">
                      {L("All categories", "सभी श्रेणियां", "सर्व प्रवर्ग")}
                    </option>
                    {categoryOptions.map((c) => (
                      <option key={c.slug} value={c.slug}>
                        {localizedCategory(c.name, language)}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="mb-3">
                  <div className="mb-1.5 text-[12px] font-semibold text-[var(--w-text-muted)]">
                    {L("Skill", "कौशल", "कौशल्य")}
                  </div>
                  <select
                    value={filterSkill}
                    onChange={(e) => setFilterSkill(e.target.value)}
                    className="w-full cursor-pointer rounded-lg border border-[var(--w-border)] bg-[var(--w-surface-subtle)] px-3 py-2 text-[13px] text-[var(--w-text)] outline-none focus:border-[var(--w-accent)]"
                  >
                    <option value="">
                      {L("Any skill", "कोई भी कौशल", "कोणतेही कौशल्य")}
                    </option>
                    {skillOptions.map((c) => (
                      <option key={c} value={c}>
                        {localizedTradeLabel(c, language)}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="mb-3">
                  <div className="mb-1.5 text-[12px] font-semibold text-[var(--w-text-muted)]">
                    {L("Job type", "काम का प्रकार", "कामाचा प्रकार")}
                  </div>
                  <select
                    value={filterType}
                    onChange={(e) =>
                      setFilterType(e.target.value as "" | "urgent" | "regular")
                    }
                    className="w-full cursor-pointer rounded-lg border border-[var(--w-border)] bg-[var(--w-surface-subtle)] px-3 py-2 text-[13px] text-[var(--w-text)] outline-none focus:border-[var(--w-accent)]"
                  >
                    <option value="">{L("Any", "कोई भी", "कोणतेही")}</option>
                    <option value="urgent">
                      {L("Urgent hiring", "तत्काल भर्ती", "तातडीची भरती")}
                    </option>
                    <option value="regular">
                      {L("Regular", "सामान्य", "नियमित")}
                    </option>
                  </select>
                </div>
                <div className="mb-3">
                  <div className="mb-1.5 text-[12px] font-semibold text-[var(--w-text-muted)]">
                    {L("Sort by", "क्रम", "क्रम")}
                  </div>
                  <select
                    value={sort}
                    onChange={(e) => setSort(e.target.value as SortKey)}
                    className="w-full cursor-pointer rounded-lg border border-[var(--w-border)] bg-[var(--w-surface-subtle)] px-3 py-2 text-[13px] text-[var(--w-text)] outline-none focus:border-[var(--w-accent)]"
                  >
                    <option value="default">
                      {L("Recommended", "अनुशंसित", "शिफारस केलेले")}
                    </option>
                    <option value="pay">
                      {L("Highest pay", "सबसे ज़्यादा वेतन", "सर्वाधिक वेतन")}
                    </option>
                    <option value="near" disabled={!pos}>
                      {L("Nearest first", "सबसे पास", "जवळचे आधी")}
                      {!pos
                        ? ` (${L("needs location", "लोकेशन चाहिए", "लोकेशन हवे")})`
                        : ""}
                    </option>
                  </select>
                </div>
                <label className="flex cursor-pointer items-center gap-2 text-[13px]">
                  <input
                    type="checkbox"
                    checked={savedOnly}
                    onChange={(e) => setSavedOnly(e.target.checked)}
                    className="h-4 w-4 accent-[#9d7147]"
                  />
                  {L(
                    `Saved jobs only (${saved.length})`,
                    `सेव की गई नौकरियां (${saved.length})`,
                    `सेव्ह केलेल्या नोकऱ्या (${saved.length})`,
                  )}
                </label>
                {hasFilters && (
                  <button
                    onClick={clearAll}
                    className="mt-3 flex cursor-pointer items-center gap-1.5 text-[12.5px] font-semibold text-[var(--w-danger-text)]"
                  >
                    <FiX size={14} aria-hidden="true" />{" "}
                    {L(
                      "Clear all filters",
                      "सभी फ़िल्टर हटाएं",
                      "सर्व फिल्टर काढा",
                    )}
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      {filtered.length === 0 && (
        <div className="hm-worker-glass rounded-2xl border-dashed border-[var(--w-border-dashed)] p-10 text-center text-[var(--w-text-muted)]">
          <FiSearch
            size={34}
            className="mx-auto mb-3 text-[var(--w-accent-text)]"
            aria-hidden="true"
          />
          <div className="font-semibold text-[var(--w-text)]">{t.noJobs}</div>
          {(hasFilters || search || radius > 0) && (
            <button
              onClick={() => {
                clearAll();
                setSearch("");
                setRadius(0);
              }}
              className="mt-3 cursor-pointer text-[13px] font-semibold text-[var(--w-accent-text)]"
            >
              {L("Clear filters", "फ़िल्टर हटाएं", "फिल्टर काढा")}
            </button>
          )}
        </div>
      )}

      <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
        {filtered.map((job) => {
          const title = localizedTradeLabel(
            job.jobTitle?.[language] || job.jobTitle?.en || "",
            language,
          );
          const categoryInfo = resolveJobCategoryInfo(job, jobCategories);
          const Icon = getJobIcon(
            categoryInfo.name || job.jobTitle?.en || title,
          );
          const banner =
            BANNERS[
              (job._id.charCodeAt(job._id.length - 1) || 0) % BANNERS.length
            ];
          const tags = localizedSkillText(
            job.skills?.[language] || job.skills?.en || "",
            language,
          )
            .split(/[,،;、]/)
            .map((x) => x.trim())
            .filter(Boolean)
            .slice(0, 3);
          const dist = distOf(job);
          const pay = payPeriod(job.salary, language);
          const isSaved = saved.includes(job._id);
          const employerPhotoUrl =
            (job.photoCount ?? 0) > 0
              ? jobPhotoUrl(job._id, 0, job.revision)
              : null;
          const employerPhotoOk =
            Boolean(employerPhotoUrl) &&
            !failedImageKeys[`emp:${employerPhotoUrl}`];
          const categoryPhotoUrl = resolveMediaUrl(categoryInfo.imageUrl);
          const categoryPhotoOk =
            Boolean(categoryPhotoUrl) &&
            !failedImageKeys[`cat:${categoryPhotoUrl}`];
          const bannerSrc = employerPhotoOk
            ? employerPhotoUrl
            : categoryPhotoOk
              ? categoryPhotoUrl
              : null;
          const bannerSrcKey = employerPhotoOk
            ? `emp:${employerPhotoUrl}`
            : categoryPhotoOk
              ? `cat:${categoryPhotoUrl}`
              : "";
          return (
            <article
              key={job._id}
              className="hm-worker-glass flex flex-col rounded-2xl p-3.5 transition-all hover:-translate-y-0.5 hover:border-[var(--w-accent)]"
            >
              <div
                className={`relative flex ${bannerSrc ? "h-[150px] bg-slate-900" : `h-[92px] pr-6 ${banner}`} items-center justify-end overflow-hidden rounded-xl`}
              >
                {bannerSrc ? (
                  <>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={bannerSrc}
                      alt={
                        employerPhotoOk
                          ? title
                          : `${categoryInfo.name} - ${title}`
                      }
                      loading="lazy"
                      onError={() =>
                        setFailedImageKeys((prev) => ({
                          ...prev,
                          [bannerSrcKey]: true,
                        }))
                      }
                      className="absolute inset-0 h-full w-full object-cover"
                    />
                    <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/45 via-black/10 to-black/25" />
                    {employerPhotoOk && (job.photoCount ?? 0) > 1 && (
                      <span className="absolute bottom-2.5 right-2.5 inline-flex items-center gap-1 rounded-md bg-black/45 px-2 py-0.5 text-[11px] font-bold text-white">
                        <FiImage size={12} aria-hidden="true" />{" "}
                        {job.photoCount}
                      </span>
                    )}
                  </>
                ) : (
                  <>
                    <div className="pointer-events-none absolute -left-6 -top-8 h-28 w-28 rounded-full bg-white/10" />
                    <Icon
                      size={46}
                      className="relative text-white/90"
                      aria-hidden="true"
                    />
                  </>
                )}
                <span
                  className={`absolute left-2.5 top-2.5 inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[12px] font-bold text-white ${job.isUrgent ? "bg-[#f0264a]" : "bg-[#1fb25a]"}`}
                >
                  {job.isUrgent ? (
                    <>
                      <FiZap size={13} aria-hidden="true" />{" "}
                      {L("Urgent Hiring", "तत्काल भर्ती", "तातडीची भरती")}
                    </>
                  ) : (
                    L("Open Now", "अभी खुला", "आता खुले")
                  )}
                </span>
                {job.isFeatured && (
                  <span className="absolute right-2.5 top-2.5 inline-flex items-center gap-1 rounded-full bg-amber-500 px-2.5 py-1 text-[11px] font-bold text-white shadow-sm">
                    ★ Featured
                  </span>
                )}
                {job.paymentMethod && (
                  <span className="absolute bottom-2.5 left-2.5 rounded-md bg-black/35 px-2 py-0.5 text-[10.5px] font-bold uppercase tracking-wide text-white">
                    {paymentMethodLabel(job.paymentMethod, language)}
                  </span>
                )}
              </div>

              <div className="flex-1 px-1 pt-3">
                <h3 className="text-[18px] font-extrabold leading-snug">
                  {title}
                </h3>
                <div className="mt-1 flex items-start gap-1.5 text-[13px] text-[var(--w-text-muted)]">
                  <FiMapPin
                    size={15}
                    className="mt-0.5 shrink-0 text-[#e8334f]"
                    aria-hidden="true"
                  />
                  <span>{localizedLocation(job.location, language)}</span>
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-[var(--w-text-dim)]">
                  {dist !== null && (
                    <span className="inline-flex items-center gap-1.5">
                      <FiNavigation size={13} aria-hidden="true" />{" "}
                      {dist.toFixed(1)} km {t.kmAway}
                    </span>
                  )}
                  {(job.rating ?? 0) > 0 && (
                    <span className="inline-flex items-center gap-1.5 text-[var(--w-warn-text)]">
                      <FiStar size={13} aria-hidden="true" /> {job.rating} (
                      {job.totalReviews} {t.reviews})
                    </span>
                  )}
                </div>

                {typeof job.vacancies === "number" && (
                  <div className="mt-1.5 text-[12px] text-[var(--w-text-dim)]">
                    {job.availablePositions ?? job.vacancies} / {job.vacancies}{" "}
                    {L("vacancies available", "पद उपलब्ध", "जागा उपलब्ध")}
                  </div>
                )}
                {appliedIds.includes(job._id) && (
                  <span className="mt-2 inline-block rounded-full border border-[var(--w-accent-soft-border)] bg-[var(--w-accent-soft)] px-3 py-1 text-[12px] font-semibold text-[var(--w-accent-text)]">
                    {L(
                      "Already applied",
                      "आवेदन किया जा चुका",
                      "अर्ज केला आहे",
                    )}
                  </span>
                )}
                {tags.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {tags.map((tag) => (
                      <span
                        key={tag}
                        className="rounded-lg border border-[var(--w-accent-soft-border)] bg-[var(--w-accent-soft)] px-2.5 py-1 text-[11.5px] font-medium text-[var(--w-accent-text)]"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                )}

                <div className="mt-4 flex items-end justify-between gap-3 border-t border-[var(--w-divider)] pt-3">
                  <div>
                    <div className="text-[12px] text-[var(--w-text-muted)]">
                      {pay.title}
                    </div>
                    <div className="text-[24px] font-extrabold leading-tight text-[#f0526c]">
                      ₹{job.salary}
                      <span className="ml-1 text-[12px] font-medium text-[var(--w-text-muted)]">
                        {pay.per}
                      </span>
                    </div>
                  </div>
                  {job.paymentMethod && (
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-[12px] font-semibold ${job.paymentMethod === "Cash" ? "border-[var(--w-success-border)] bg-[var(--w-success-bg)] text-[var(--w-success-text)]" : "border-[var(--w-accent-soft-border)] bg-[var(--w-accent-soft)] text-[var(--w-accent-text)]"}`}
                    >
                      {job.paymentMethod === "UPI" ? (
                        <FiCreditCard size={14} aria-hidden="true" />
                      ) : (
                        <span aria-hidden="true">💵</span>
                      )}{" "}
                      {paymentMethodLabel(job.paymentMethod, language)}
                    </span>
                  )}
                </div>
              </div>

              <div className="mt-3 flex gap-2 px-1">
                <button
                  onClick={() => router.push(`/jobs/${job._id}`)}
                  className="hm-worker-btn-primary flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl py-3 text-[14px] font-semibold text-white transition"
                >
                  {t.viewDetails} <FiArrowRight size={15} aria-hidden="true" />
                </button>
                <button
                  onClick={() => toggleSaved(job._id)}
                  aria-pressed={isSaved}
                  aria-label={L(
                    "Save job",
                    "नौकरी सेव करें",
                    "नोकरी सेव्ह करा",
                  )}
                  className={`flex h-[46px] w-[46px] cursor-pointer items-center justify-center rounded-xl border ${isSaved ? "border-[var(--w-accent)] bg-[var(--w-accent-soft)] text-[var(--w-accent-text)]" : "border-[var(--w-border)] bg-[var(--w-surface-subtle)] text-[var(--w-text)] hover:border-[var(--w-border-strong)]"}`}
                >
                  <FiBookmark
                    size={18}
                    className={isSaved ? "fill-current" : ""}
                  />
                </button>
                {job.contactInfo && (
                  <a
                    href={`tel:${job.contactInfo}`}
                    aria-label={L("Call Employer", "कॉल करें", "कॉल करा")}
                    className="flex h-[46px] w-[46px] items-center justify-center rounded-xl border border-[var(--w-border)] bg-[var(--w-surface-subtle)] text-[var(--w-success-text)] no-underline hover:bg-[var(--w-success-bg)]"
                  >
                    <FiPhoneCall size={17} />
                  </a>
                )}
                <button
                  onClick={() => shareOnWhatsApp(job, language)}
                  aria-label={L(
                    "Share on WhatsApp",
                    "WhatsApp पर शेयर करें",
                    "WhatsApp वर शेअर करा",
                  )}
                  className="flex h-[46px] w-[46px] cursor-pointer items-center justify-center rounded-xl border border-[var(--w-border)] bg-[var(--w-surface-subtle)] text-[var(--w-success-text)] hover:bg-[var(--w-success-bg)]"
                >
                  <FiShare2 size={17} />
                </button>
              </div>
            </article>
          );
        })}
      </div>

      <div className="hm-worker-glass mt-6 flex flex-col gap-4 rounded-2xl p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div className="flex items-center gap-4">
          <span className="hm-worker-btn-primary flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-white">
            <FiMapPin size={22} aria-hidden="true" />
          </span>
          <div>
            <h2 className="text-[14.5px] font-bold">
              {pos
                ? L("Location is on", "लोकेशन चालू है", "लोकेशन सुरू आहे")
                : L(
                    "Enable Location for Better Job Matches",
                    "बेहतर नौकरी के लिए लोकेशन चालू करें",
                    "चांगल्या नोकऱ्यांसाठी लोकेशन सुरू करा",
                  )}
            </h2>
            <p className="text-[12.5px] text-[var(--w-text-muted)]">
              {geoError
                ? L(
                    "We couldn't get your location. Check your browser's permission and try again.",
                    "लोकेशन नहीं मिल सकी। ब्राउज़र की अनुमति जांचें।",
                    "लोकेशन मिळाले नाही. ब्राउझर परवानगी तपासा.",
                  )
                : pos
                  ? L(
                      "Distances are now shown on each job.",
                      "अब हर नौकरी पर दूरी दिख रही है।",
                      "आता प्रत्येक नोकरीवर अंतर दिसत आहे.",
                    )
                  : L(
                      "Turn on location to see nearby jobs and distances.",
                      "पास की नौकरियां और दूरी देखने के लिए लोकेशन चालू करें।",
                      "जवळच्या नोकऱ्या आणि अंतर पाहण्यासाठी लोकेशन सुरू करा.",
                    )}
            </p>
          </div>
        </div>
        {!pos && (
          <button
            onClick={allowLocation}
            className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-[var(--w-border)] bg-[var(--w-surface-subtle)] px-6 py-2.5 text-[14px] font-semibold text-[var(--w-text)] shadow-sm hover:border-[var(--w-accent)]"
          >
            <FiMapPin
              size={16}
              className="text-[var(--w-accent-text)]"
              aria-hidden="true"
            />{" "}
            {L(
              "Allow Location",
              "लोकेशन की अनुमति दें",
              "लोकेशनला परवानगी द्या",
            )}
          </button>
        )}
      </div>
    </div>
  );
}
