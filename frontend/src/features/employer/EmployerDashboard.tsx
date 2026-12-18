"use client";

import React, {
  useEffect,
  useState,
  useRef,
  useCallback,
  useMemo,
  type ReactNode,
} from "react";
import Link from "next/link";
import { MapContainer, TileLayer, Marker, Popup } from "react-leaflet";
import L from "leaflet";
import {
  FaBolt,
  FaCar,
  FaHammer,
  FaPaintRoller,
  FaStar,
  FaUtensils,
  FaWrench,
} from "react-icons/fa";
import {
  FiArrowRight,
  FiAward,
  FiBell,
  FiBriefcase,
  FiCalendar,
  FiCheckCircle,
  FiFilter,
  FiMapPin,
  FiNavigation,
  FiPhone,
  FiPlus,
  FiSun,
  FiUsers,
  FiX,
  FiZap,
  FiFileText,
} from "react-icons/fi";
import EmployerShell from "@/components/layout/EmployerShell";
import { getEmployerDashboard } from "@/services/employer";
import { getLiveApplications, rateApplication } from "@/services/applications";
import { useAuth } from "@/context/AuthContext";
import { fixLeafletIcons } from "@/lib/leaflet";
import { haversine } from "@/lib/geo";
import { getSeenCount } from "@/lib/seenApplications";
import { useEmployerT, type EmployerKey } from "@/i18n/employerText";
import type {
  Application,
  ApplicationStatus,
  EmployerJob,
  EmployerJobsSummary,
  EmployerAccount,
  LiveApplication,
} from "@/types";
import EmployerStatusBanner from "./EmployerStatusBanner";
import { STATUS_LABEL, STATUS_TONE, jobStatusOf } from "./jobs/jobHelpers";

fixLeafletIcons();

const workerMovingIcon = new L.DivIcon({
  html: `<div class="w-[40px] h-[40px] rounded-full bg-amber-500 border-[3px] border-white shadow-[0_3px_12px_rgba(245,158,11,.5)] flex items-center justify-center text-[20px]">🚗</div>`,
  iconSize: [40, 40],
  iconAnchor: [20, 20],
  className: "",
});
const jobLocationIcon = new L.DivIcon({
  html: `<div class="w-[40px] h-[40px] rounded-full bg-danger border-[3px] border-white shadow-[0_3px_12px_rgba(232,0,42,.5)] flex items-center justify-center text-[20px]">🏠</div>`,
  iconSize: [40, 40],
  iconAnchor: [20, 40],
  className: "",
});

interface StatusStyle {
  label: EmployerKey;
  text: string;
  solid: string;
  soft: string;
  borderL: string;
  borderSoft: string;
  notify: EmployerKey;
}

interface NotificationItem {
  id: number;
  text: EmployerKey;
  cfg: StatusStyle;
  workerName?: string;
  status: ApplicationStatus;
  app: LiveApplication;
}

const STATUS_CONFIG: Record<ApplicationStatus, StatusStyle> = {
  accepted: {
    label: "st_accepted",
    text: "text-brand",
    solid: "bg-brand",
    soft: "bg-brand-light",
    borderL: "border-l-brand",
    borderSoft: "border-brand/[.19]",
    notify: "notify_accepted",
  },
  on_the_way: {
    label: "st_on_the_way",
    text: "text-amber-600",
    solid: "bg-amber-500",
    soft: "bg-amber-50",
    borderL: "border-l-amber-500",
    borderSoft: "border-amber-500/[.19]",
    notify: "notify_on_the_way",
  },
  arrived: {
    label: "st_arrived",
    text: "text-emerald-600",
    solid: "bg-emerald-500",
    soft: "bg-green-50",
    borderL: "border-l-emerald-500",
    borderSoft: "border-emerald-500/[.19]",
    notify: "notify_arrived",
  },
  completed: {
    label: "st_completed",
    text: "text-violet-600",
    solid: "bg-violet-500",
    soft: "bg-violet-50",
    borderL: "border-l-violet-500",
    borderSoft: "border-violet-500/[.19]",
    notify: "notify_completed",
  },
};

const STATUS_ICON: Record<ApplicationStatus, ReactNode> = {
  accepted: <FiCheckCircle />,
  on_the_way: <FiNavigation />,
  arrived: <FiMapPin />,
  completed: <FiAward />,
};

const PIPELINE: ApplicationStatus[] = [
  "accepted",
  "on_the_way",
  "arrived",
  "completed",
];

