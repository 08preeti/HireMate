"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  FiChevronDown,
  FiMapPin,
  FiPhone,
  FiSearch,
  FiUsers,
  FiX,
} from "react-icons/fi";
import EmployerShell from "@/components/layout/EmployerShell";
import WorkerCharacter, {
  type CharGender,
  type CharKind,
} from "@/components/ui/WorkerCharacter";
import WorkerSpotlight, { type Anchor } from "./WorkerSpotlight";
import { useAuth } from "@/context/AuthContext";
import { useEmployerT, type EmployerKey } from "@/i18n/employerText";
import { getSeenCount } from "@/lib/seenApplications";
import { ApiError } from "@/services/api";
import { getEmployerDashboard, getWorkersList } from "@/services/employer";
import {
  noticeFromSessionUser,
  publishVerificationGate,
} from "@/lib/verificationGate";
import type { WorkerListItem } from "@/types";

type SortKey = "newest" | "rating" | "name";

const POLL_MS = 30_000;
const DAY = 24 * 60 * 60 * 1000;

const initialsOf = (n: string) =>
  n
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase() || "W";
const skillsOf = (w: WorkerListItem) =>
  (w.skills || "")
    .split(/[,/|]/)
    .map((s) => s.trim())
    .filter(Boolean);
const ageOf = (w: WorkerListItem) =>
  w.createdAt ? Date.now() - new Date(w.createdAt).getTime() : Infinity;
const waLink = (phone: string) => {
  const digits = phone.replace(/\D/g, "");
  return `https://wa.me/${digits.length === 10 ? `91${digits}` : digits}`;
};
const showPhone = (phone: string) =>
  /^\+/.test(phone) ? phone : `+91 ${phone}`;

const kindOf = (w: WorkerListItem): CharKind => {
  const t = (w.skills || "").toLowerCase();
  if (/cook|chef|kitchen|रसोई|खाना|आचारी|स्वयंपाक/.test(t)) return "cook";
  if (/driv|चालक|ड्रायव्हर|ड्राइवर/.test(t)) return "driver";
  if (/electric|wire|इलेक्ट्रि|वायरमन/.test(t)) return "electrician";
  return "generic";
};
const genderOf = (w: WorkerListItem): CharGender => {
  if (w.gender === "male" || w.gender === "female") return w.gender;
  const first = (w.name || "").trim().toLowerCase().split(/\s+/)[0] || "";
  if (
    /(bai|devi|kumari|rani|sita|geeta|gita|sunita|anita|kavita|savita|lata|mala|asha|usha|rekha|sneha|pooja|puja|priya|meena|mina|seema|sima|shanti|laxmi|lakshmi|radha|rupali|sapna|nisha|ritu|ee)$/.test(
      first,
    )
  ) {
    return "female";
  }
  return "male";
};

