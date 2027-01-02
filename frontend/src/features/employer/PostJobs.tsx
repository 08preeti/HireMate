"use client";

import {
  useState,
  useRef,
  useEffect,
  type FormEvent,
  type ReactNode,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  MapContainer,
  TileLayer,
  Marker,
  Tooltip,
  useMapEvents,
  useMap,
} from "react-leaflet";
import L from "leaflet";
import {
  FiCheck,
  FiClock,
  FiCrosshair,
  FiEdit2,
  FiInfo,
  FiLayers,
  FiMapPin,
  FiMaximize2,
  FiMoon,
  FiNavigation,
  FiPhone,
  FiSend,
  FiSun,
  FiZap,
  FiSearch,
  FiBriefcase,
} from "react-icons/fi";
import {
  getMyJob,
  postJob,
  updateJob,
  type NewJobPayload,
} from "@/services/jobs";
import { ApiError } from "@/services/api";
import { reversePlace, searchPlaces } from "@/services/location";
import { fixLeafletIcons } from "@/lib/leaflet";
import { groupWorkers } from "@/lib/workerGroups";
import {
  isClientAccountVerified,
  noticeFromSessionUser,
  publishVerificationGate,
} from "@/lib/verificationGate";
import { useAuth } from "@/context/AuthContext";
import { useEmployerData } from "@/context/EmployerDataContext";
import { usePlatformSettings } from "@/context/PlatformSettingsContext";
import { toast } from "@/components/ui/Toast";
import { useL } from "@/hooks/useL";
import { localizedCategory, localizedCategoryGroup } from "@/i18n/jobLabels";
import type { PublicJobCategory } from "@/services/publicSettings";
import EmployerShell from "@/components/layout/EmployerShell";
import type { EmployerJobDetail, JobType, LatLng } from "@/types";

// ── Location search types ──────────────────────────────────────────────────
interface LocationSuggestion {
  label: string;
  short: string;
  lat: number;
  lng: number;
  source?: string;
  city?: string;
  state?: string;
  postalCode?: string;
}

fixLeafletIcons();

// Default map centre: Nashik
const DEFAULT_CENTER: [number, number] = [19.9975, 73.7898];

const redPin = new L.DivIcon({
  html: `<div class="relative w-8 h-[42px]">
    <div class="w-8 h-8 rounded-[50%_50%_50%_0] bg-danger border-[3px] border-white -rotate-45 shadow-[0_3px_10px_rgba(232,0,42,.5)]"></div>
    <div class="absolute top-1.5 left-1.5 w-3 h-3 rounded-full bg-white"></div></div>`,
  iconSize: [32, 42],
  iconAnchor: [16, 42],
  className: "",
});

function MapMover({ center }: { center: [number, number] | null }) {
  const map = useMap();
  useEffect(() => {
    if (center) map.setView(center, 17, { animate: true, duration: 0.8 });
  }, [center, map]);
  return null;
}

function MapClickHandler({
  onMapClick,
}: {
  onMapClick: (lat: number, lng: number) => void;
}) {
  useMapEvents({
    click(e) {
      onMapClick(e.latlng.lat, e.latlng.lng);
    },
  });
  return null;
}

async function searchLocations(
  query: string,
  near?: LatLng | null,
): Promise<LocationSuggestion[]> {
  return (await searchPlaces(query, near)).results;
}

async function reverseGeocode(
  lat: number,
  lng: number,
): Promise<{
  label: string;
  postalCode: string;
  city: string;
  state: string;
} | null> {
  try {
    return await reversePlace(lat, lng);
  } catch {
    return null;
  }
}

const sameName = (a: string, b: string) =>
  a.trim().toLowerCase() === b.trim().toLowerCase();

/** The category whose name or slug is exactly `value` (ignoring case). */
function findCategory(list: PublicJobCategory[], value: string) {
  return list.find((c) => sameName(c.name, value) || sameName(c.slug, value));
}

/** Best category for free text such as a dashboard shortcut or an assistant prefill. */
function matchCategory(list: PublicJobCategory[], text: string) {
  const t = text.trim().toLowerCase();
  return (
    findCategory(list, t) ??
    list.find((c) => {
      const name = c.name.toLowerCase();
      return c.slug !== "other" && (t.includes(name) || name.includes(t));
    })
  );
}

type ShiftKey = "day" | "night" | "half";
const SHIFTS: {
  key: ShiftKey;
  enTitle: string;
  enTime: string;
  title: [string, string, string];
  time: [string, string, string];
  note: [string, string, string];
  icon: ReactNode;
}[] = [
  {
    key: "day",
    enTitle: "Standard Day Shift",
    enTime: "08:00 AM – 05:00 PM",
    title: [
      "Standard Day Shift",
      "सामान्य दिन की शिफ्ट",
      "सामान्य दिवसाची शिफ्ट",
    ],
    time: [
      "08:00 AM – 05:00 PM",
      "सुबह 08:00 – शाम 05:00",
      "सकाळी 08:00 – संध्याकाळी 05:00",
    ],
    note: [
      "9 hrs (includes 1 hr lunch)",
      "9 घंटे (1 घंटा भोजन अवकाश सहित)",
      "9 तास (1 तास जेवणाच्या सुट्टीसह)",
    ],
    icon: <FiSun />,
  },
  {
    key: "night",
    enTitle: "Night Shift",
    enTime: "08:00 PM – 04:00 AM",
    title: ["Night Shift", "रात्रि शिफ्ट", "रात्रीची शिफ्ट"],
    time: [
      "08:00 PM – 04:00 AM",
      "रात 08:00 – सुबह 04:00",
      "रात्री 08:00 – पहाटे 04:00",
    ],
    note: ["8 hrs night allowance", "8 घंटे रात्रि भत्ता", "8 तास रात्र भत्ता"],
    icon: <FiMoon />,
  },
  {
    key: "half",
    enTitle: "Half Day / Hourly",
    enTime: "4 Hours Flexible",
    title: [
      "Half Day / Hourly",
      "आधा दिन / प्रति घंटा",
      "अर्धा दिवस / तासानुसार",
    ],
    time: ["4 Hours Flexible", "4 घंटे लचीला समय", "4 तास लवचिक वेळ"],
    note: ["Short turnaround", "कम समय का काम", "कमी वेळेचे काम"],
    icon: <FiClock />,
  },
];

type DateMode = "today" | "tomorrow" | "custom";
const DATES: {
  key: DateMode;
  title: [string, string, string];
  sub: [string, string, string];
}[] = [
  {
    key: "today",
    title: ["Today", "आज", "आज"],
    sub: ["Immediate Start", "तुरंत शुरू", "लगेच सुरू"],
  },
  {
    key: "tomorrow",
    title: ["Tomorrow", "कल", "उद्या"],
    sub: ["Morning 08:00 AM", "सुबह 08:00 बजे", "सकाळी 08:00 वाजता"],
  },
  {
    key: "custom",
    title: ["Custom Date", "अन्य तारीख", "इतर तारीख"],
    sub: ["Multi-day booking", "कई दिनों की बुकिंग", "अनेक दिवसांची बुकिंग"],
  },
];

const JOB_TYPES: { value: JobType; label: [string, string, string] }[] = [
  { value: "one_day", label: ["One day", "एक दिन", "एक दिवस"] },
  { value: "multi_day", label: ["Multi-day", "कई दिन", "अनेक दिवस"] },
  { value: "part_time", label: ["Part time", "पार्ट टाइम", "पार्ट टाइम"] },
  { value: "full_time", label: ["Full time", "फुल टाइम", "फुल टाइम"] },
  {
    value: "contract",
    label: ["Contract", "अनुबंध (कॉन्ट्रैक्ट)", "करार (कॉन्ट्रॅक्ट)"],
  },
];

const PAY_UNITS: {
  value: "hour" | "day" | "week" | "month";
  label: [string, string, string];
  short: [string, string, string];
}[] = [
  {
    value: "hour",
    label: ["Hourly", "प्रति घंटा", "तासानुसार"],
    short: ["Hour", "घंटा", "तास"],
  },
  {
    value: "day",
    label: ["Daily", "दैनिक", "दैनिक"],
    short: ["Day", "दिन", "दिवस"],
  },
  {
    value: "week",
    label: ["Weekly", "साप्ताहिक", "साप्ताहिक"],
    short: ["Week", "सप्ताह", "आठवडा"],
  },
  {
    value: "month",
    label: ["Monthly", "मासिक", "मासिक"],
    short: ["Month", "महीना", "महिना"],
  },
];

const isoDay = (offset: number) => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

type FormErrors = Record<string, string>;

function FieldError({ message }: { message?: string }) {
  return message ? (
    <p role="alert" className="mt-1.5 text-[12px] font-medium text-red-600">
      {message}
    </p>
  ) : null;
}

const PERKS: { value: string; label: [string, string, string] }[] = [
  {
    value: "Free Lunch / Chai",
    label: ["Free Lunch / Chai", "मुफ्त खाना / चाय", "मोफत जेवण / चहा"],
  },
  {
    value: "Safety Helmets",
    label: ["Safety Helmets", "सुरक्षा हेलमेट", "सुरक्षा हेल्मेट"],
  },
  {
    value: "Travel Allowance",
    label: ["Travel Allowance", "यात्रा भत्ता", "प्रवास भत्ता"],
  },
  {
    value: "Filtered Water & Shade",
    label: [
      "Filtered Water & Shade",
      "पीने का पानी और छांव",
      "पिण्याचे पाणी आणि सावली",
    ],
  },
];

const SETTLEMENTS: { value: string; label: [string, string, string] }[] = [
  {
    value: "Cash",
    label: ["Cash at end of the day", "दिन के अंत में नकद", "दिवसाअखेरीस रोख"],
  },
  {
    value: "UPI",
    label: [
      "UPI / Bank transfer",
      "UPI / बैंक ट्रांसफर",
      "UPI / बँक ट्रान्सफर",
    ],
  },
  {
    value: "After Work",
    label: [
      "After work is completed",
      "काम पूरा होने के बाद",
      "काम पूर्ण झाल्यावर",
    ],
  },
];

const LABEL = "block text-[12px] font-medium text-slate-600 mb-1.5";
const INPUT =
  "w-full h-10 rounded-lg border border-slate-200 bg-white px-3 text-[13.5px] text-slate-900 placeholder:text-slate-400 outline-none focus:border-brand focus:ring-2 focus:ring-brand/15 transition-colors";

function SectionCard({
  n,
  title,
  subtitle,
  badge,
  children,
}: {
  n: number;
  title: string;
  subtitle: string;
  badge?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="hm-glass rounded-2xl p-5 sm:p-6">
      <div className="flex items-start justify-between gap-3 pb-4 mb-5 border-b border-slate-200/60">
        <div className="flex items-start gap-3">
          <span className="w-7 h-7 shrink-0 rounded-lg bg-brand-light text-brand font-semibold text-[13px] flex items-center justify-center mt-0.5 shadow-sm">
            {n}
          </span>
          <div>
            <h2 className="m-0 text-[15.5px] font-semibold text-slate-900 leading-snug">
              {title}
            </h2>
            <p className="m-0 text-[13px] text-slate-500 mt-0.5">{subtitle}</p>
          </div>
        </div>
        {badge}
      </div>
      {children}
    </section>
  );
}