function RatingModal({
  app,
  onDone,
}: {
  app: Application;
  onDone: () => void;
}) {
  const { tr } = useEmployerT();
  const [rating, setRating] = useState(5);
  const [review, setReview] = useState("");
  const [saving, setSaving] = useState(false);
  const submit = async () => {
    setSaving(true);
    try {
      await rateApplication(app._id, { rating, review });
      onDone();
    } catch {
      alert(tr("failedSave"));
    } finally {
      setSaving(false);
    }
  };
  return (
    <div className="fixed inset-0 bg-slate-900/45 backdrop-blur-sm z-[9999] flex items-center justify-center p-4">
      <div className="hm-glass-strong rounded-2xl p-6 w-full max-w-[400px] shadow-2xl">
        <div className="w-10 h-10 mx-auto mb-3 rounded-full bg-amber-50 text-amber-500 text-[18px] flex items-center justify-center">
          <FaStar />
        </div>
        <div className="font-semibold text-[17px] text-slate-900 text-center mb-1">
          {tr("rateTheWorker")}
        </div>
        <div className="text-[13px] text-slate-500 text-center mb-5">
          {app.worker?.name || app.applicantName}
        </div>
        <div className="flex justify-center gap-1.5 mb-4">
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              onClick={() => setRating(n)}
              aria-label={`${n} star`}
              className={`text-[28px] bg-transparent cursor-pointer transition-colors ${n <= rating ? "text-amber-400" : "text-slate-200 hover:text-slate-300"}`}
            >
              <FaStar />
            </button>
          ))}
        </div>
        <textarea
          placeholder={tr("reviewPlaceholder")}
          value={review}
          onChange={(e) => setReview(e.target.value)}
          className="w-full p-3 rounded-lg border border-slate-200 text-[13px] text-slate-800 placeholder:text-slate-400 resize-none mb-4 box-border outline-none focus:border-brand focus:ring-2 focus:ring-brand/15"
          rows={3}
        />
        <div className="flex gap-2.5">
          <button
            onClick={onDone}
            className="flex-1 py-2.5 px-4 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-lg cursor-pointer text-[13px] font-medium transition-colors"
          >
            {tr("skip")}
          </button>
          <button
            onClick={submit}
            disabled={saving}
            className="flex-[2] py-2.5 px-4 bg-brand hover:bg-brand-dark text-white rounded-lg cursor-pointer text-[13px] font-medium transition-colors disabled:opacity-60"
          >
            {saving ? tr("saving") : tr("submitRating")}
          </button>
        </div>
      </div>
    </div>
  );
}

type JobTab = "all" | "active" | "closed";

const QUICK_TRADES = [
  { skill: "Driver", icon: <FaCar /> },
  { skill: "Electrician", icon: <FaBolt /> },
  { skill: "Plumber", icon: <FaWrench /> },
  { skill: "Cook", icon: <FaUtensils /> },
  { skill: "Carpenter", icon: <FaHammer /> },
  { skill: "Painter", icon: <FaPaintRoller /> },
];

interface KpiProps {
  icon: ReactNode;
  tile: string;
  bar: string;
  badge: string;
  badgeTone: string;
  gradient: string;
  glow: string;
  value: ReactNode;
  label: string;
  pct: number;
  foot: string;
  link?: { href: string; text: string; tone: string };
}