export default function Workers() {
  const { employer } = useAuth();
  const { tr, trp, locale } = useEmployerT();

  const [workers, setWorkers] = useState<WorkerListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [verificationBlocked, setVerificationBlocked] = useState(false);
  const [freshIds, setFreshIds] = useState<Set<string>>(new Set()); // joined while this page was open
  const [bannerOpen, setBannerOpen] = useState(true);
  const [query, setQuery] = useState("");
  const [skill, setSkill] = useState("all");
  const [sort, setSort] = useState<SortKey>("newest");
  const [newApps, setNewApps] = useState(0);
  const [picked, setPicked] = useState<{
    w: WorkerListItem;
    anchor: Anchor;
  } | null>(null);
  const knownIds = useRef<Set<string> | null>(null);

  const load = useCallback(async () => {
    try {
      const data = await getWorkersList();
      const list = data.workers || [];
      if (knownIds.current === null) {
        knownIds.current = new Set(list.map((w) => w._id));
      } else {
        const known = knownIds.current;
        const added = list.filter((w) => !known.has(w._id)).map((w) => w._id);
        if (added.length) {
          added.forEach((id) => known.add(id));
          setFreshIds((prev) => new Set([...prev, ...added]));
          setBannerOpen(true);
        }
      }
      setWorkers(list);
      setFailed(false);
      setVerificationBlocked(false);
    } catch (caught) {
      if (
        caught instanceof ApiError &&
        caught.code === "ACCOUNT_NOT_VERIFIED"
      ) {
        setVerificationBlocked(true);
        setFailed(false);
      } else {
        setFailed(true);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") load();
    }, POLL_MS);
    const onVisible = () => {
      if (document.visibilityState === "visible") load();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [load]);

  useEffect(() => {
    getEmployerDashboard()
      .then((d) =>
        setNewApps(
          Math.max(0, (d.totalApplications || 0) - getSeenCount(employer?._id)),
        ),
      )
      .catch(() => {});
  }, [employer?._id]);

  const skillOptions = useMemo(() => {
    const counts = new Map<string, { label: string; n: number }>();
    workers.forEach((w) =>
      skillsOf(w).forEach((s) => {
        const k = s.toLowerCase();
        counts.set(k, {
          label: counts.get(k)?.label ?? s,
          n: (counts.get(k)?.n ?? 0) + 1,
        });
      }),
    );
    return [...counts.entries()]
      .sort((a, b) => b[1].n - a[1].n)
      .slice(0, 12)
      .map(([key, v]) => ({ key, label: v.label }));
  }, [workers]);

  const stats = useMemo(() => {
    const busy = workers.filter((w) => w.busy).length;
    return {
      total: workers.length,
      week: workers.filter((w) => ageOf(w) < 7 * DAY).length,
      busy,
      available: workers.length - busy,
    };
  }, [workers]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = workers.filter((w) => {
      if (
        skill !== "all" &&
        !skillsOf(w).some((s) => s.toLowerCase() === skill)
      )
        return false;
      return (
        !q ||
        [w.name, w.phone, w.skills, w.location]
          .join(" ")
          .toLowerCase()
          .includes(q)
      );
    });
    return list.sort((a, b) => {
      if (sort === "rating")
        return (
          (b.rating || 0) - (a.rating || 0) ||
          (b.totalReviews || 0) - (a.totalReviews || 0)
        );
      if (sort === "name") return a.name.localeCompare(b.name);
      return (b.createdAt || "").localeCompare(a.createdAt || "");
    });
  }, [workers, query, skill, sort]);

  const joinedLabel = (w: WorkerListItem) => {
    if (!w.createdAt) return "";
    const d = new Date(w.createdAt);
    return d.toDateString() === new Date().toDateString()
      ? tr("ws_joinedToday")
      : tr("ws_joinedOn", {
          date: d.toLocaleDateString(locale, {
            day: "numeric",
            month: "short",
            year: "numeric",
          }),
        });
  };

  const openWorker = (w: WorkerListItem, el: HTMLElement) => {
    const r = el.getBoundingClientRect();
    setPicked({
      w,
      anchor: { left: r.left, top: r.top, width: r.width, height: r.height },
    });
  };

  const statCards: { key: EmployerKey; value: number; tone: string }[] = [
    {
      key: "ws_total",
      value: stats.total,
      tone: "bg-brand-light text-brand",
    },
    {
      key: "ws_newWeek",
      value: stats.week,
      tone: "bg-sky-50 text-sky-700",
    },
    {
      key: "ws_available",
      value: stats.available,
      tone: "bg-emerald-50 text-emerald-700",
    },
    {
      key: "ws_busy",
      value: stats.busy,
      tone: "bg-amber-50 text-amber-700",
    },
  ];

  return (
    <EmployerShell applicationBadge={newApps}>
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-6 flex flex-col gap-5">
        <div>
          <h1 className="m-0 text-[20px] sm:text-[22px] font-semibold text-slate-900 tracking-tight">
            {tr("ws_title")}
          </h1>
          <p className="m-0 mt-1 text-[13.5px] text-slate-500 max-w-[680px]">
            {tr("ws_sub")}
          </p>
        </div>

        {freshIds.size > 0 && bannerOpen && (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-[13.5px] font-medium text-emerald-800">
            <span className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />{" "}
              {trp("ws_newBanner", freshIds.size)}
            </span>
            <button
              onClick={() => setBannerOpen(false)}
              className="flex items-center gap-1.5 text-[12.5px] font-medium text-emerald-700 cursor-pointer"
            >
              <FiX /> {tr("ws_dismiss")}
            </button>
          </div>
        )}

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          {statCards.map((c) => (
            <div
              key={c.key}
              className="hm-glass rounded-2xl px-4 py-3.5 flex items-center gap-3"
            >
              <span
                className={`w-9 h-9 rounded-lg text-[16px] flex items-center justify-center shrink-0 ${c.tone}`}
              >
                <FiUsers />
              </span>
              <div className="min-w-0">
                <div className="text-[20px] font-semibold text-slate-900 leading-none tabular-nums">
                  {c.value}
                </div>
                <div className="mt-1 text-[12px] text-slate-500 truncate">
                  {tr(c.key)}
                </div>
              </div>
            </div>
          ))}
        </div>

        <div className="hm-glass rounded-2xl p-4 flex flex-col gap-3">
          <div className="flex flex-col md:flex-row gap-2.5">
            <label className="flex-1 flex items-center gap-2 h-10 rounded-lg border border-slate-200 px-3 focus-within:border-brand focus-within:ring-2 focus-within:ring-brand/15 transition-colors">
              <FiSearch className="text-slate-400 shrink-0" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={tr("ws_searchPh")}
                className="flex-1 min-w-0 bg-transparent text-[13.5px] text-slate-800 placeholder:text-slate-400 outline-none"
              />
            </label>
            <div className="relative md:w-[220px]">
              <select
                value={sort}
                onChange={(e) => setSort(e.target.value as SortKey)}
                className="w-full h-10 appearance-none rounded-lg border border-slate-200 bg-white px-3 pr-9 text-[13.5px] text-slate-700 outline-none focus:border-brand focus:ring-2 focus:ring-brand/15"
              >
                <option value="newest">{tr("ws_sort_newest")}</option>
                <option value="rating">{tr("ws_sort_rating")}</option>
                <option value="name">{tr("ws_sort_name")}</option>
              </select>
              <FiChevronDown className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" />
            </div>
          </div>
          {skillOptions.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {[{ key: "all", label: tr("ws_allSkills") }, ...skillOptions].map(
                (o) => (
                  <button
                    key={o.key}
                    onClick={() => setSkill(o.key)}
                    className={`rounded-lg px-3 py-1 text-[12.5px] font-medium cursor-pointer transition-colors ${skill === o.key ? "bg-brand text-white" : "border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100"}`}
                  >
                    {o.label}
                  </button>
                ),
              )}
            </div>
          )}
        </div>

        {loading ? (
          <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4 animate-pulse">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="h-[190px] rounded-2xl bg-slate-200" />
            ))}
          </div>
        ) : verificationBlocked ? (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-8 text-center">
            <p className="m-0 text-[15px] font-semibold text-amber-950">
              Account verification is required before browsing and hiring
              workers.
            </p>
            <p className="m-0 mt-1 text-[13px] text-amber-800">
              Complete your company profile, address, and government ID
              verification first.
            </p>
            <button
              type="button"
              onClick={() => {
                if (employer)
                  publishVerificationGate(
                    noticeFromSessionUser(employer, "employer"),
                  );
              }}
              className="mt-4 h-9 cursor-pointer rounded-lg bg-[#0b2a5c] px-4 text-[13px] font-semibold text-white hover:bg-[#09214a]"
            >
              Check verification status
            </button>
          </div>
        ) : failed && workers.length === 0 ? (
          <div className="rounded-xl bg-white border border-dashed border-slate-300 p-10 text-center">
            <p className="m-0 text-[14px] text-slate-500">{tr("ws_failed")}</p>
            <button
              onClick={() => {
                setLoading(true);
                load();
              }}
              className="mt-3 rounded-lg bg-brand hover:bg-brand-dark text-white px-4 py-2 text-[13px] font-medium cursor-pointer transition-colors"
            >
              {tr("ws_retry")}
            </button>
          </div>
        ) : visible.length === 0 ? (
          <div className="rounded-xl bg-white border border-dashed border-slate-300 p-10 text-center text-[14px] text-slate-500">
            {workers.length === 0 ? tr("ws_none") : tr("ws_noMatch")}
          </div>
        ) : (
          <>
            <div className="text-[13px] text-slate-500 -mb-2">
              {tr("ws_showing", { a: visible.length, b: workers.length })}
            </div>
            <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
              {visible.map((w) => {
                const fresh = freshIds.has(w._id);
                const isNew = fresh || ageOf(w) < 2 * DAY;
                const skills = skillsOf(w);
                const phone = w.phone || "";
                return (
                  <div
                    key={w._id}
                    role="button"
                    tabIndex={0}
                    onClick={(e) => openWorker(w, e.currentTarget)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        openWorker(w, e.currentTarget);
                      }
                    }}
                    className={`hm-glass cursor-pointer transition-all hover:-translate-y-0.5 hover:bg-white/85 rounded-2xl p-4 sm:p-5 flex flex-col gap-3 ${fresh ? "border-emerald-300 ring-2 ring-emerald-100" : ""}`}
                  >
                    <div className="flex items-start gap-3">
                      <span className="w-11 h-11 rounded-lg bg-slate-100 border border-slate-200/70 text-slate-700 text-[14px] font-semibold flex items-center justify-center shrink-0">
                        {initialsOf(w.name)}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-[15.5px] font-semibold text-slate-900 truncate">
                            {w.name}
                          </span>
                          {isNew && (
                            <span className="text-[10.5px] font-medium rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200/70 px-2 py-0.5">
                              {tr("ws_badgeNew")}
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 text-[12px] text-slate-500">
                          {w.rating ? (
                            <>
                              ★ {w.rating.toFixed(1)}
                              {w.totalReviews
                                ? ` ${tr("shiftsN", { n: w.totalReviews })}`
                                : ""}
                            </>
                          ) : (
                            <>★ {tr("isNew")}</>
                          )}
                        </div>
                      </div>
                      <span
                        className={`shrink-0 rounded-md px-2 py-0.5 text-[11px] font-medium ${w.busy ? "bg-amber-50 text-amber-700 border border-amber-200/70" : "bg-emerald-50 text-emerald-700 border border-emerald-200/70"}`}
                      >
                        {w.busy ? tr("ws_busy") : tr("ws_available")}
                      </span>
                    </div>

                    <div className="flex flex-wrap gap-1.5 min-h-[26px]">
                      {skills.length > 0 ? (
                        skills.slice(0, 4).map((s) => (
                          <span
                            key={s}
                            className="rounded-md border border-slate-200 bg-slate-50 text-slate-600 text-[12px] font-medium px-2 py-0.5"
                          >
                            {s}
                          </span>
                        ))
                      ) : (
                        <span className="text-[12px] text-slate-400">
                          {tr("ws_noSkills")}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 text-[12.5px] text-slate-500">
                      <FiMapPin className="text-slate-400 shrink-0" />
                      <span className="truncate">
                        {w.location || tr("ws_noLocation")}
                      </span>
                    </div>

                    <div className="mt-auto pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                      <span className="text-[11.5px] text-slate-400">
                        {joinedLabel(w)}
                      </span>
                      {phone && (
                        <div className="flex gap-2">
                          <a
                            href={`tel:${phone}`}
                            onClick={(e) => e.stopPropagation()}
                            aria-label={showPhone(phone)}
                            className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[12.5px] font-medium text-slate-700 no-underline flex items-center gap-1.5 transition-colors"
                          >
                            <FiPhone /> {tr("callNow")}
                          </a>
                          <a
                            href={waLink(phone)}
                            target="_blank"
                            rel="noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="h-8 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[12.5px] font-medium no-underline flex items-center transition-colors"
                          >
                            {tr("whatsapp")}
                          </a>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      {picked && (
        <WorkerSpotlight
          key={picked.w._id}
          anchor={picked.anchor}
          kind={kindOf(picked.w)}
          gender={genderOf(picked.w)}
          onClose={() => setPicked(null)}
        >
          {(() => {
            const w = picked.w;
            const phone = w.phone || "";
            const skills = skillsOf(w);
            return (
              <div className="flex flex-col gap-4">
                <div className="flex items-start gap-3.5">
                  <span className="w-12 h-12 rounded-xl bg-brand-light text-brand border border-brand/20 text-[16px] font-semibold flex items-center justify-center shrink-0">
                    {initialsOf(w.name)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-[17px] font-semibold text-slate-900 break-words">
                      {w.name}
                    </div>
                    <div className="mt-0.5 text-[12.5px] text-slate-500">
                      {w.rating ? (
                        <>
                          ★ {w.rating.toFixed(1)}
                          {w.totalReviews
                            ? ` ${tr("shiftsN", { n: w.totalReviews })}`
                            : ""}
                        </>
                      ) : (
                        <>★ {tr("isNew")}</>
                      )}
                    </div>
                  </div>
                  <button
                    onClick={() => setPicked(null)}
                    aria-label={tr("ws_dismiss")}
                    className="text-slate-400 hover:text-slate-600 text-[18px] cursor-pointer"
                  >
                    <FiX />
                  </button>
                </div>
                <span
                  className={`self-start rounded-md px-2 py-0.5 text-[11.5px] font-medium ${w.busy ? "bg-amber-50 text-amber-700 border border-amber-200/70" : "bg-emerald-50 text-emerald-700 border border-emerald-200/70"}`}
                >
                  {w.busy ? tr("ws_busy") : tr("ws_available")}
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {skills.length > 0 ? (
                    skills.map((s) => (
                      <span
                        key={s}
                        className="rounded-md border border-slate-200 bg-slate-50 text-slate-700 text-[12.5px] font-medium px-2.5 py-0.5"
                      >
                        {s}
                      </span>
                    ))
                  ) : (
                    <span className="text-[13px] text-slate-400">
                      {tr("ws_noSkills")}
                    </span>
                  )}
                </div>
                <div className="flex items-start gap-2 text-[13.5px] text-slate-600">
                  <FiMapPin className="mt-0.5 text-slate-400 shrink-0" />
                  <span>{w.location || tr("ws_noLocation")}</span>
                </div>
                {phone && (
                  <div className="flex items-center gap-2 text-[13.5px] text-slate-600">
                    <FiPhone className="text-slate-400 shrink-0" />
                    <span>{showPhone(phone)}</span>
                  </div>
                )}
                <div className="text-[12px] text-slate-400">
                  {joinedLabel(w)}
                </div>
                {phone && (
                  <div className="flex gap-2.5 pt-1">
                    <a
                      href={`tel:${phone}`}
                      className="flex-1 h-10 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[13px] font-medium text-slate-700 no-underline flex items-center justify-center gap-2 transition-colors"
                    >
                      <FiPhone /> {tr("callNow")}
                    </a>
                    <a
                      href={waLink(phone)}
                      target="_blank"
                      rel="noreferrer"
                      className="flex-1 h-10 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[13px] font-medium no-underline flex items-center justify-center transition-colors"
                    >
                      {tr("whatsapp")}
                    </a>
                  </div>
                )}
              </div>
            );
          })()}
        </WorkerSpotlight>
      )}
    </EmployerShell>
  );
}