function Tile({
  active,
  onClick,
  children,
  className = "",
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-lg border text-left cursor-pointer transition-colors ${
        active
          ? "border-brand bg-brand-light/60 ring-1 ring-brand/25"
          : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/50"
      } ${className}`}
    >
      {children}
    </button>
  );
}

function Check({
  checked,
  onChange,
  children,
  className = "",
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  children: ReactNode;
  className?: string;
}) {
  return (
    <label
      className={`flex items-center gap-2.5 cursor-pointer text-[13px] text-slate-700 ${className}`}
    >
      <span
        className={`w-[17px] h-[17px] shrink-0 rounded flex items-center justify-center border transition-colors ${checked ? "bg-brand border-brand text-white" : "bg-white border-slate-300"}`}
      >
        {checked && <FiCheck size={11} strokeWidth={3} />}
      </span>
      <input
        type="checkbox"
        className="sr-only"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      {children}
    </label>
  );
}

const fmt = (n: number) =>
  `₹${n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export default function PostJobs({ jobId }: { jobId?: string } = {}) {
  const router = useRouter();
  const { employer } = useAuth();
  const {
    subscriptionSummary,
    subscriptionLoading,
    subscriptionError,
    refreshSubscription,
  } = useEmployerData();
  const { L: T, language } = useL();
  // Job categories come from Admin Settings (active ones only); the server enforces the same list.
  const {
    ready: categoriesReady,
    jobCategories,
    refresh: refreshCategories,
  } = usePlatformSettings();
  const isEdit = Boolean(jobId);

  // An existing job keeps the trade it was posted with until its category is changed.
  const [savedTrade, setSavedTrade] = useState<{
    label: string;
    category: string;
  } | null>(null);
  // Trade named by a shortcut link or the assistant, waiting to be matched to a category.
  const [tradeHint, setTradeHint] = useState("");
  const [jobSearch, setJobSearch] = useState("");
  const [workerGroup, setWorkerGroup] = useState(""); // "" shows every group
  const lastAutoTitle = useRef("");
  const [jobTitle, setJobTitle] = useState("");
  const [workers, setWorkers] = useState(1);
  const [company, setCompany] = useState("");

  const [location, setLocation] = useState("");
  const [suggestions, setSuggestions] = useState<LocationSuggestion[]>([]);
  const [searching, setSearching] = useState(false);
  const searchSeq = useRef(0);
  const [showDropdown, setShowDropdown] = useState(false);
  const [pinPos, setPinPos] = useState<LatLng | null>(null);
  const [mapCenter, setMapCenter] = useState<[number, number]>(DEFAULT_CENTER);
  const [satellite, setSatellite] = useState(false);
  const [detecting, setDetecting] = useState(false);
  const [searchNotice, setSearchNotice] = useState("");
  const [locationNotice, setLocationNotice] = useState("");
  const [pinConfirmed, setPinConfirmed] = useState(false);
  const [tileErrors, setTileErrors] = useState(0);
  const [gateNote, setGateNote] = useState("");
  const [phone, setPhone] = useState("");

  const [dateMode, setDateMode] = useState<DateMode>("today");
  const [customDate, setCustomDate] = useState("");
  const [shift, setShift] = useState<ShiftKey>("day");
  const [overtime, setOvertime] = useState(false);
  const [otRate, setOtRate] = useState("120");

  const [wage, setWage] = useState("");
  const [settlement, setSettlement] = useState("Cash");
  const [perks, setPerks] = useState<string[]>([]);

  const [urgent, setUrgent] = useState(false);
  const [note, setNote] = useState("");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [limitReached, setLimitReached] = useState(false);
  const [posted, setPosted] = useState(false);
  const [errors, setErrors] = useState<FormErrors>({});

  const [category, setCategory] = useState("");

  const defaultedCategory = useRef(false);
  const selected = findCategory(jobCategories, category);
  const trade =
    savedTrade && sameName(savedTrade.category, category)
      ? savedTrade.label
      : (selected?.name ?? category);

  // Pick up categories the Admin has changed since the app loaded.
  useEffect(() => {
    void refreshCategories();
  }, [refreshCategories]);

  useEffect(() => {
    if (!categoriesReady) return;
    const hinted = tradeHint
      ? matchCategory(jobCategories, tradeHint)
      : undefined;
    if (tradeHint && jobCategories.length) setTradeHint("");
    if (hinted) {
      defaultedCategory.current = true;
      setCategory(hinted.name);
      return;
    }
    if (isEdit) return; // editing keeps the job's own category
    if (category) {
      // Switched off or removed by the Admin while this form was open: ask again.
      if (!findCategory(jobCategories, category)) setCategory("");
    } else if (!defaultedCategory.current && jobCategories.length) {
      defaultedCategory.current = true;
      setCategory(jobCategories[0].name);
    }
  }, [isEdit, categoriesReady, jobCategories, category, tradeHint]);

  const [extraSkills, setExtraSkills] = useState("");
  const [experience, setExperience] = useState("");
  const [summary, setSummary] = useState("");

  // Payment
  const [salaryUnit, setSalaryUnit] = useState<
    "hour" | "day" | "week" | "month"
  >("day");
  const [paymentDetails, setPaymentDetails] = useState("");

  // Work
  const [jobType, setJobType] = useState<JobType>("one_day");
  const [duration, setDuration] = useState("");

  // Location
  const [city, setCity] = useState("");
  const [stateName, setStateName] = useState("");
  const [postalCode, setPostalCode] = useState("");

  // Edit mode
  const [original, setOriginal] = useState<EmployerJobDetail | null>(null);
  const [loadingJob, setLoadingJob] = useState(isEdit);
  const [loadError, setLoadError] = useState("");
  const [touched, setTouched] = useState<Set<string>>(new Set());
  const touch = (name: string) => setTouched((t) => new Set(t).add(name));
  const heldWorkers = original?.filledPositions ?? 0;
  const locked = heldWorkers > 0;
  const legacyDescription = original !== null && original.summary === undefined;

  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (employer?.companyName)
      setCompany((c) => c || employer.companyName || "");
  }, [employer?.companyName]);

  useEffect(() => {
    const handlePrefill = (e: Event) => {
      const detail = (e as CustomEvent<any>).detail;
      if (!detail) return;
      if (detail.category || detail.trade) {
        const val = detail.category || detail.trade;
        setTradeHint(String(val));
        setJobTitle((t) => t || `${val} required`);
      }
      if (detail.vacancies) setWorkers(Number(detail.vacancies));
      if (detail.dailyWage || detail.wage)
        setWage(String(detail.dailyWage || detail.wage));
      if (detail.location) setLocation(detail.location);
      if (detail.jobTitle) setJobTitle(detail.jobTitle);
    };
    window.addEventListener("hiremate:prefill-job", handlePrefill);
    return () =>
      window.removeEventListener("hiremate:prefill-job", handlePrefill);
  }, []);

  useEffect(() => {
    const skill = new URLSearchParams(window.location.search).get("skill");
    if (!skill) return;
    setJobTitle((t) => t || skill);
    setTradeHint(skill);
  }, []);

  const pickJob = (label: string) => {
    setCategory(label);
    const displayLabel = localizedCategory(label, language);
    if (!jobTitle.trim() || jobTitle === lastAutoTitle.current) {
      setJobTitle(displayLabel);
      lastAutoTitle.current = displayLabel;
    }
  };

  const q = jobSearch.trim().toLowerCase();
  const workerGroups = groupWorkers(jobCategories);
  // A search looks through every group, so a trade is never hidden by the chosen chip.
  const activeGroup =
    !q && workerGroups.some((g) => g.name === workerGroup) ? workerGroup : "";
  const visibleGroups = q
    ? groupWorkers(
        jobCategories.filter(
          (c) =>
            c.name.toLowerCase().includes(q) ||
            localizedCategory(c.name, language).toLowerCase().includes(q),
        ),
      )
    : workerGroups.filter((g) => !activeGroup || g.name === activeGroup);

  const wageNum = Number(wage) || 0;
  const total = workers * wageNum;
  const shiftInfo = SHIFTS.find((s) => s.key === shift)!;

  const fillFrom = (j: EmployerJobDetail) => {
    const parts = (j.skills?.en || "")
      .split(",")
      .map((x) => x.trim())
      .filter(Boolean);
    const main = parts[0] || "";
    const savedCategory = (typeof j.category === "string" && j.category) || "";
    setSavedTrade(main ? { label: main, category: savedCategory } : null);
    setExtraSkills(parts.slice(1).join(", "));
    setCategory(savedCategory);
    setJobTitle(j.jobTitle?.en || "");
    setCompany(j.companyName || "");
    setWorkers(j.vacancies);
    setExperience(j.experience || "");
    setSummary(j.summary !== undefined ? j.summary : j.description?.en || "");
    setWage(String(j.salary ?? ""));
    setSalaryUnit(j.salaryUnit || "day");
    setSettlement(j.paymentMethod || "Cash");
    setPaymentDetails(j.paymentDetails || "");
    setPerks(j.perkItems || []);
    setJobType(j.jobType || "one_day");
    if (j.startDate) {
      setDateMode("custom");
      setCustomDate(j.startDate.slice(0, 10));
    } else {
      setDateMode("custom");
      setCustomDate("");
    }
    setShift(j.shift || "day");
    setOvertime((j.overtimeRate ?? 0) > 0);
    setOtRate(j.overtimeRate ? String(j.overtimeRate) : "120");
    setDuration(j.duration || "");
    setNote(j.workInstructions || "");
    setUrgent(Boolean(j.isUrgent));
    setLocation(j.location?.en || "");
    if (typeof j.latitude === "number" && typeof j.longitude === "number") {
      setPinPos({ lat: j.latitude, lng: j.longitude });
      setPinConfirmed(true);
      setMapCenter([j.latitude, j.longitude]);
    }
    setCity(j.city || "");
    setStateName(j.state || "");
    setPostalCode(j.postalCode || "");
    setGateNote(j.gateNote || "");
    setPhone((j.contactInfo || "").replace(/\D/g, "").slice(-10));
  };

  useEffect(() => {
    if (!jobId) return;
    let alive = true;
    getMyJob(jobId)
      .then((j) => {
        if (!alive) return;
        setOriginal(j);
        fillFrom(j);
      })
      .catch((err) => {
        if (alive)
          setLoadError(
            err instanceof ApiError && err.status !== 500
              ? err.message
              : T(
                  "Could not load this job. Please try again.",
                  "यह नौकरी लोड नहीं हो सकी। कृपया फिर से कोशिश करें।",
                  "ही नोकरी लोड करता आली नाही. कृपया पुन्हा प्रयत्न करा.",
                ),
          );
      })
      .finally(() => alive && setLoadingJob(false));
    return () => {
      alive = false;
    };
  }, [jobId]);

  const onLocationInput = (value: string) => {
    setLocation(value);
    setShowDropdown(true);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    setSearchNotice("");
    if (value.trim().length < 3) {
      setSuggestions([]);
      return;
    }
    debounceRef.current = setTimeout(async () => {
      const requestId = ++searchSeq.current;
      setSearching(true);
      try {
        const res = await searchLocations(
          value.trim(),
          pinPos ?? { lat: mapCenter[0], lng: mapCenter[1] },
        );
        if (requestId !== searchSeq.current) return;
        setSuggestions(res);
        if (!res.length)
          setSearchNotice(
            T(
              "No place found for that search. Try a nearby landmark or tap the map to drop the pin.",
              "इस खोज के लिए कोई स्थान नहीं मिला। पास का लैंडमार्क लिखें या नक्शे पर टैप करके पिन लगाएं।",
              "या शोधासाठी कोणतेही ठिकाण सापडले नाही. जवळची खूण टाका किंवा नकाशावर टॅप करून पिन लावा.",
            ),
          );
      } catch (err) {
        if (requestId !== searchSeq.current) return;
        setSuggestions([]);
        setSearchNotice(
          err instanceof ApiError && err.message
            ? `${err.message} ${T("You can still tap the map to drop the pin.", "आप फिर भी नक्शे पर टैप करके पिन लगा सकते हैं।", "तुम्ही तरीही नकाशावर टॅप करून पिन लावू शकता.")}`
            : T(
                "Address search is not reachable. Check your internet connection, or tap the map to drop the pin.",
                "पता खोज उपलब्ध नहीं है। इंटरनेट जांचें या नक्शे पर टैप करके पिन लगाएं।",
                "पत्ता शोध उपलब्ध नाही. इंटरनेट तपासा किंवा नकाशावर टॅप करून पिन लावा.",
              ),
        );
      } finally {
        if (requestId === searchSeq.current) {
          setSearching(false);
          setShowDropdown(true);
        }
      }
    }, 300);
  };

  const selectSuggestion = (item: LocationSuggestion) => {
    setLocation(item.label);
    setSuggestions([]);
    setShowDropdown(false);
    setPinPos({ lat: item.lat, lng: item.lng });
    setMapCenter([item.lat, item.lng]);
    setPinConfirmed(false);
    setLocationNotice("");
    if (item.city) setCity(item.city);
    if (item.state) setStateName(item.state);
    if (item.postalCode) setPostalCode(item.postalCode);
    // Backfill missing city/state/postal code cleanly from reverse geocode
    if (!item.city || !item.state || !item.postalCode) {
      void reverseGeocode(item.lat, item.lng).then((rev) => {
        if (!rev) return;
        if (!item.city && rev.city) setCity(rev.city);
        if (!item.state && rev.state) setStateName(rev.state);
        if (!item.postalCode && rev.postalCode) setPostalCode(rev.postalCode);
      });
    }
  };

  const movePin = async (lat: number, lng: number) => {
    if (locked) return;
    setPinPos({ lat, lng });
    setPinConfirmed(false);
    setLocationNotice("");
    const place = await reverseGeocode(lat, lng);
    if (place) {
      setLocation(place.label);
      if (place.city) setCity(place.city);
      if (place.state) setStateName(place.state);
      if (place.postalCode) setPostalCode(place.postalCode);
    } else
      setLocationNotice(
        T(
          "We could not find an address for this spot. The pin is still valid; type the site address yourself.",
          "इस स्थान का पता नहीं मिल सका। पिन मान्य है; कृपया साइट का पता स्वयं लिखें।",
          "या ठिकाणाचा पत्ता सापडला नाही. पिन वैध आहे; कृपया कामाच्या ठिकाणाचा पत्ता स्वतः टाइप करा.",
        ),
      );
  };

  const detectGps = () => {
    if (!navigator.geolocation) {
      setError(
        T(
          "Geolocation is not supported on this device.",
          "इस डिवाइस पर लोकेशन सेवा समर्थित नहीं है।",
          "या डिव्हाइसवर लोकेशन सेवा उपलब्ध नाही.",
        ),
      );
      return;
    }
    setDetecting(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const { latitude: lat, longitude: lng } = pos.coords;
        setMapCenter([lat, lng]);
        setSuggestions([]);
        await movePin(lat, lng);
        setDetecting(false);
      },
      (err) => {
        setDetecting(false);
        setError(
          err.code === err.PERMISSION_DENIED
            ? T(
                "Location permission is blocked. Allow it in your browser settings, or search the address / tap the map instead.",
                "लोकेशन अनुमति बंद है। ब्राउज़र सेटिंग में अनुमति दें, या पता खोजें / नक्शे पर टैप करें।",
                "लोकेशन परवानगी बंद आहे. ब्राउझर सेटिंग्जमध्ये परवानगी द्या, किंवा पत्ता शोधा / नकाशावर टॅप करा.",
              )
            : T(
                "Could not read your current position. Turn on GPS, or search the address / tap the map instead.",
                "आपकी वर्तमान लोकेशन नहीं मिल सकी। GPS चालू करें, या पता खोजें / नक्शे पर टैप करें।",
                "सध्याचे ठिकाण वाचता आले नाही. GPS चालू करा, किंवा पत्ता शोधा / नकाशावर टॅप करा.",
              ),
        );
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 10000 },
    );
  };

  const validate = (): FormErrors => {
    const e: FormErrors = {};
    const digits = phone.replace(/\D/g, "");
    if (!jobTitle.trim())
      e.jobTitle = T(
        "Please enter a job title.",
        "कृपया नौकरी का शीर्षक लिखें।",
        "कृपया नोकरीचे शीर्षक लिहा.",
      );
    else if (jobTitle.trim().length > 150)
      e.jobTitle = T(
        "Job title must be 150 characters or fewer.",
        "नौकरी का शीर्षक 150 अक्षरों से कम होना चाहिए।",
        "नोकरीचे शीर्षक 150 अक्षरांपेक्षा कमी असावे.",
      );
    if (!isEdit && !selected)
      e.category = jobCategories.length
        ? T(
            "Please select a job category.",
            "कृपया नौकरी की श्रेणी चुनें।",
            "कृपया नोकरीचा प्रकार निवडा.",
          )
        : T(
            "No job categories are available right now. Please try again later.",
            "अभी कोई नौकरी श्रेणी उपलब्ध नहीं है। कृपया बाद में प्रयास करें।",
            "सध्या कोणतीही नोकरी श्रेणी उपलब्ध नाही. कृपया नंतर प्रयत्न करा.",
          );
    if (!company.trim())
      e.companyName = T(
        "Please enter the hiring entity / contractor name.",
        "कृपया कंपनी या ठेकेदार का नाम लिखें।",
        "कृपया कंपनी किंवा कंत्राटदाराचे नाव लिहा.",
      );
    if (workers < 1 || workers > 500)
      e.vacancies = T(
        "Workers required must be between 1 and 500.",
        "आवश्यक कामगारों की संख्या 1 से 500 के बीच होनी चाहिए।",
        "आवश्यक कामगारांची संख्या 1 ते 500 दरम्यान असावी.",
      );
    else if (workers < heldWorkers)
      e.vacancies = T(
        `${heldWorkers} worker${heldWorkers > 1 ? "s are" : " is"} already accepted or confirmed, so this cannot be lower than ${heldWorkers}.`,
        `${heldWorkers} कामगार पहले से स्वीकृत या कन्फर्म हैं, इसलिए संख्या ${heldWorkers} से कम नहीं हो सकती।`,
        `${heldWorkers} कामगार आधीच स्वीकारले किंवा निश्चित केले आहेत, त्यामुळे ही संख्या ${heldWorkers} पेक्षा कमी ठेवता येणार नाही.`,
      );
    if (!location.trim() || !pinPos)
      e.location = T(
        "Please search the site address or tap the map to pin the exact gate location.",
        "कृपया साइट का पता खोजें या नक्शे पर टैप करके सही गेट स्थान पिन करें।",
        "कृपया कामाच्या ठिकाणाचा पत्ता शोधा किंवा नकाशावर टॅप करून अचूक गेट ठिकाण पिन करा.",
      );
    else if (!pinConfirmed)
      e.location = T(
        "Please press “Confirm location” under the map to confirm the pin.",
        "कृपया पिन की पुष्टि करने के लिए नक्शे के नीचे “स्थान कन्फर्म करें” दबाएं।",
        "कृपया पिन निश्चित करण्यासाठी नकाशाखालील “ठिकाण निश्चित करा” बटण दाबा.",
      );
    if (postalCode.trim() && !/^\d{6}$/.test(postalCode.trim()))
      e.postalCode = T(
        "Postal code must be 6 digits.",
        "पिन कोड 6 अंकों का होना चाहिए।",
        "पिन कोड 6 अंकी असावा.",
      );
    if (digits.length !== 10)
      e.contactInfo = T(
        "Enter a valid 10-digit on-site contact number.",
        "साइट का मान्य 10-अंकीय संपर्क नंबर दर्ज करें।",
        "साइटवरील वैध 10-अंकी संपर्क क्रमांक टाका.",
      );
    if (dateMode === "custom" && !customDate && !isEdit)
      e.startDate = T(
        "Please choose the work date.",
        "कृपया काम की तारीख चुनें।",
        "कृपया कामाची तारीख निवडा.",
      );
    if (
      !isEdit &&
      dateMode === "custom" &&
      customDate &&
      customDate < isoDay(0)
    )
      e.startDate = T(
        "Work date cannot be in the past.",
        "काम की तारीख बीती हुई नहीं हो सकती।",
        "कामाची तारीख मागील असू शकत नाही.",
      );
    if (wageNum <= 0)
      e.salary = T(
        "Please enter the pay amount per worker.",
        "कृपया प्रति कामगार वेतन राशि दर्ज करें।",
        "कृपया प्रति कामगार वेतन रक्कम टाका.",
      );
    if (summary.length > 3000)
      e.summary = T(
        "Job description must be 3000 characters or fewer.",
        "नौकरी का विवरण 3000 अक्षरों से कम होना चाहिए।",
        "नोकरीचे वर्णन 3000 अक्षरांपेक्षा कमी असावे.",
      );
    if (note.length > 1500)
      e.workInstructions = T(
        "Work instructions must be 1500 characters or fewer.",
        "काम के निर्देश 1500 अक्षरों से कम होने चाहिए।",
        "कामाच्या सूचना 1500 अक्षरांपेक्षा कमी असाव्यात.",
      );
    return e;
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (employer && !isClientAccountVerified(employer, "employer")) {
      publishVerificationGate(noticeFromSessionUser(employer, "employer"));
      return;
    }
    setError("");
    setLimitReached(false);
    setPosted(false);
    const found = validate();
    setErrors(found);
    const first = Object.keys(found)[0];
    if (first) {
      setError(found[first]);
      document
        .getElementById(`field-${first}`)
        ?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }

    const digits = phone.replace(/\D/g, "");
    const startDate =
      dateMode === "today"
        ? isoDay(0)
        : dateMode === "tomorrow"
          ? isoDay(1)
          : customDate;
    const payload: NewJobPayload = {
      jobTitle: jobTitle.trim(),
      companyName: company.trim(),
      location: location.trim(),
      latitude: pinPos?.lat,
      longitude: pinPos?.lng,
      salary: wageNum,
      salaryUnit,
      skills: [trade, extraSkills.trim()].filter(Boolean).join(", "),
      category,
      experience: experience.trim(),
      paymentMethod: settlement,
      paymentDetails: paymentDetails.trim(),
      duration: duration.trim(),
      workInstructions: note.trim(),
      gateNote: gateNote.trim(),
      perkItems: perks,
      overtimeRate: overtime ? Number(otRate) || 0 : 0,
      city: city.trim(),
      state: stateName.trim(),
      postalCode: postalCode.trim(),
      isUrgent: urgent,
      vacancies: workers,
      ...(!isEdit || startDate ? { startDate: startDate || undefined } : {}),
      ...(!isEdit || original?.jobType || touched.has("jobType")
        ? { jobType }
        : {}),
      ...(!isEdit || original?.shift || touched.has("shift")
        ? { shift, workSchedule: `${shiftInfo.enTitle} (${shiftInfo.enTime})` }
        : {}),
      ...(legacyDescription
        ? { description: summary.trim() }
        : { summary: summary.trim() }),
    };
    const originalDigits = (original?.contactInfo || "")
      .replace(/\D/g, "")
      .slice(-10);
    if (!isEdit || digits !== originalDigits)
      payload.contactInfo = `+91${digits}`;

    setLoading(true);
    try {
      if (jobId) setOriginal(await updateJob(jobId, payload));
      else {
        await postJob(payload);
        void refreshSubscription({ force: true });
      }
      setPosted(true);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      console.error(err);
      if (err instanceof ApiError && err.fieldErrors)
        setErrors(err.fieldErrors);
      setLimitReached(
        err instanceof ApiError &&
          (err.code === "JOB_LIMIT_REACHED" ||
            err.code === "SUBSCRIPTION_SUSPENDED"),
      );
      setError(
        err instanceof ApiError && err.message
          ? err.message
          : isEdit
            ? T(
                "Failed to save the job. Please try again.",
                "नौकरी सहेजी नहीं जा सकी। कृपया फिर से कोशिश करें।",
                "नोकरी जतन करता आली नाही. कृपया पुन्हा प्रयत्न करा.",
              )
            : T(
                "Failed to post job. Make sure you are logged in.",
                "नौकरी पोस्ट नहीं हो सकी। कृपया जांचें कि आप लॉग इन हैं।",
                "नोकरी पोस्ट करता आली नाही. कृपया तुम्ही लॉग इन आहात का ते तपासा.",
              ),
      );
    } finally {
      setLoading(false);
    }
  };

  const subGateRedirected = useRef(false);
  const sub = subscriptionSummary?.subscription;
  const subExpired =
    !isEdit &&
    Boolean(
      sub &&
        (sub.status === "expired" ||
          (sub.remainingJobAllowance <= 0 &&
            subscriptionSummary?.notifications.some(
              (n) => n.type === "expired",
            ))),
    );
  const subBlocked =
    !isEdit &&
    Boolean(
      sub &&
        (sub.status === "expired" ||
          sub.status === "suspended" ||
          sub.remainingJobAllowance <= 0),
    );

  useEffect(() => {
    if (isEdit || !subBlocked || subGateRedirected.current) return;
    subGateRedirected.current = true;
    const reason = subExpired ? "expired" : "limit_reached";
    toast(
      subExpired
        ? "Your subscription has expired. Please renew or upgrade your plan to post jobs."
        : "You've reached your active job posting limit on your current plan. Upgrade your subscription to post more jobs.",
      "error",
    );
    router.replace(`/employer-pricing?reason=${reason}`);
  }, [isEdit, subBlocked, subExpired, router]);

  if (!isEdit && subscriptionLoading && !subscriptionSummary) {
    return (
      <EmployerShell>
        <div className="max-w-[720px] mx-auto px-4 py-14 text-center font-app">
          <div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-slate-300 border-t-brand" />
          <p role="status" className="mt-3 text-[14px] text-slate-500">
            {T(
              "Checking your subscription allowance…",
              "आपकी सदस्यता सीमा जांची जा रही है…",
              "तुमची सदस्यता मर्यादा तपासत आहे…",
            )}
          </p>
        </div>
      </EmployerShell>
    );
  }

  if (!isEdit && subscriptionError && !subscriptionSummary) {
    return (
      <EmployerShell>
        <div className="max-w-[720px] mx-auto px-4 py-12 text-center font-app">
          <div
            role="alert"
            className="rounded-2xl border border-red-200 bg-red-50 p-6 text-[14px] text-red-800"
          >
            <p className="m-0 font-semibold">{subscriptionError}</p>
            <p className="mt-1 text-[13px] text-red-700">
              {T(
                "We could not verify your active job allowance. Please retry.",
                "हम आपकी सक्रिय नौकरी सीमा की पुष्टि नहीं कर सके। कृपया पुनः प्रयास करें।",
                "आम्ही तुमची सक्रिय नोकरी मर्यादा तपासू शकलो नाही. कृपया पुन्हा प्रयत्न करा.",
              )}
            </p>
            <div className="mt-4 flex justify-center gap-3">
              <button
                type="button"
                onClick={() => void refreshSubscription({ force: true })}
                className="rounded-xl bg-red-700 px-4 py-2 text-[13px] font-semibold text-white hover:bg-red-800"
              >
                {T("Retry", "पुनः प्रयास करें", "पुन्हा प्रयत्न करा")}
              </button>
              <Link
                href="/employer-dashboard"
                className="rounded-xl border border-red-300 bg-white px-4 py-2 text-[13px] font-semibold text-red-800 no-underline hover:bg-red-50"
              >
                {T("Back to Dashboard", "डैशबोर्ड पर वापस", "डॅशबोर्डवर परत")}
              </Link>
            </div>
          </div>
        </div>
      </EmployerShell>
    );
  }

  if (!isEdit && subBlocked) {
    return (
      <EmployerShell>
        <div className="max-w-[720px] mx-auto px-4 py-14 text-center font-app">
          <p role="status" className="text-[14px] text-slate-500">
            {T(
              "Redirecting to Employer Plans…",
              "नियोक्ता प्लान पर भेजा जा रहा है…",
              "नियोक्ता प्लॅन्सवर पाठवत आहे…",
            )}
          </p>
        </div>
      </EmployerShell>
    );
  }

  if (
    isEdit &&
    (loadingJob || loadError || (original && !original.actions.canEdit))
  ) {
    return (
      <EmployerShell>
        <div className="max-w-[720px] mx-auto px-4 py-12 text-center font-app">
          {loadingJob ? (
            <p role="status" className="text-[14px] text-slate-500">
              {T("Loading job…", "नौकरी लोड हो रही है…", "नोकरी लोड होत आहे…")}
            </p>
          ) : (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 p-6 text-[14px] text-red-800"
            >
              {loadError ||
                T(
                  "A completed job cannot be edited.",
                  "पूरी हो चुकी नौकरी संपादित नहीं की जा सकती।",
                  "पूर्ण झालेली नोकरी संपादित करता येत नाही.",
                )}
              <div className="mt-4">
                <Link
                  href="/employer-jobs"
                  className="font-semibold text-red-700 underline"
                >
                  {T(
                    "Back to My Jobs",
                    "मेरी नौकरियों पर वापस जाएं",
                    "माझ्या नोकऱ्यांवर परत जा",
                  )}
                </Link>
              </div>
            </div>
          )}
        </div>
      </EmployerShell>
    );
  }

  const fe = (name: string) => (errors[name] ? " !border-red-400" : "");

  return (
    <EmployerShell>
      <div className="flex flex-col text-slate-900">
        <div>
          <div className="max-w-[1200px] mx-auto px-4 sm:px-6 pt-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h1 className="m-0 text-[20px] sm:text-[22px] font-semibold tracking-tight text-slate-900 leading-snug">
                  {isEdit
                    ? T("Edit Job", "नौकरी संपादित करें", "नोकरी संपादित करा")
                    : T(
                        "Post a Job & Request Workers",
                        "नौकरी पोस्ट करें और कामगार बुलाएं",
                        "नोकरी पोस्ट करा आणि कामगार बोलवा",
                      )}
                </h1>
              </div>
              <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-1 text-[13px] font-medium">
                <button
                  type="button"
                  onClick={() => setUrgent(false)}
                  className={`rounded-md px-3 py-1.5 cursor-pointer transition-colors ${!urgent ? "bg-white border border-slate-200/80 text-slate-900 font-semibold" : "text-slate-500 hover:text-slate-800"}`}
                >
                  {T(
                    "Standard Posting",
                    "सामान्य पोस्टिंग",
                    "सामान्य पोस्टिंग",
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setUrgent(true)}
                  className={`rounded-md px-3 py-1.5 cursor-pointer flex items-center gap-1.5 transition-colors ${urgent ? "bg-white border border-amber-200 text-amber-700 font-semibold" : "text-slate-500 hover:text-slate-800"}`}
                >
                  <FiZap className="text-amber-500" />{" "}
                  {T("Urgent Dispatch", "तत्काल आवश्यकता", "तातडीची गरज")}
                </button>
              </div>
            </div>
          </div>
        </div>

        <form
          onSubmit={handleSubmit}
          className="flex-1 w-full max-w-[1200px] mx-auto px-4 sm:px-6 py-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px] items-start"
        >
          <div className="flex flex-col gap-5 min-w-0">
            {/* 1 · Role & requirements */}
            <SectionCard
              n={1}
              title={T(
                "Basic Information",
                "बुनियादी जानकारी",
                "मूलभूत माहिती",
              )}
              subtitle={T(
                "What kind of work is it and who do you need?",
                "किस तरह का काम है और आपको कैसे कामगार चाहिए?",
                "कोणत्या प्रकारचे काम आहे आणि तुम्हाला कोणते कामगार हवे आहेत?",
              )}
              badge={
                <span className="text-[11.5px] font-medium text-brand bg-brand-light rounded-md px-2 py-0.5">
                  {T("Required", "आवश्यक", "आवश्यक")}
                </span>
              }
            >
              <fieldset disabled={locked} className="contents">
                <span className={LABEL}>
                  {T(
                    "Select worker trade / category",
                    "कामगार का काम / श्रेणी चुनें",
                    "कामगाराचे काम / श्रेणी निवडा",
                  )}
                </span>

                {/* Search all jobs */}
                <div className="relative mb-3">
                  <FiSearch className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    value={jobSearch}
                    onChange={(e) => setJobSearch(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") e.preventDefault();
                    }}
                    placeholder={T(
                      "Search all jobs…",
                      "सभी काम खोजें…",
                      "सर्व कामे शोधा…",
                    )}
                    className={`${INPUT} pl-10`}
                    aria-label={T("Search jobs", "काम खोजें", "कामे शोधा")}
                  />
                </div>

                {workerGroups.length > 1 && (
                  <div
                    className="flex flex-wrap gap-2 mb-3"
                    role="group"
                    aria-label={T(
                      "Worker categories",
                      "कामगार श्रेणियां",
                      "कामगार श्रेणी",
                    )}
                  >
                    {[{ name: "", items: jobCategories }, ...workerGroups].map(
                      (g) => {
                        const on = activeGroup === g.name;
                        return (
                          <button
                            key={g.name || "all"}
                            type="button"
                            aria-pressed={on}
                            onClick={() => {
                              setWorkerGroup(g.name);
                              setJobSearch("");
                            }}
                            className={`rounded-full border px-3 py-1.5 text-[12.5px] font-medium transition-colors ${
                              on
                                ? "border-brand bg-brand-light text-brand"
                                : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"
                            }`}
                          >
                            {g.name
                              ? localizedCategoryGroup(g.name, language)
                              : T("All", "सभी", "सर्व")}{" "}
                            <span className="opacity-60">{g.items.length}</span>
                          </button>
                        );
                      },
                    )}
                  </div>
                )}

                <div className="mb-3 max-h-[300px] overflow-y-auto pr-1 space-y-4">
                  {visibleGroups.map((group) => (
                    <section
                      key={group.name}
                      aria-label={localizedCategoryGroup(group.name, language)}
                    >
                      <h4 className="mb-2 text-[12.5px] font-semibold text-slate-700">
                        {localizedCategoryGroup(group.name, language)}
                      </h4>
                      <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
                        {group.items.map((c) => {
                          const active = selected?.slug === c.slug;
                          return (
                            <Tile
                              key={c.slug}
                              active={active}
                              onClick={() => pickJob(c.name)}
                              className="relative min-h-[68px] flex flex-col items-center justify-center gap-1.5 px-2 py-2 text-center"
                            >
                              <span
                                className={`text-[17px] ${active ? "text-brand" : "text-slate-500"}`}
                              >
                                <FiBriefcase />
                              </span>
                              <span className="text-[12.5px] font-medium text-slate-800 leading-tight">
                                {localizedCategory(c.name, language)}
                              </span>
                            </Tile>
                          );
                        })}
                      </div>
                    </section>
                  ))}
                </div>

                {visibleGroups.length === 0 && (
                  <p className="text-[13px] text-slate-500 mb-3">
                    {!categoriesReady
                      ? T(
                          "Loading job categories…",
                          "नौकरी श्रेणियां लोड हो रही हैं…",
                          "नोकरी श्रेणी लोड होत आहेत…",
                        )
                      : jobCategories.length
                        ? T(
                            `No category matches "${jobSearch.trim()}".`,
                            `"${jobSearch.trim()}" से कोई श्रेणी नहीं मिली।`,
                            `"${jobSearch.trim()}" शी जुळणारी कोणतीही श्रेणी नाही.`,
                          )
                        : T(
                            "No job categories are available right now.",
                            "अभी कोई नौकरी श्रेणी उपलब्ध नहीं है।",
                            "सध्या कोणतीही नोकरी श्रेणी उपलब्ध नाही.",
                          )}
                  </p>
                )}

                <p className="text-[12.5px] text-slate-500 mb-6">
                  {T("Selected job:", "चुना गया काम:", "निवडलेले काम:")}{" "}
                  <b className="text-slate-900">
                    {trade ? localizedCategory(trade, language) : "—"}
                  </b>
                </p>
              </fieldset>

              <div className="mb-4" id="field-jobTitle">
                <label className={LABEL} htmlFor="jobTitle">
                  {T(
                    "Job title / primary task details *",
                    "नौकरी का शीर्षक / मुख्य काम का विवरण *",
                    "नोकरीचे शीर्षक / मुख्य कामाचा तपशील *",
                  )}
                </label>
                <div className="relative">
                  <input
                    id="jobTitle"
                    disabled={locked}
                    className={`${INPUT} pr-10${fe("jobTitle")} disabled:bg-slate-50 disabled:text-slate-500`}
                    value={jobTitle}
                    onChange={(e) => setJobTitle(e.target.value)}
                    placeholder={T(
                      "e.g. Site helpers for shuttering & concrete pouring",
                      "जैसे शटरिंग और कंक्रीट डालने के लिए साइट सहायक",
                      "उदा. शटरिंग आणि काँक्रीटच्या कामासाठी साइट मदतनीस",
                    )}
                    maxLength={150}
                  />
                  <FiEdit2 className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                </div>
                <FieldError message={errors.jobTitle} />
                <p className="mt-2 text-[12px] text-brand flex items-center gap-1.5">
                  <FiInfo />{" "}
                  {T(
                    "Add the specific task for faster acceptances.",
                    "तेज़ी से स्वीकृति पाने के लिए स्पष्ट काम लिखें।",
                    "लवकर अर्ज स्वीकारले जाण्यासाठी नेमके काम लिहा.",
                  )}
                </p>
              </div>

              <label className={LABEL} htmlFor="company">
                {T(
                  "Hiring entity / contractor name",
                  "कंपनी / ठेकेदार का नाम",
                  "कंपनी / कंत्राटदाराचे नाव",
                )}
              </label>
              <input
                id="company"
                className={`${INPUT}${fe("companyName")}`}
                value={company}
                onChange={(e) => setCompany(e.target.value)}
                placeholder={T(
                  "Company or contractor name",
                  "कंपनी या ठेकेदार का नाम",
                  "कंपनी किंवा कंत्राटदाराचे नाव",
                )}
              />
              <FieldError message={errors.companyName} />

              <div className="grid sm:grid-cols-2 gap-4 mt-4">
                <div id="field-category">
                  <label className={LABEL} htmlFor="category">
                    {T("Job category", "नौकरी की श्रेणी", "नोकरीची श्रेणी")}
                  </label>
                  <select
                    id="category"
                    disabled={locked}
                    value={selected?.name ?? category}
                    onChange={(e) => setCategory(e.target.value)}
                    className={`${INPUT} cursor-pointer disabled:bg-slate-50 disabled:text-slate-500`}
                  >
                    {category === "" && <option value="">—</option>}
                    {workerGroups.map((g) => (
                      <optgroup
                        key={g.name}
                        label={localizedCategoryGroup(g.name, language)}
                      >
                        {g.items.map((c) => (
                          <option key={c.slug} value={c.name}>
                            {localizedCategory(c.name, language)}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                    {/* A job keeps its category even if it was switched off after the job was posted. */}
                    {isEdit && category !== "" && !selected && (
                      <option value={category}>
                        {localizedCategory(category, language)} (
                        {T("current", "वर्तमान", "सध्याचे")})
                      </option>
                    )}
                  </select>
                  <FieldError message={errors.category} />
                </div>
                <div>
                  <label className={LABEL} htmlFor="extraSkills">
                    {T(
                      "Required skills (besides the selected trade)",
                      "आवश्यक कौशल (चुने गए काम के अलावा)",
                      "आवश्यक कौशल्ये (निवडलेल्या कामाव्यतिरिक्त)",
                    )}
                  </label>
                  <input
                    id="extraSkills"
                    className={INPUT}
                    value={extraSkills}
                    onChange={(e) => setExtraSkills(e.target.value)}
                    placeholder={T(
                      "e.g. Concrete mixing, reading drawings",
                      "जैसे कंक्रीट मिलाना, ड्राइंग पढ़ना",
                      "उदा. काँक्रीट मिक्सिंग, ड्रॉइंग वाचणे",
                    )}
                    maxLength={200}
                  />
                </div>
              </div>
              <div className="mt-4">
                <label className={LABEL} htmlFor="experience">
                  {T(
                    "Experience requirements",
                    "अनुभव की आवश्यकता",
                    "अनुभवाची आवश्यकता",
                  )}
                </label>
                <input
                  id="experience"
                  className={INPUT}
                  value={experience}
                  onChange={(e) => setExperience(e.target.value)}
                  placeholder={T(
                    "e.g. 1+ year on construction sites",
                    "जैसे निर्माण साइट पर 1+ वर्ष का अनुभव",
                    "उदा. बांधकाम साइटवर 1+ वर्षांचा अनुभव",
                  )}
                  maxLength={200}
                />
              </div>
              <div className="mt-4" id="field-summary">
                <label className={LABEL} htmlFor="summary">
                  {T("Job description", "नौकरी का विवरण", "नोकरीचे वर्णन")}
                </label>
                <textarea
                  id="summary"
                  value={summary}
                  onChange={(e) => setSummary(e.target.value)}
                  rows={3}
                  placeholder={T(
                    "Describe the work, the site and what workers should expect.",
                    "काम, कार्यस्थल और कामगारों से क्या अपेक्षा है, यह लिखें।",
                    "काम, कामाचे ठिकाण आणि कामगारांकडून काय अपेक्षित आहे ते लिहा.",
                  )}
                  className={`w-full rounded-lg border border-slate-200 p-3 text-[13.5px] placeholder:text-slate-400 outline-none resize-none focus:border-brand focus:ring-2 focus:ring-brand/15${fe("summary")}`}
                />
                <FieldError message={errors.summary} />
              </div>
            </SectionCard>

            <SectionCard
              n={2}
              title={T(
                "Payment Information",
                "वेतन और भुगतान जानकारी",
                "वेतन आणि पेमेंट माहिती",
              )}
              subtitle={T(
                "Clear pricing attracts more workers",
                "स्पष्ट वेतन से अधिक कामगार आवेदन करते हैं",
                "स्पष्ट वेतन दिल्यास अधिक कामगार अर्ज करतात",
              )}
            >
              <fieldset disabled={locked} className="contents">
                <div className="grid sm:grid-cols-3 gap-4 mb-5">
                  <div id="field-salary">
                    <label className={LABEL} htmlFor="wage">
                      {T(
                        "Pay amount per worker (₹) *",
                        "प्रति कामगार वेतन (₹) *",
                        "प्रति कामगार वेतन (₹) *",
                      )}
                    </label>
                    <div
                      className={`flex h-10 items-center rounded-lg border border-slate-200 px-3 focus-within:border-brand focus-within:ring-2 focus-within:ring-brand/15${fe("salary")}`}
                    >
                      <span className="text-slate-500 mr-2">₹</span>
                      <input
                        id="wage"
                        inputMode="numeric"
                        value={wage}
                        onChange={(e) =>
                          setWage(e.target.value.replace(/\D/g, ""))
                        }
                        className="flex-1 min-w-0 text-[16px] font-semibold outline-none bg-transparent"
                        placeholder="850"
                      />
                      <span className="text-[12px] text-slate-400">
                        /{" "}
                        {(() => {
                          const u = PAY_UNITS.find(
                            (x) => x.value === salaryUnit,
                          );
                          return u ? T(u.short[0], u.short[1], u.short[2]) : "";
                        })()}
                      </span>
                    </div>
                    <FieldError message={errors.salary} />
                  </div>
                  <div>
                    <label className={LABEL} htmlFor="salaryUnit">
                      {T("Payment type *", "वेतन प्रकार *", "वेतन प्रकार *")}
                    </label>
                    <select
                      id="salaryUnit"
                      value={salaryUnit}
                      onChange={(e) =>
                        setSalaryUnit(e.target.value as typeof salaryUnit)
                      }
                      className={`${INPUT} cursor-pointer`}
                    >
                      {PAY_UNITS.map((u) => (
                        <option key={u.value} value={u.value}>
                          {T(u.label[0], u.label[1], u.label[2])}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className={LABEL} htmlFor="settle">
                      {T(
                        "Worker settlement method *",
                        "भुगतान का तरीका *",
                        "पगार देण्याची पद्धत *",
                      )}
                    </label>
                    <select
                      id="settle"
                      value={settlement}
                      onChange={(e) => setSettlement(e.target.value)}
                      className={`${INPUT} cursor-pointer`}
                    >
                      {SETTLEMENTS.map((s) => (
                        <option key={s.value} value={s.value}>
                          {T(s.label[0], s.label[1], s.label[2])}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </fieldset>

              <div className="mb-5">
                <label className={LABEL} htmlFor="paymentDetails">
                  {T("Payment details", "भुगतान का विवरण", "पेमेंट तपशील")}
                </label>
                <textarea
                  id="paymentDetails"
                  value={paymentDetails}
                  onChange={(e) => setPaymentDetails(e.target.value)}
                  rows={2}
                  maxLength={500}
                  placeholder={T(
                    "e.g. Paid by 7 PM at the site office. Bring a bank passbook for UPI payments.",
                    "जैसे शाम 7 बजे साइट ऑफिस में भुगतान। UPI भुगतान के लिए पासबुक साथ लाएं।",
                    "उदा. संध्याकाळी 7 वाजता साइट ऑफिसमध्ये पेमेंट. UPI पेमेंटसाठी बँक पासबुक आणा.",
                  )}
                  className="w-full rounded-lg border border-slate-200 p-3 text-[13.5px] placeholder:text-slate-400 outline-none resize-none focus:border-brand focus:ring-2 focus:ring-brand/15"
                />
              </div>

              <span className={LABEL}>
                {T(
                  "On-site amenities & perks provided",
                  "कार्यस्थल पर दी जाने वाली सुविधाएं",
                  "कामाच्या ठिकाणी दिल्या जाणाऱ्या सुविधा",
                )}
              </span>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                {PERKS.map((p) => (
                  <div
                    key={p.value}
                    className="rounded-lg border border-slate-200 px-3 py-3"
                  >
                    <Check
                      checked={perks.includes(p.value)}
                      onChange={(v) =>
                        setPerks((cur) =>
                          v
                            ? [...cur, p.value]
                            : cur.filter((x) => x !== p.value),
                        )
                      }
                    >
                      {T(p.label[0], p.label[1], p.label[2])}
                    </Check>
                  </div>
                ))}
              </div>
            </SectionCard>

            <SectionCard
              n={3}
              title={T("Work Information", "काम की जानकारी", "कामाची माहिती")}
              subtitle={T(
                "Type of work, how many workers, date, shift and instructions",
                "काम का प्रकार, कामगारों की संख्या, तारीख, शिफ्ट और निर्देश",
                "कामाचा प्रकार, कामगारांची संख्या, तारीख, शिफ्ट आणि सूचना",
              )}
            >
              <div className="grid sm:grid-cols-2 gap-4 mb-5">
                <div>
                  <label className={LABEL} htmlFor="jobType">
                    {T("Job type", "नौकरी का प्रकार", "नोकरीचा प्रकार")}
                  </label>
                  <select
                    id="jobType"
                    disabled={locked}
                    value={jobType}
                    onChange={(e) => {
                      setJobType(e.target.value as JobType);
                      touch("jobType");
                    }}
                    className={`${INPUT} cursor-pointer disabled:bg-slate-50 disabled:text-slate-500`}
                  >
                    {JOB_TYPES.map((t) => (
                      <option key={t.value} value={t.value}>
                        {T(t.label[0], t.label[1], t.label[2])}
                      </option>
                    ))}
                  </select>
                </div>
                <div id="field-vacancies">
                  <span className={LABEL}>
                    {T(
                      "Number of workers required *",
                      "आवश्यक कामगारों की संख्या *",
                      "आवश्यक कामगारांची संख्या *",
                    )}
                  </span>
                  <div
                    className={`flex h-11 rounded-lg border border-slate-200 overflow-hidden${fe("vacancies")}`}
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setWorkers((w) =>
                          Math.max(Math.max(1, heldWorkers), w - 1),
                        )
                      }
                      className="w-11 bg-slate-50 hover:bg-slate-100 text-slate-700 font-bold cursor-pointer"
                      aria-label={T(
                        "Fewer workers",
                        "कामगार घटाएं",
                        "कामगार कमी करा",
                      )}
                    >
                      -
                    </button>
                    <input
                      type="number"
                      min={Math.max(1, heldWorkers)}
                      max={500}
                      value={workers}
                      onChange={(e) =>
                        setWorkers(
                          Math.max(
                            1,
                            Math.min(500, Number(e.target.value) || 1),
                          ),
                        )
                      }
                      className="flex-1 min-w-0 text-center font-bold text-[15px] outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
                      aria-label={T(
                        "Workers needed",
                        "आवश्यक कामगार",
                        "आवश्यक कामगार",
                      )}
                    />
                    <button
                      type="button"
                      onClick={() => setWorkers((w) => Math.min(500, w + 1))}
                      className="w-11 bg-slate-50 hover:bg-slate-100 text-slate-700 font-bold cursor-pointer"
                      aria-label={T(
                        "More workers",
                        "कामगार बढ़ाएं",
                        "कामगार वाढवा",
                      )}
                    >
                      +
                    </button>
                  </div>
                  <FieldError message={errors.vacancies} />
                  {isEdit && heldWorkers > 0 && (
                    <p className="mt-1.5 text-[12px] text-slate-500">
                      {T(
                        `${heldWorkers} already accepted or confirmed.`,
                        `${heldWorkers} कामगार पहले से स्वीकृत या कन्फर्म हैं।`,
                        `${heldWorkers} कामगार आधीच स्वीकारले किंवा निश्चित केले आहेत.`,
                      )}
                    </p>
                  )}
                </div>
              </div>

              <span className={LABEL} id="field-startDate">
                {T("Start date", "शुरू होने की तारीख", "सुरुवातीची तारीख")}
              </span>
              <fieldset disabled={locked} className="contents">
                <div className="grid grid-cols-3 gap-3 mb-3">
                  {DATES.map((d) => (
                    <Tile
                      key={d.key}
                      active={dateMode === d.key}
                      onClick={() => setDateMode(d.key)}
                      className="py-3 px-2 text-center"
                    >
                      <span className="block text-[13px] font-bold text-slate-900">
                        {T(d.title[0], d.title[1], d.title[2])}
                      </span>
                      <span className="block text-[11.5px] text-slate-500 mt-0.5">
                        {T(d.sub[0], d.sub[1], d.sub[2])}
                      </span>
                    </Tile>
                  ))}
                </div>
                {dateMode === "custom" && (
                  <input
                    type="date"
                    value={customDate}
                    onChange={(e) => setCustomDate(e.target.value)}
                    className={`${INPUT} max-w-[240px] mb-1${fe("startDate")}`}
                    aria-label={T(
                      "Custom work date",
                      "काम की तारीख चुनें",
                      "कामाची तारीख निवडा",
                    )}
                  />
                )}
                <FieldError message={errors.startDate} />

                <div className="grid sm:grid-cols-3 gap-3 mt-3 mb-4">
                  {SHIFTS.map((s) => (
                    <Tile
                      key={s.key}
                      active={shift === s.key}
                      onClick={() => {
                        setShift(s.key);
                        touch("shift");
                      }}
                      className="p-3.5"
                    >
                      <span className="flex items-start justify-between">
                        <span className="text-[13px] font-semibold text-slate-900">
                          {T(s.title[0], s.title[1], s.title[2])}
                        </span>
                        <span
                          className={
                            shift === s.key ? "text-brand" : "text-slate-400"
                          }
                        >
                          {s.icon}
                        </span>
                      </span>
                      <span className="block text-[12.5px] text-slate-700 mt-2">
                        {T(s.time[0], s.time[1], s.time[2])}
                      </span>
                      <span className="block text-[11.5px] text-slate-400 mt-1">
                        {T(s.note[0], s.note[1], s.note[2])}
                      </span>
                    </Tile>
                  ))}
                </div>
              </fieldset>

              <div className="flex flex-wrap items-center gap-2">
                <Check checked={overtime} onChange={setOvertime}>
                  {T(
                    "Overtime paid extra beyond shift hours",
                    "शिफ्ट के घंटों के बाद ओवरटाइम अतिरिक्त दिया जाएगा",
                    "शिफ्टच्या वेळेशिवाय ओव्हरटाइम अतिरिक्त दिला जाईल",
                  )}
                </Check>
                {overtime && (
                  <span className="flex items-center gap-1 text-[13px] text-slate-700">
                    {T("at ₹", "₹", "₹")}
                    <input
                      inputMode="numeric"
                      value={otRate}
                      onChange={(e) =>
                        setOtRate(e.target.value.replace(/\D/g, ""))
                      }
                      className="w-16 h-8 rounded-md border border-slate-200 px-2 text-[13px] outline-none focus:border-brand"
                      aria-label={T(
                        "Overtime rate per hour",
                        "प्रति घंटे ओवरटाइम दर",
                        "प्रति तास ओव्हरटाइम दर",
                      )}
                    />
                    {T("/ hour", "/ घंटा", "/ तास")}
                  </span>
                )}
              </div>

              <div className="grid sm:grid-cols-2 gap-4 mt-5">
                <div>
                  <label className={LABEL} htmlFor="duration">
                    {T("Duration", "अवधि", "कालावधी")}
                  </label>
                  <input
                    id="duration"
                    className={INPUT}
                    value={duration}
                    onChange={(e) => setDuration(e.target.value)}
                    placeholder={T(
                      "e.g. 3 days, 2 weeks, ongoing",
                      "जैसे 3 दिन, 2 सप्ताह, लगातार",
                      "उदा. 3 दिवस, 2 आठवडे, सतत",
                    )}
                    maxLength={100}
                  />
                </div>
              </div>
              <div className="mt-4" id="field-workInstructions">
                <label className={LABEL} htmlFor="note">
                  {T(
                    "Work instructions (optional)",
                    "काम के निर्देश (वैकल्पिक)",
                    "कामाच्या सूचना (ऐच्छिक)",
                  )}
                </label>
                <textarea
                  id="note"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  rows={3}
                  placeholder={T(
                    "e.g. Please bring your own steel measuring tape if possible. Must carry a valid Aadhaar card.",
                    "जैसे संभव हो तो अपना स्टील मापने का फीता लाएं। मान्य आधार कार्ड साथ रखें।",
                    "उदा. शक्य असल्यास स्वतःचे मोजपट्टी आणणे. वैध आधार कार्ड सोबत ठेवा.",
                  )}
                  className={`w-full rounded-lg border border-slate-200 p-3 text-[13.5px] placeholder:text-slate-400 outline-none resize-none focus:border-brand focus:ring-2 focus:ring-brand/15${fe("workInstructions")}`}
                />
                <FieldError message={errors.workInstructions} />
              </div>
            </SectionCard>

            <SectionCard
              n={4}
              title={T(
                "Location Information",
                "स्थान की जानकारी",
                "ठिकाणाची माहिती",
              )}
              subtitle={T(
                "Workers navigate straight to the gate you mark",
                "कामगार सीधे आपके द्वारा चिह्नित गेट पर पहुंचेंगे",
                "तुम्ही खूण केलेल्या गेटवर कामगार थेट पोहोचतील",
              )}
              badge={
                <span className="hidden sm:flex items-center gap-1.5 text-[11.5px] font-medium text-brand bg-brand-light rounded-md px-2 py-0.5">
                  <FiCrosshair />{" "}
                  {T("GPS Precision Pin", "GPS सटीक पिन", "GPS अचूक पिन")}
                </span>
              }
            >
              <span className={LABEL} id="field-location">
                {T(
                  "Site address / chowk / landmark *",
                  "साइट का पता / चौक / लैंडमार्क *",
                  "कामाचे ठिकाण / चौक / खूण *",
                )}
              </span>
              <div className="flex gap-2 mb-3">
                <div className="relative flex-1 min-w-0">
                  <FiMapPin className="absolute left-3.5 top-1/2 -translate-y-1/2 text-brand" />
                  <input
                    disabled={locked}
                    className={`${INPUT} pl-10 pr-9 disabled:bg-slate-50 disabled:text-slate-500${fe("location")}`}
                    value={location}
                    onChange={(e) => onLocationInput(e.target.value)}
                    onFocus={() =>
                      location.length >= 2 && setShowDropdown(true)
                    }
                    onBlur={() => setTimeout(() => setShowDropdown(false), 200)}
                    placeholder={T(
                      "Type area, street, landmark, chowk…",
                      "इलाका, सड़क, लैंडमार्क, चौक लिखें…",
                      "परिसर, रस्ता, खूण, चौक टाइप करा…",
                    )}
                    autoComplete="off"
                  />
                  {searching && (
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[13px]">
                      ⏳
                    </span>
                  )}
                  {!searching && location && (
                    <span
                      onMouseDown={() => {
                        setLocation("");
                        setSuggestions([]);
                        setPinPos(null);
                        setPinConfirmed(false);
                        setSearchNotice("");
                      }}
                      className="absolute right-3 top-1/2 -translate-y-1/2 cursor-pointer text-[14px] text-slate-400"
                    >
                      ✕
                    </span>
                  )}

                  {showDropdown &&
                    searchNotice &&
                    suggestions.length === 0 &&
                    !searching && (
                      <p
                        role="status"
                        className="absolute top-[calc(100%+4px)] left-0 right-0 z-[1000] m-0 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-[12.5px] text-amber-900 shadow-lg"
                      >
                        {searchNotice}
                      </p>
                    )}
                  {showDropdown && suggestions.length > 0 && (
                    <ul className="absolute top-[calc(100%+4px)] left-0 right-0 z-[1000] bg-white border border-slate-200 rounded-xl shadow-[0_16px_48px_rgba(0,0,0,0.16)] list-none m-0 p-0 max-h-[300px] overflow-y-auto">
                      {suggestions.map((item, i) => (
                        <li
                          key={i}
                          onMouseDown={() => selectSuggestion(item)}
                          className="py-3 px-4 cursor-pointer flex items-start gap-3 hover:bg-slate-50 border-b border-slate-100 last:border-b-0"
                        >
                          <div className="w-9 h-9 rounded-full shrink-0 flex items-center justify-center text-[16px] border border-slate-100 bg-indigo-50">
                            📍
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="font-semibold text-[14px] text-slate-900 leading-snug">
                              {item.short}
                            </div>
                            <div className="text-[12px] text-slate-500 truncate">
                              {item.label.startsWith(item.short)
                                ? item.label
                                    .slice(item.short.length)
                                    .replace(/^,\s*/, "")
                                : item.label}
                            </div>
                          </div>
                        </li>
                      ))}
                      <li className="py-2 px-4 text-[11px] text-slate-400 border-t border-slate-100 bg-slate-50 rounded-b-xl">
                        🗺️ OpenStreetMap
                        {suggestions.some((x) => x.source === "geoapify") &&
                          ` · ${T("Powered by Geoapify", "Geoapify द्वारा संचालित", "Geoapify द्वारे संचालित")}`}
                      </li>
                    </ul>
                  )}
                  {showDropdown &&
                    !searching &&
                    location.length >= 2 &&
                    suggestions.length === 0 && (
                      <div className="absolute top-[calc(100%+4px)] left-0 right-0 z-[1000] bg-white border border-slate-200 rounded-xl shadow-lg p-4 text-center">
                        <div className="text-[13px] text-slate-600 font-semibold">
                          {T(
                            "No results found",
                            "कोई परिणाम नहीं मिला",
                            "कोणतेही परिणाम सापडले नाहीत",
                          )}
                        </div>
                        <div className="text-[12px] text-slate-500 mt-1">
                          {T(
                            "Try adding the city, e.g.",
                            "शहर का नाम जोड़कर देखें, जैसे",
                            "शहराचे नाव जोडून पहा, उदा.",
                          )}{" "}
                          <b>&quot;Sambhaji Chowk Nashik&quot;</b>
                        </div>
                      </div>
                    )}
                </div>
                <button
                  type="button"
                  onClick={detectGps}
                  disabled={detecting || locked}
                  className="h-10 shrink-0 rounded-lg border border-brand/25 bg-brand-light hover:bg-brand hover:text-white text-brand text-[13px] font-medium px-3.5 flex items-center gap-2 cursor-pointer disabled:opacity-60 transition-colors"
                >
                  <FiNavigation />{" "}
                  {detecting
                    ? T("Detecting…", "खोज रहे हैं…", "शोधत आहे…")
                    : T("Detect GPS", "GPS से खोजें", "GPS ने शोधा")}
                </button>
              </div>

              <FieldError message={errors.location} />
              {locked && (
                <p className="rounded-lg border border-slate-200 bg-slate-50 text-slate-600 text-[12px] px-3 py-2 mb-3">
                  {T(
                    "The address and map pin cannot be changed while workers hold a position on this job.",
                    "जब इस नौकरी पर कामगार स्वीकृत हों, तो पता और मैप पिन बदला नहीं जा सकता।",
                    "या नोकरीवर कामगार निश्चित असताना पत्ता आणि मॅप पिन बदलता येत नाही.",
                  )}
                </p>
              )}
              <p className="rounded-lg border border-amber-200 bg-amber-50 text-amber-800 text-[12px] px-3 py-2 mb-4">
                <b>{T("Pro Tip:", "सुझाव:", "महत्त्वाची टीप:")}</b>{" "}
                {T(
                  "Always include the local chowk or labor naka name so workers recognise the meeting spot immediately.",
                  "हमेशा पास के चौक या लेबर नाका का नाम लिखें ताकि कामगार मिलने की जगह तुरंत पहचान सकें।",
                  "नेहमी जवळच्या चौकाचे किंवा कामगार नाक्याचे नाव लिहा जेणेकरून कामगारांना भेटण्याचे ठिकाण लगेच ओळखता येईल.",
                )}
              </p>

              {/* Map */}
              <div className="isolate relative h-[300px] rounded-xl overflow-hidden border border-slate-200">
                <MapContainer
                  center={mapCenter}
                  zoom={15}
                  className="h-full w-full"
                >
                  {satellite ? (
                    <TileLayer
                      key="sat"
                      url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"
                      attribution="Tiles &copy; Esri"
                      eventHandlers={{
                        tileerror: () => setTileErrors((n) => n + 1),
                        tileload: () => setTileErrors(0),
                      }}
                    />
                  ) : (
                    <TileLayer
                      key="map"
                      url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
                      attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                      eventHandlers={{
                        tileerror: () => setTileErrors((n) => n + 1),
                        tileload: () => setTileErrors(0),
                      }}
                    />
                  )}
                  <MapClickHandler onMapClick={movePin} />
                  <MapMover center={mapCenter} />
                  {pinPos && (
                    <Marker
                      position={[pinPos.lat, pinPos.lng]}
                      icon={redPin}
                      draggable
                      eventHandlers={{
                        dragend: (e) => {
                          const ll = (e.target as L.Marker).getLatLng();
                          movePin(ll.lat, ll.lng);
                        },
                      }}
                    >
                      <Tooltip permanent direction="bottom" offset={[0, 4]}>
                        {T(
                          "Drag to move gate pin",
                          "गेट पिन खिसकाने के लिए खींचें",
                          "गेट पिन हलवण्यासाठी ड्रॅग करा",
                        )}
                      </Tooltip>
                    </Marker>
                  )}
                </MapContainer>

                {tileErrors >= 4 && (
                  <div
                    role="alert"
                    className="absolute top-3 left-3 right-3 z-[500] rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[12px] text-amber-900 shadow"
                  >
                    {T(
                      "Map images could not be loaded. Check your internet connection. You can still search the address.",
                      "नक्शा लोड नहीं हो सका। इंटरनेट जांचें। आप अभी भी पता खोज सकते हैं।",
                      "नकाशा लोड होऊ शकला नाही. इंटरनेट तपासा. तुम्ही तरीही पत्ता शोधू शकता.",
                    )}
                  </div>
                )}

                {!pinPos && (
                  <div className="absolute top-3 left-1/2 -translate-x-1/2 z-[500] rounded-full bg-white/95 shadow px-3.5 py-1.5 text-[12px] font-semibold text-slate-700 pointer-events-none">
                    {T(
                      "Tap the map to drop the gate pin",
                      "गेट पिन लगाने के लिए नक्शे पर टैप करें",
                      "गेट पिन लावण्यासाठी नकाशावर टॅप करा",
                    )}
                  </div>
                )}

                <div className="absolute bottom-3 left-3 right-3 z-[500] flex items-center justify-between gap-3 rounded-lg bg-white/95 border border-slate-200/80 shadow-md px-3 py-2 text-[12px]">
                  <span className="flex items-center gap-2 text-slate-700 min-w-0">
                    <FiMapPin className="text-brand shrink-0" />
                    <span className="truncate">
                      {pinPos
                        ? `${pinPos.lat.toFixed(4)}° N, ${pinPos.lng.toFixed(4)}° E (${T("exact entrance", "सही प्रवेश द्वार", "अचूक प्रवेशद्वार")})`
                        : T("No pin yet", "अभी कोई पिन नहीं", "अजून पिन नाही")}
                    </span>
                  </span>
                  {pinPos &&
                    !locked &&
                    (pinConfirmed ? (
                      <span className="shrink-0 flex items-center gap-1 font-medium text-emerald-600">
                        <FiCheck />{" "}
                        {T(
                          "Location confirmed",
                          "स्थान कन्फर्म हुआ",
                          "ठिकाण निश्चित झाले",
                        )}
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setPinConfirmed(true)}
                        className="shrink-0 rounded-md bg-emerald-600 px-2.5 py-1 font-medium text-white cursor-pointer hover:bg-emerald-700"
                      >
                        {T(
                          "Confirm location",
                          "स्थान कन्फर्म करें",
                          "ठिकाण निश्चित करा",
                        )}
                      </button>
                    ))}
                  <button
                    type="button"
                    onClick={() => setSatellite((s) => !s)}
                    className="shrink-0 flex items-center gap-1.5 text-brand font-medium cursor-pointer hover:text-brand-dark"
                  >
                    {satellite ? <FiLayers /> : <FiMaximize2 />}{" "}
                    {satellite
                      ? T("Map View", "नक्शा दृश्य", "नकाशा दृश्य")
                      : T(
                          "Full Satellite View",
                          "सैटेलाइट दृश्य",
                          "सॅटेलाइट दृश्य",
                        )}
                  </button>
                </div>
              </div>

              {locationNotice && (
                <p
                  role="status"
                  className="m-0 mt-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[12.5px] text-amber-900"
                >
                  {locationNotice}
                </p>
              )}

              <div className="grid sm:grid-cols-3 gap-4 mt-5">
                <div>
                  <label className={LABEL} htmlFor="city">
                    {T("City / area", "शहर / इलाका", "शहर / परिसर")}
                  </label>
                  <input
                    id="city"
                    disabled={locked}
                    className={`${INPUT} disabled:bg-slate-50 disabled:text-slate-500`}
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    placeholder={T("e.g. Nashik", "जैसे नासिक", "उदा. नाशिक")}
                    maxLength={80}
                  />
                </div>
                <div>
                  <label className={LABEL} htmlFor="stateName">
                    {T("State", "राज्य", "राज्य")}
                  </label>
                  <input
                    id="stateName"
                    disabled={locked}
                    className={`${INPUT} disabled:bg-slate-50 disabled:text-slate-500`}
                    value={stateName}
                    onChange={(e) => setStateName(e.target.value)}
                    placeholder={T(
                      "e.g. Maharashtra",
                      "जैसे महाराष्ट्र",
                      "उदा. महाराष्ट्र",
                    )}
                    maxLength={80}
                  />
                </div>
                <div id="field-postalCode">
                  <label className={LABEL} htmlFor="postalCode">
                    {T("Postal code", "पिन कोड", "पिन कोड")}
                  </label>
                  <input
                    id="postalCode"
                    disabled={locked}
                    inputMode="numeric"
                    className={`${INPUT} disabled:bg-slate-50 disabled:text-slate-500${fe("postalCode")}`}
                    value={postalCode}
                    onChange={(e) =>
                      setPostalCode(
                        e.target.value.replace(/\D/g, "").slice(0, 6),
                      )
                    }
                    placeholder="422001"
                  />
                  <FieldError message={errors.postalCode} />
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-4 mt-5">
                <div>
                  <label className={LABEL} htmlFor="gate">
                    {T(
                      "Specific gate instructions / landmark note",
                      "गेट निर्देश / लैंडमार्क नोट",
                      "गेट सूचना / खूण टीप",
                    )}
                  </label>
                  <input
                    id="gate"
                    className={INPUT}
                    value={gateNote}
                    onChange={(e) => setGateNote(e.target.value)}
                    placeholder={T(
                      "e.g. Gate 3, opposite the metro pillar",
                      "जैसे गेट 3, मेट्रो पिलर के सामने",
                      "उदा. गेट 3, मेट्रो पिलरसमोर",
                    )}
                  />
                </div>
                <div id="field-contactInfo">
                  <label className={LABEL} htmlFor="phone">
                    {T(
                      "On-site gate contact & WhatsApp *",
                      "साइट संपर्क और व्हाट्सएप नंबर *",
                      "साइटवरील संपर्क व व्हॉट्सअ‍ॅप नंबर *",
                    )}
                  </label>
                  <div className="flex h-10 rounded-lg border border-slate-200 overflow-hidden focus-within:border-brand focus-within:ring-2 focus-within:ring-brand/15 transition-colors">
                    <span className="flex items-center gap-1.5 px-3 bg-slate-50 border-r border-slate-200 text-[13px] text-slate-600">
                      <FiPhone size={13} /> +91
                    </span>
                    <input
                      id="phone"
                      inputMode="numeric"
                      maxLength={10}
                      value={phone}
                      onChange={(e) =>
                        setPhone(e.target.value.replace(/\D/g, ""))
                      }
                      className="flex-1 min-w-0 px-3 text-[13.5px] text-slate-900 outline-none"
                      placeholder="98230 44192"
                    />
                  </div>
                  <FieldError message={errors.contactInfo} />
                </div>
              </div>
            </SectionCard>

            <section className="hm-glass rounded-2xl p-4 sm:p-5">
              <div className="rounded-xl border border-amber-200/80 bg-amber-50/70 backdrop-blur-sm p-4 flex items-center gap-3.5">
                <span className="w-10 h-10 shrink-0 rounded-lg bg-amber-100 text-amber-700 flex items-center justify-center text-[18px]">
                  <FiZap />
                </span>
                <div className="flex-1">
                  <h3 className="m-0 text-[14.5px] font-semibold text-slate-900">
                    {T(
                      "Activate Urgent Hiring Priority",
                      "तत्काल भर्ती प्राथमिकता चालू करें",
                      "तातडीची भरती प्राधान्य सुरू करा",
                    )}
                  </h3>
                  <p className="m-0 text-[12.5px] text-slate-600 mt-0.5">
                    {T(
                      "Marks the job as urgent and pins it to the top of the worker feed so it gets seen first.",
                      "इस नौकरी को अत्यावश्यक चिह्नित करता है और कामगार फ़ीड में सबसे ऊपर दिखाता है।",
                      "ही नोकरी तातडीची म्हणून दाखवते आणि कामगारांच्या यादीत सर्वात वर ठेवते.",
                    )}
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={urgent}
                  onClick={() => setUrgent((u) => !u)}
                  className={`relative w-11 h-6 rounded-full shrink-0 cursor-pointer transition-colors ${urgent ? "bg-brand" : "bg-slate-300"}`}
                >
                  <span
                    className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-all ${urgent ? "left-[22px]" : "left-0.5"}`}
                  />
                </button>
              </div>
            </section>
          </div>

          <aside className="lg:sticky lg:top-24">
            <div className="hm-glass-strong rounded-2xl overflow-hidden">
              <div className="bg-gradient-to-br from-sky-50/80 via-white/60 to-indigo-50/70 border-b border-slate-200/60 p-5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
                    {T(
                      "ESTIMATED SUMMARY",
                      "अनुमानित सारांश",
                      "अंदाजित सारांश",
                    )}
                  </span>
                  <span
                    className={`text-[11px] font-medium rounded-md px-2 py-0.5 ${urgent ? "bg-amber-50 text-amber-700 border border-amber-200/80" : "bg-emerald-50 text-emerald-700 border border-emerald-200/80"}`}
                  >
                    {urgent
                      ? T("URGENT", "तत्काल", "तातडीचे")
                      : T("STANDARD", "सामान्य", "सामान्य")}
                  </span>
                </div>
                <h3 className="m-0 text-[18px] font-semibold text-slate-900 mt-2">
                  {isEdit
                    ? T("Job Budget", "नौकरी बजट", "नोकरीचे बजेट")
                    : T(
                        "Daily Gig Budget",
                        "दैनिक काम बजट",
                        "दैनिक कामाचे बजेट",
                      )}
                </h3>
                <p className="m-0 text-[12.5px] text-slate-500 mt-0.5">
                  {T(
                    "Live calculation for this booking",
                    "इस बुकिंग की लाइव गणना",
                    "या बुकिंगची थेट गणना",
                  )}
                </p>
              </div>

              <div className="p-5">
                {locked && (
                  <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 text-amber-900 text-[12.5px] p-3">
                    {T(
                      `${heldWorkers} worker${heldWorkers > 1 ? "s hold" : " holds"} a position on this job. The title, category, pay, location, date, schedule and job type are locked so existing offers stay valid. You can still change the description, instructions, contact and number of workers (not below ${heldWorkers}).`,
                      `${heldWorkers} कामगार इस नौकरी पर स्वीकृत हैं। मौजूदा ऑफर मान्य रखने के लिए शीर्षक, श्रेणी, वेतन, स्थान, तारीख, शिफ्ट और प्रकार लॉक हैं। आप विवरण, निर्देश, संपर्क और कामगारों की संख्या (${heldWorkers} से कम नहीं) बदल सकते हैं।`,
                      `${heldWorkers} कामगार या नोकरीवर निश्चित आहेत. सध्याचे ऑफर वैध राहण्यासाठी शीर्षक, श्रेणी, वेतन, ठिकाण, तारीख, शिफ्ट आणि प्रकार लॉक आहेत. तुम्ही वर्णन, सूचना, संपर्क आणि कामगारांची संख्या (${heldWorkers} पेक्षा कमी नाही) बदलू शकता.`,
                    )}
                  </div>
                )}
                {posted && (
                  <div className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-800 text-[13px] p-3">
                    <b>
                      {isEdit
                        ? T(
                            "Changes saved ✅",
                            "बदलाव सहेजे गए ✅",
                            "बदल जतन झाले ✅",
                          )
                        : T(
                            "Job posted ✅",
                            "नौकरी पोस्ट हो गई ✅",
                            "नोकरी पोस्ट झाली ✅",
                          )}
                    </b>
                    <div className="mt-1">
                      <Link
                        href={
                          isEdit && jobId
                            ? `/employer-jobs/${jobId}`
                            : "/employer-jobs"
                        }
                        className="text-emerald-700 font-semibold underline"
                      >
                        {isEdit
                          ? T(
                              "View job details",
                              "नौकरी का विवरण देखें",
                              "नोकरीचा तपशील पहा",
                            )
                          : T(
                              "View in My Jobs",
                              "मेरी नौकरियों में देखें",
                              "माझ्या नोकऱ्यांमध्ये पहा",
                            )}
                      </Link>
                    </div>
                  </div>
                )}

                <dl className="text-[13.5px] text-slate-600 space-y-3">
                  <div className="flex justify-between gap-3">
                    <dt>
                      {T("Worker pay", "कामगार वेतन", "कामगार वेतन")} (
                      <b className="text-slate-800">
                        {workers}{" "}
                        {T(
                          workers > 1 ? "workers" : "worker",
                          "कामगार",
                          "कामगार",
                        )}
                      </b>{" "}
                      × ₹{wageNum.toLocaleString("en-IN")} /{" "}
                      {(() => {
                        const u = PAY_UNITS.find((x) => x.value === salaryUnit);
                        return u
                          ? T(u.short[0], u.short[1], u.short[2]).toLowerCase()
                          : "";
                      })()}
                      )
                    </dt>
                    <dd className="font-semibold text-slate-900 whitespace-nowrap">
                      {fmt(total)}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt>{T("Shift", "शिफ्ट", "शिफ्ट")}</dt>
                    <dd className="text-slate-900 text-right">
                      {T(
                        shiftInfo.title[0],
                        shiftInfo.title[1],
                        shiftInfo.title[2],
                      )}
                    </dd>
                  </div>
                  {overtime && Number(otRate) > 0 && (
                    <div className="flex justify-between gap-3">
                      <dt>
                        {T(
                          "Overtime (per worker)",
                          "ओवरटाइम (प्रति कामगार)",
                          "ओव्हरटाइम (प्रति कामगार)",
                        )}
                      </dt>
                      <dd className="text-slate-900">
                        ₹{Number(otRate)} {T("/ hour", "/ घंटा", "/ तास")}
                      </dd>
                    </div>
                  )}
                  <div className="flex justify-between gap-3">
                    <dt>{T("Payment", "भुगतान", "पेमेंट")}</dt>
                    <dd className="text-slate-900 text-right">
                      {(() => {
                        const s = SETTLEMENTS.find(
                          (x) => x.value === settlement,
                        );
                        return s ? T(s.label[0], s.label[1], s.label[2]) : "";
                      })()}
                    </dd>
                  </div>
                </dl>

                <div className="border-t border-slate-100 mt-4 pt-4 flex items-end justify-between gap-3">
                  <span className="text-[14px] font-semibold text-slate-900">
                    {T("Total wage budget", "कुल वेतन बजट", "एकूण वेतन बजेट")}
                  </span>
                  <span className="text-[24px] font-semibold text-slate-900 tracking-tight leading-none tabular-nums">
                    {fmt(total).replace(/\.00$/, "")}
                  </span>
                </div>
                <p className="text-right text-[11.5px] text-slate-400 mt-1.5">
                  {T(
                    "Excludes overtime and any perks you provide",
                    "इसमें ओवरटाइम और अन्य सुविधाएं शामिल नहीं हैं",
                    "यामध्ये ओव्हरटाइम आणि इतर सुविधांचा समावेश नाही",
                  )}
                </p>

                {error && (
                  <div
                    role="alert"
                    className="mt-4 rounded-lg border border-red-200 bg-red-50 text-red-700 text-[12.5px] p-3 flex flex-wrap items-center justify-between gap-2"
                  >
                    <span>{error}</span>
                    {limitReached && (
                      <Link
                        href="/employer-pricing"
                        className="shrink-0 rounded-lg bg-brand px-3 py-1.5 text-[12px] font-semibold text-white no-underline hover:opacity-90"
                      >
                        View Plans / Upgrade
                      </Link>
                    )}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="mt-5 w-full h-10 rounded-xl bg-[linear-gradient(135deg,#0284c7_0%,#006491_100%)] hover:brightness-105 text-white font-medium text-[13.5px] flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 shadow-[0_6px_18px_-4px_rgba(0,100,145,0.45)] transition-all"
                >
                  <FiSend />{" "}
                  {isEdit
                    ? loading
                      ? T("Saving…", "सहेजा जा रहा है…", "जतन करत आहे…")
                      : T("Save Changes", "बदलाव सेव करें", "बदल सेव्ह करा")
                    : loading
                      ? T("Publishing…", "पोस्ट हो रहा है…", "पोस्ट होत आहे…")
                      : urgent
                        ? T(
                            "Publish & Dispatch Urgently",
                            "तुरंत पोस्ट और डिस्पैच करें",
                            "तातडीने पोस्ट आणि पाठवा",
                          )
                        : T(
                            "Publish Job",
                            "नौकरी पोस्ट करें",
                            "नोकरी पोस्ट करा",
                          )}
                </button>
                <Link
                  href={
                    isEdit && jobId
                      ? `/employer-jobs/${jobId}`
                      : "/employer-dashboard"
                  }
                  className="mt-2.5 w-full h-10 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-medium text-[13px] flex items-center justify-center no-underline transition-colors"
                >
                  {T("Cancel", "रद्द करें", "रद्द करा")}
                </Link>
              </div>
            </div>
          </aside>
        </form>

        <footer className="hm-glass-subtle border-t border-white/70">
          <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-4 flex items-center gap-2.5 text-[12.5px] text-slate-500">
            <span className="bg-brand text-white font-bold text-[10px] rounded px-1.5 py-0.5">
              HM
            </span>
            <span>
              <b className="text-slate-700 font-semibold">HireMate</b> —{" "}
              {T(
                "On-demand daily wage work",
                "मांग पर दैनिक मजदूरी का काम",
                "मागणीवर आधारित दैनिक मजुरीचे काम",
              )}
            </span>
          </div>
        </footer>
      </div>
    </EmployerShell>
  );
}