function Kpi({
  icon,
  tile,
  bar,
  badge,
  badgeTone,
  gradient,
  glow,
  value,
  label,
  pct,
  foot,
  link,
}: KpiProps) {
  return (
    <div
      className="hm-glass-kpi relative overflow-hidden rounded-2xl p-4 sm:p-5 flex flex-col transition-transform duration-200 hover:-translate-y-0.5"
      style={{ background: gradient }}
    >
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute -right-8 -top-8 h-28 w-28 rounded-full blur-2xl opacity-50 ${glow}`}
      />
      <div className="relative flex items-center justify-between gap-2">
        <span
          className={`w-9 h-9 rounded-xl text-[16px] flex items-center justify-center shadow-sm backdrop-blur-sm ${tile}`}
        >
          {icon}
        </span>
        <span
          className={`text-[11px] font-medium rounded-full px-2.5 py-0.5 backdrop-blur-sm ${badgeTone}`}
        >
          {badge}
        </span>
      </div>
      <div className="relative mt-3.5 text-[27px] font-semibold text-white leading-none tracking-tight tabular-nums">
        {value}
      </div>
      <div className="relative mt-1.5 text-[13px] font-medium text-white/95">
        {label}
      </div>
      <div className="relative mt-3 h-1.5 rounded-full bg-white/20 overflow-hidden">
        <div
          className={`h-full rounded-full ${bar}`}
          style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
        />
      </div>
      <div className="relative mt-2.5 flex items-center justify-between gap-2 text-[12px] text-sky-100/95">
        <span className="min-w-0 truncate">{foot}</span>
        {link && (
          <Link
            href={link.href}
            className={`font-medium no-underline shrink-0 ${link.tone}`}
          >
            {link.text} →
          </Link>
        )}
      </div>
    </div>
  );
}

export default function EmployerDashboard() {
  const { employer } = useAuth();
  const { tr, trp, rich, loc } = useEmployerT();

  const trRef = useRef(tr);
  trRef.current = tr;
  const locRef = useRef(loc);
  locRef.current = loc;
  const [jobs, setJobs] = useState<EmployerJob[]>([]);
  const [stats, setStats] = useState<EmployerJobsSummary | null>(null);
  const [account, setAccount] = useState<EmployerAccount | null>(null);
  const [totalApps, setTotalApps] = useState(0);

  const [seenApps, setSeenApps] = useState<number | null>(null);
  const [liveApps, setLiveApps] = useState<LiveApplication[]>([]);
  const [loading, setLoading] = useState(true);
  const [notifications, setNotifs] = useState<NotificationItem[]>([]);
  const [ratingApp, setRatingApp] = useState<LiveApplication | null>(null);
  const [selectedApp, setSelectedApp] = useState<LiveApplication | null>(null);
  const [tab, setTab] = useState<JobTab>("all");
  const [query, setQuery] = useState("");
  const prevStatuses = useRef<Record<string, ApplicationStatus | undefined>>(
    {},
  );

  useEffect(() => {
    setSeenApps(getSeenCount(employer?._id));
  }, [employer?._id]);

  const newApps = seenApps === null ? 0 : Math.max(0, totalApps - seenApps);
  const fetchDashboard = useCallback(async () => {
    try {
      const data = await getEmployerDashboard();
      setJobs(data.jobs || []);
      setTotalApps(data.totalApplications || 0);
      setStats(data.stats ?? null);
      setAccount(data.account ?? null);
    } catch {
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchLive = useCallback(async () => {
    try {
      const data = await getLiveApplications();
      const apps = data.applications || [];
      setLiveApps(apps);
      apps.forEach((app) => {
        const prev = prevStatuses.current[app._id];
        const curr = app.status;
        if (prev && curr && prev !== curr && STATUS_CONFIG[curr]) {
          setNotifs((n) =>
            [
              {
                id: Date.now() + Math.random(),
                text: STATUS_CONFIG[curr].notify,
                cfg: STATUS_CONFIG[curr],
                workerName: app.worker?.name || app.applicantName,
                status: curr,
                app,
              },
              ...n,
            ].slice(0, 5),
          );
          if (curr === "completed") setRatingApp(app);
          try {
            if (
              "Notification" in window &&
              Notification.permission === "granted"
            )
              new Notification(
                `HireMate — ${trRef.current(STATUS_CONFIG[curr].label)}`,
                {
                  body: `${app.worker?.name || trRef.current("worker")} · ${locRef.current(app.job?.jobTitle)}`,
                },
              );
          } catch {}
        }
        prevStatuses.current[app._id] = curr;
      });
    } catch {}
  }, []);

  useEffect(() => {
    fetchDashboard();
    fetchLive();
    if ("Notification" in window && Notification.permission === "default")
      Notification.requestPermission();
    const iv = setInterval(fetchLive, 5000);
    return () => clearInterval(iv);
  }, [fetchDashboard, fetchLive]);

  const activeJobs =
    stats?.activeJobs ?? jobs.filter((j) => j.status === "active").length;
  const closedJobs = stats?.closedJobs ?? 0;
  const onSite = liveApps.filter(
    (a) => a.status === "arrived" || a.status === "completed",
  ).length;
  const completed = liveApps.filter((a) => a.status === "completed").length;

  const visibleJobs = useMemo(() => {
    const q = query.trim().toLowerCase();
    return jobs.filter((j) => {
      if (tab === "active" && j.status !== "active") return false;
      if (tab === "closed" && j.status === "active") return false;
      if (!q) return true;
      return `${j.jobTitle?.en ?? ""} ${j.location?.en ?? ""}`
        .toLowerCase()
        .includes(q);
    });
  }, [jobs, tab, query]);

  const hour = new Date().getHours();
  const greeting =
    hour < 12
      ? tr("greet_morning")
      : hour < 17
        ? tr("greet_afternoon")
        : tr("greet_evening");
  const name = employer?.companyName?.trim();
  const payLabel = (m: string) =>
    m === "Cash" || m === "UPI" ? tr(`pay_${m}` as EmployerKey) : m;
  const initialsOf = (n?: string) =>
    (n || "?")
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0])
      .join("")
      .toUpperCase();

  const modals = (
    <>
      {ratingApp && (
        <RatingModal
          app={ratingApp}
          onDone={() => {
            setRatingApp(null);
            fetchDashboard();
            fetchLive();
          }}
        />
      )}

      {/* Worker tracking modal */}
      {selectedApp && (
        <div className="fixed inset-0 z-[8888] bg-slate-900/45 backdrop-blur-sm flex items-end sm:items-center sm:justify-center sm:p-4">
          <div className="hm-glass-strong w-full sm:max-w-[780px] rounded-t-2xl sm:rounded-2xl shadow-2xl overflow-hidden h-[85vh] sm:h-[80vh] flex flex-col">
            <div className="py-3.5 px-5 flex justify-between items-center border-b border-slate-200">
              <div>
                <div className="font-semibold text-[15px] text-slate-900 flex items-center gap-2">
                  <FiMapPin className="text-brand" /> {tr("liveWorkerLocation")}
                </div>
                <div className="text-[12.5px] text-slate-500">
                  {selectedApp.worker?.name} · {loc(selectedApp.job?.jobTitle)}
                </div>
              </div>
              <button
                onClick={() => setSelectedApp(null)}
                className="bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-lg py-1.5 px-3 cursor-pointer text-[13px] font-medium flex items-center gap-1.5 transition-colors"
              >
                <FiX /> {tr("close")}
              </button>
            </div>
            {selectedApp.status && STATUS_CONFIG[selectedApp.status] && (
              <div
                className={`py-2 px-5 flex items-center gap-2 text-[13px] ${STATUS_CONFIG[selectedApp.status].soft}`}
              >
                <span
                  className={`text-[18px] ${STATUS_CONFIG[selectedApp.status].text}`}
                >
                  {STATUS_ICON[selectedApp.status]}
                </span>
                <span
                  className={`font-semibold ${STATUS_CONFIG[selectedApp.status].text}`}
                >
                  {tr(STATUS_CONFIG[selectedApp.status].label)}
                </span>
                {selectedApp.liveLocation?.lat && selectedApp.job?.latitude && (
                  <span className="text-slate-500 ml-auto">
                    {tr("kmAway", {
                      n: haversine(
                        selectedApp.liveLocation.lat,
                        selectedApp.liveLocation.lng,
                        selectedApp.job.latitude,
                        selectedApp.job.longitude ?? 0,
                      ).toFixed(1),
                    })}
                  </span>
                )}
              </div>
            )}
            <div className="relative flex-1 min-h-[260px]">
              {selectedApp.job?.latitude ? (
                <MapContainer
                  center={
                    selectedApp.liveLocation?.lat
                      ? [
                          selectedApp.liveLocation.lat,
                          selectedApp.liveLocation.lng,
                        ]
                      : [
                          selectedApp.job.latitude,
                          selectedApp.job.longitude ?? 0,
                        ]
                  }
                  zoom={14}
                  className="absolute inset-0 h-full w-full"
                >
                  <TileLayer url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" />
                  <Marker
                    position={[
                      selectedApp.job.latitude,
                      selectedApp.job.longitude ?? 0,
                    ]}
                    icon={jobLocationIcon}
                  >
                    <Popup>
                      🏠 {tr("yourLocation")}
                      <br />
                      {loc(selectedApp.job.location)}
                    </Popup>
                  </Marker>
                  {selectedApp.liveLocation?.lat && (
                    <Marker
                      position={[
                        selectedApp.liveLocation.lat,
                        selectedApp.liveLocation.lng,
                      ]}
                      icon={workerMovingIcon}
                    >
                      <Popup>🚗 {selectedApp.worker?.name}</Popup>
                    </Marker>
                  )}
                </MapContainer>
              ) : (
                <div className="flex items-center justify-center h-full text-slate-400">
                  {tr("noLocation")}
                </div>
              )}
            </div>
            <div className="pt-4 px-5 pb-5 border-t border-slate-200 flex justify-between items-center gap-3">
              <div>
                <div className="font-semibold text-[14px] text-slate-900">
                  {selectedApp.worker?.name || selectedApp.applicantName}
                </div>
                <div className="text-[13px] text-slate-500 flex items-center gap-1.5 mt-0.5">
                  <FiPhone />{" "}
                  {selectedApp.worker?.phone || selectedApp.applicantContact}
                </div>
              </div>
              {selectedApp.status === "completed" && (
                <button
                  onClick={() => {
                    setSelectedApp(null);
                    setRatingApp(selectedApp);
                  }}
                  className="py-2 px-4 bg-brand hover:bg-brand-dark text-white rounded-lg cursor-pointer font-medium text-[13px] flex items-center gap-2 transition-colors"
                >
                  <FaStar /> {tr("rateWorkerBtn")}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );

  return (
    <EmployerShell
      search={query}
      onSearch={setQuery}
      applicationBadge={newApps}
      hasUnread={notifications.length > 0}
    >
      {modals}

      {loading ? (
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-6 flex flex-col gap-5 animate-pulse">
          <div className="h-[112px] rounded-xl bg-slate-200" />
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="h-[164px] rounded-xl bg-slate-200" />
            ))}
          </div>
          <div className="h-[260px] rounded-xl bg-slate-200" />
        </div>
      ) : (
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-6 flex flex-col gap-5">
          <EmployerStatusBanner account={account} />
          {/* Welcome banner */}
          <div className="hm-glass relative overflow-hidden rounded-2xl px-5 py-5 sm:px-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -right-14 -top-14 h-44 w-44 rounded-full bg-sky-300/25 blur-2xl"
            />
            <div className="relative min-w-0">
              <h1 className="m-0 text-[20px] sm:text-[22px] font-semibold text-slate-900 tracking-tight flex items-center gap-2 flex-wrap">
                {greeting}
                {name ? `, ${name}` : ""}
              </h1>
              <p className="m-0 mt-1 text-[13.5px] text-slate-600">
                {liveApps.length > 0
                  ? rich("hero_live", {
                      workers: trp("workersCount", liveApps.length),
                      jobs: trp("activeJobsCount", activeJobs),
                    })
                  : activeJobs > 0
                    ? rich("hero_open", {
                        jobs: trp("activeJobsCount", activeJobs),
                      })
                    : tr("hero_empty")}
              </p>
              {liveApps.length > 0 && (
                <p className="m-0 mt-1 text-[12.5px] text-slate-500">
                  {tr("hero_reached", { onSite, total: liveApps.length })}
                </p>
              )}
            </div>
            <div className="relative flex flex-wrap items-center gap-2.5 shrink-0">
              <Link
                href="/applications"
                className="hm-glass-subtle inline-flex items-center gap-2 hover:bg-white/90 text-slate-700 no-underline rounded-xl px-4 py-2 font-medium text-[13px] transition-colors"
              >
                <FiFileText className="text-brand" /> {tr("applications")}
              </Link>
              <Link
                href="/post-job"
                className="inline-flex items-center gap-2 bg-[linear-gradient(135deg,#0284c7_0%,#006491_100%)] hover:brightness-105 text-white no-underline rounded-xl px-4 py-2 font-medium text-[13px] shadow-[0_6px_18px_-4px_rgba(0,100,145,0.45)] ring-1 ring-white/25 transition-all"
              >
                <FiPlus /> {tr("postNewJob")}
              </Link>
            </div>
          </div>

          {/* KPI cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <Kpi
              icon={<FiUsers />}
              tile="bg-white/18 text-white ring-1 ring-white/30"
              bar="bg-cyan-300"
              badge={tr("kpi_onSite", { n: onSite })}
              badgeTone="bg-white/18 text-white ring-1 ring-white/20"
              gradient="linear-gradient(135deg, rgba(10, 92, 146, 0.9) 0%, rgba(2, 132, 199, 0.84) 55%, rgba(6, 72, 118, 0.94) 100%)"
              glow="bg-cyan-300"
              value={liveApps.length}
              label={tr("kpi_activeWorkers")}
              pct={liveApps.length ? (onSite / liveApps.length) * 100 : 0}
              foot={
                liveApps.length
                  ? tr("kpi_stillOnWay", { n: liveApps.length - onSite })
                  : tr("kpi_noWorkers")
              }
            />
            <Kpi
              icon={<FiCalendar />}
              tile="bg-white/18 text-white ring-1 ring-white/30"
              bar="bg-indigo-200"
              badge={tr("kpi_closed", { n: closedJobs })}
              badgeTone="bg-white/18 text-white ring-1 ring-white/20"
              gradient="linear-gradient(135deg, rgba(15, 76, 129, 0.92) 0%, rgba(37, 99, 235, 0.82) 55%, rgba(29, 58, 122, 0.94) 100%)"
              glow="bg-indigo-300"
              value={activeJobs}
              label={tr("kpi_activeJobs")}
              pct={jobs.length ? (activeJobs / jobs.length) * 100 : 0}
              foot={tr("kpi_postedTotal", { n: jobs.length })}
              link={{
                href: "#jobs",
                text: tr("kpi_viewAll"),
                tone: "text-white hover:text-sky-100",
              }}
            />
            <Kpi
              icon={<FiFileText />}
              tile="bg-white/18 text-white ring-1 ring-white/30"
              bar="bg-sky-200"
              badge={tr("kpi_applicants")}
              badgeTone="bg-white/18 text-white ring-1 ring-white/20"
              gradient="linear-gradient(135deg, rgba(12, 74, 110, 0.92) 0%, rgba(14, 116, 144, 0.85) 55%, rgba(8, 51, 68, 0.94) 100%)"
              glow="bg-teal-300"
              value={totalApps}
              label={tr("kpi_totalApplicants")}
              pct={totalApps ? 100 : 0}
              foot={tr("kpi_acrossJobs")}
              link={{
                href: "/applications",
                text: tr("kpi_review"),
                tone: "text-white hover:text-sky-100",
              }}
            />
            <Kpi
              icon={<FiCheckCircle />}
              tile="bg-white/18 text-white ring-1 ring-white/30"
              bar="bg-emerald-300"
              badge={tr("kpi_today")}
              badgeTone="bg-white/18 text-white ring-1 ring-white/20"
              gradient="linear-gradient(135deg, rgba(6, 78, 92, 0.92) 0%, rgba(5, 122, 110, 0.84) 55%, rgba(4, 59, 64, 0.94) 100%)"
              glow="bg-emerald-300"
              value={completed}
              label={tr("kpi_jobsCompleted")}
              pct={liveApps.length ? (completed / liveApps.length) * 100 : 0}
              foot={completed ? tr("kpi_rateWorkers") : tr("kpi_noneFinished")}
            />
          </div>

          {liveApps.some(
            (a) => a.status === "arrived" && a.completionRequestedAt,
          ) && (
            <Link
              href="/employer-active-work"
              className="flex items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 no-underline hover:bg-amber-50 transition-colors"
            >
              <span className="text-[13.5px] font-medium text-amber-900">
                {tr("aw_pendingBanner", {
                  n: liveApps.filter(
                    (a) => a.status === "arrived" && a.completionRequestedAt,
                  ).length,
                })}
              </span>
              <span className="shrink-0 text-[13px] font-semibold text-brand">
                {tr("aw_reviewBtn")} →
              </span>
            </Link>
          )}

          {stats && (
            <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-7 gap-3">
              {(
                [
                  {
                    label: "kpi_activeJobs",
                    value: stats.activeJobs,
                    href: "/employer-jobs",
                  },
                  {
                    label: "ds_filledJobs",
                    value: stats.filledJobs,
                    href: "/employer-jobs",
                  },
                  {
                    label: "ds_completedJobs",
                    value: stats.completedJobs,
                    href: "/employer-jobs",
                  },
                  {
                    label: "kpi_totalApplicants",
                    value: stats.totalApplications,
                    href: "/applications",
                  },
                  {
                    label: "ds_pending",
                    value: stats.pendingApplications,
                    href: "/applications?tab=new",
                  },
                  {
                    label: "ds_confirmed",
                    value: stats.confirmedWorkers,
                    href: "/applications?tab=confirmed",
                  },
                  {
                    label: "ds_available",
                    value: stats.availableVacancies,
                    href: "/employer-jobs",
                  },
                ] as { label: EmployerKey; value: number; href: string }[]
              ).map((t) => (
                <Link
                  key={t.label}
                  href={t.href}
                  className="hm-glass rounded-xl hover:-translate-y-0.5 hover:bg-white/85 px-3.5 py-3 no-underline transition-all"
                >
                  <span className="block text-[20px] font-semibold text-slate-900 leading-none tabular-nums">
                    {t.value}
                  </span>
                  <span className="mt-1.5 block text-[12px] text-slate-500 truncate">
                    {tr(t.label)}
                  </span>
                </Link>
              ))}
            </div>
          )}

          {/* Quick worker request */}
          <div className="hm-glass rounded-2xl px-5 py-3.5 flex flex-col lg:flex-row lg:items-center gap-3.5">
            <div className="flex items-center gap-2.5 shrink-0">
              <span className="w-8 h-8 rounded-lg bg-brand-light text-brand flex items-center justify-center text-[15px]">
                <FiZap />
              </span>
              <span className="text-[12px] font-semibold text-slate-700 leading-tight uppercase tracking-wide">
                {tr("quick_1")} {tr("quick_2")}
              </span>
            </div>
            <div className="flex-1 flex flex-wrap items-center gap-2">
              {QUICK_TRADES.map((t) => (
                <Link
                  key={t.skill}
                  href={`/post-job?skill=${encodeURIComponent(t.skill)}`}
                  className="hm-glass-subtle inline-flex items-center gap-1.5 rounded-lg hover:bg-brand-light/85 hover:border-brand/30 hover:text-brand text-slate-700 no-underline px-3 py-1.5 text-[12.5px] font-medium transition-colors"
                >
                  <span className="text-slate-400">{t.icon}</span>{" "}
                  {tr(`trade_${t.skill}` as EmployerKey)}
                </Link>
              ))}
              <Link
                href="/post-job"
                className="inline-flex items-center rounded-lg bg-brand-light/90 text-brand hover:bg-brand hover:text-white no-underline px-3.5 py-1.5 text-[12.5px] font-medium lg:ml-auto transition-colors"
              >
                {tr("customSpec")}
              </Link>
            </div>
          </div>

          <div className="grid lg:grid-cols-[1fr_340px] gap-5 items-start">
            {/* Jobs */}
            <section
              id="jobs"
              className="flex flex-col gap-3.5 min-w-0 scroll-mt-20"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="m-0 text-[16px] font-semibold text-slate-900 flex items-center gap-2.5">
                  {tr("yourJobs")}
                  <span className="text-[11px] font-medium rounded-full bg-white/80 border border-slate-200/80 text-slate-700 px-2.5 py-0.5 backdrop-blur-sm">
                    {tr("activeCount", { n: activeJobs })}
                  </span>
                </h2>
                <label className="hm-glass-subtle flex items-center gap-2 rounded-lg px-3 py-1.5 text-[12.5px] text-slate-700">
                  <FiFilter className="text-slate-400" />
                  <select
                    value={tab}
                    onChange={(e) => setTab(e.target.value as JobTab)}
                    className="bg-transparent outline-none font-medium cursor-pointer"
                  >
                    <option value="all">
                      {tr("filter_all", { n: jobs.length })}
                    </option>
                    <option value="active">
                      {tr("filter_active", { n: activeJobs })}
                    </option>
                    <option value="closed">
                      {tr("filter_closed", { n: jobs.length - activeJobs })}
                    </option>
                  </select>
                </label>
              </div>

              {jobs.length === 0 ? (
                <div className="hm-glass rounded-2xl border-dashed border-slate-300/80 p-10 text-center">
                  <span className="w-11 h-11 mx-auto mb-3 rounded-lg bg-brand-light text-brand text-[20px] flex items-center justify-center">
                    <FiBriefcase />
                  </span>
                  <div className="font-semibold text-[15px] text-slate-900">
                    {tr("noJobs")}
                  </div>
                  <div className="text-[13px] text-slate-500 mt-1 mb-4">
                    {tr("noJobsSub")}
                  </div>
                  <Link
                    href="/post-job"
                    className="inline-flex items-center gap-2 bg-brand hover:bg-brand-dark text-white no-underline rounded-lg px-4 py-2 font-medium text-[13px] transition-colors"
                  >
                    <FiPlus /> {tr("postFirst")}
                  </Link>
                </div>
              ) : visibleJobs.length === 0 ? (
                <div className="hm-glass rounded-2xl p-8 text-center text-[13px] text-slate-500">
                  {tr("noMatch")}
                </div>
              ) : (
                visibleJobs.map((job) => {
                  return (
                    <div
                      key={job._id}
                      className="hm-glass rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition-all hover:bg-white/85"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-[11px] font-medium">
                          <span
                            className={`rounded-md px-2 py-0.5 ${STATUS_TONE[jobStatusOf(job.status)]}`}
                          >
                            {tr(STATUS_LABEL[jobStatusOf(job.status)])}
                          </span>
                          {job.isUrgent && (
                            <span className="rounded-md px-2 py-0.5 bg-amber-50 text-amber-700 border border-amber-200/70">
                              {tr("tag_urgent")}
                            </span>
                          )}
                          {job.paymentMethod && (
                            <span className="rounded-md px-2 py-0.5 bg-slate-100 text-slate-600">
                              {payLabel(job.paymentMethod)}
                            </span>
                          )}
                        </div>
                        <h3 className="m-0 mt-2 text-[15px] font-semibold text-slate-900 leading-snug">
                          {loc(job.jobTitle)}
                        </h3>
                        <div className="mt-1.5 flex items-center gap-1.5 text-[12.5px] text-slate-500">
                          <FiMapPin className="text-slate-400 shrink-0" />{" "}
                          <span className="truncate">{loc(job.location)}</span>
                        </div>
                        <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12.5px] text-slate-500">
                          <span>
                            {tr("dailyWage")}{" "}
                            <b className="text-slate-900 font-semibold ml-1">
                              ₹{job.salary}
                            </b>{" "}
                            <span className="text-slate-400">
                              {tr("perWorker")}
                            </span>
                          </span>
                          <span className="flex items-center gap-1.5 text-brand font-medium">
                            <FiUsers />{" "}
                            {trp("applicants", job.applicationCount || 0)}
                          </span>
                          <span className="text-slate-600">
                            {tr("jm_total")}: {job.stats.totalVacancies} ·{" "}
                            {tr("jm_confirmedW")}: {job.stats.confirmedWorkers}{" "}
                            · {tr("jm_available")}:{" "}
                            {job.stats.availableVacancies}
                          </span>
                        </div>
                      </div>
                      <div className="shrink-0 flex sm:flex-col gap-2">
                        <Link
                          href={`/applications?job=${job._id}`}
                          className="flex-1 sm:flex-none flex items-center justify-center gap-1.5 bg-brand hover:bg-brand-dark text-white no-underline rounded-lg px-4 py-2 font-medium text-[13px] transition-colors"
                        >
                          {tr("viewApplicants")} <FiArrowRight />
                        </Link>
                        <Link
                          href={`/employer-jobs/${job._id}`}
                          className="flex-1 sm:flex-none flex items-center justify-center border border-slate-200 hover:bg-slate-50 text-slate-700 no-underline rounded-lg px-4 py-2 font-medium text-[13px] transition-colors"
                        >
                          {tr("jm_view")}
                        </Link>
                      </div>
                    </div>
                  );
                })
              )}

              {/* More hands CTA */}
              <div className="hm-glass rounded-2xl px-5 py-4 flex flex-col sm:flex-row sm:items-center gap-3.5">
                <span className="w-9 h-9 rounded-lg bg-brand-light text-brand text-[16px] flex items-center justify-center shrink-0">
                  <FiPlus />
                </span>
                <div className="flex-1">
                  <div className="font-semibold text-[13.5px] text-slate-900">
                    {tr("moreHands")}
                  </div>
                  <div className="text-[12.5px] text-slate-500 mt-0.5">
                    {tr("moreHandsSub")}
                  </div>
                </div>
                <Link
                  href="/post-job"
                  className="rounded-lg bg-brand-light/90 text-brand hover:bg-brand hover:text-white no-underline px-4 py-2 text-[12.5px] font-medium text-center transition-colors"
                >
                  {tr("postAJob")}
                </Link>
              </div>
            </section>

            {/* Right column */}
            <aside className="flex flex-col gap-4">
              <section
                id="workers"
                className="hm-glass rounded-2xl overflow-hidden scroll-mt-20"
              >
                <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200/60">
                  <h2 className="m-0 text-[14.5px] font-semibold text-slate-900 flex items-center gap-2">
                    {tr("liveRollCall")}{" "}
                    <span className="w-2 h-2 rounded-full bg-emerald-500" />
                  </h2>
                  <span className="text-[12px] font-medium text-brand">
                    {tr("nActive", { n: liveApps.length })}
                  </span>
                </div>
                {liveApps.length === 0 ? (
                  <p className="m-0 px-5 py-5 text-[13px] text-slate-500 leading-relaxed">
                    {tr("rollEmpty")}
                  </p>
                ) : (
                  <div className="divide-y divide-slate-200/60">
                    {liveApps.map((app) => {
                      const st =
                        app.status && STATUS_CONFIG[app.status]
                          ? app.status
                          : "accepted";
                      const sc = STATUS_CONFIG[st];
                      const live =
                        !!app.liveLocation?.updatedAt &&
                        Date.now() - Date.parse(app.liveLocation.updatedAt) <
                          120_000;
                      const wname = app.worker?.name || app.applicantName;
                      return (
                        <button
                          key={app._id}
                          onClick={() => setSelectedApp(app)}
                          className="w-full text-left flex items-center gap-3 px-5 py-3 cursor-pointer hover:bg-white/60 transition-colors"
                        >
                          <span className="relative w-9 h-9 rounded-full bg-white/80 border border-slate-200/80 text-slate-700 text-[12px] font-semibold flex items-center justify-center shrink-0">
                            {initialsOf(wname)}
                            <span
                              className={`absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full border-2 border-white ${live ? "bg-emerald-500" : "bg-slate-300"}`}
                            />
                          </span>
                          <span className="flex-1 min-w-0">
                            <span className="block font-medium text-[13px] text-slate-900 truncate">
                              {wname}
                            </span>
                            <span className="block text-[11.5px] text-slate-500 truncate">
                              {loc(app.job?.jobTitle)}
                            </span>
                          </span>
                          <span className="text-right shrink-0">
                            <span
                              className={`inline-block rounded-md px-2 py-0.5 text-[10.5px] font-medium ${sc.soft} ${sc.text}`}
                            >
                              {tr(`stShort_${st}` as EmployerKey)}
                            </span>
                            <span className="block text-[10.5px] text-slate-400 mt-1">
                              {live ? tr("liveGps") : tr("noGps")} ·{" "}
                              {tr("track")}
                            </span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </section>

              <section className="hm-glass rounded-2xl overflow-hidden">
                <div className="px-5 py-3.5 border-b border-slate-200/60">
                  <h2 className="m-0 text-[14.5px] font-semibold text-slate-900 flex items-center gap-2">
                    <FiBell className="text-brand" /> {tr("recentActivity")}
                  </h2>
                </div>
                {notifications.length === 0 ? (
                  <p className="m-0 px-5 py-5 text-[13px] text-slate-500 leading-relaxed">
                    {tr("activityEmpty")}
                  </p>
                ) : (
                  <div className="p-3.5 flex flex-col gap-2">
                    {notifications.map((n) => (
                      <div
                        key={n.id}
                        className="hm-glass-subtle rounded-xl px-3.5 py-2.5 flex items-start gap-2.5"
                      >
                        <span className={`text-[15px] mt-0.5 ${n.cfg.text}`}>
                          {STATUS_ICON[n.status]}
                        </span>
                        <div className="flex-1 min-w-0">
                          <div className="font-medium text-[13px] text-slate-900">
                            {tr(n.text)}
                          </div>
                          <div className="text-[12px] text-slate-500 mt-0.5 truncate">
                            {n.workerName} · {loc(n.app.job?.jobTitle)}
                          </div>
                          <button
                            onClick={() => {
                              setSelectedApp(n.app);
                              setNotifs((x) => x.filter((i) => i.id !== n.id));
                            }}
                            className="mt-2 bg-brand hover:bg-brand-dark text-white rounded-md px-2.5 py-1 text-[11px] font-medium cursor-pointer transition-colors"
                          >
                            {tr("track")}
                          </button>
                        </div>
                        <button
                          onClick={() =>
                            setNotifs((x) => x.filter((i) => i.id !== n.id))
                          }
                          aria-label={tr("dismiss")}
                          className="text-slate-400 hover:text-slate-600 text-[15px] cursor-pointer"
                        >
                          <FiX />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </aside>
          </div>
        </div>
      )}
    </EmployerShell>
  );
}
