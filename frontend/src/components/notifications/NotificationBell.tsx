"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { runOptimistic } from "@/lib/optimistic";
import { useRouter } from "next/navigation";
import { FiBell } from "react-icons/fi";
import NotificationPanel from "./NotificationPanel";
import { toast } from "@/components/ui/Toast";
import {
  FOCUS_RECORD_EVENT,
  NOTIFICATIONS_CHANGED,
  NOTIFICATION_EVENT,
} from "@/lib/notificationEvents";
import { targetFor } from "@/lib/notificationTargets";
import { openNotificationStream } from "@/services/notificationStream";
import { useLanguage } from "@/context/LanguageContext";
import {
  deleteNotification,
  getNotifications,
  getUnreadCount,
  markAllNotificationsRead,
  markNotificationRead,
} from "@/services/notifications";
import type { AppNotification, NotificationFilter, UserRole } from "@/types";

const POLL_MS = 5_000;

export { targetFor };

export default function NotificationBell({
  role,
  onUnreadChange,
  tone = "dark",
  themed = false,
}: {
  role: UserRole;
  onUnreadChange?: (count: number) => void;
  tone?: "dark" | "light";
  themed?: boolean;
}) {
  const router = useRouter();
  const { language } = useLanguage();
  const L = (en: string, hi: string, mr: string) =>
    language === "hi" ? hi : language === "mr" ? mr : en;

  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState<NotificationFilter>("all");
  const [items, setItems] = useState<AppNotification[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [unread, setUnread] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);

  // Mirrors of state, so the single long-lived interval/listeners never read stale values.
  const openRef = useRef(false);
  const filterRef = useRef<NotificationFilter>("all");
  const pageRef = useRef(1);
  const unreadRef = useRef(0);
  useEffect(() => {
    openRef.current = open;
    filterRef.current = filter;
    pageRef.current = page;
  });

  const countSeq = useRef(0);
  const listSeq = useRef(0);
  const countBusy = useRef(false);
  const listBusy = useRef(false);
  const pendingWrites = useRef(0);
  const writeVersion = useRef(0);
  const mounted = useRef(true);
  const failing = useRef(false);
  const streamUp = useRef(false);
  const skipTicks = useRef(0);
  const seenIds = useRef(new Set<string>());

  const onUnreadChangeRef = useRef(onUnreadChange);
  useEffect(() => {
    onUnreadChangeRef.current = onUnreadChange;
  });

  const setUnreadCount = useCallback((n: number) => {
    unreadRef.current = n;
    setUnread(n);
    onUnreadChangeRef.current?.(n);
  }, []);

  const reportFailure = useCallback((what: string, err: unknown) => {
    if (failing.current) return; // log once per outage, not every 5s
    failing.current = true;
    console.error(`[notifications] ${what} failed:`, err);
  }, []);

  const loadList = useCallback(
    async (f: NotificationFilter, p: number) => {
      const id = ++listSeq.current;
      const version = writeVersion.current;
      listBusy.current = true;
      setLoading(true);
      try {
        const d = await getNotifications(f, p);
        failing.current = false;
        if (id !== listSeq.current || !mounted.current) return;
        if (pendingWrites.current > 0 || writeVersion.current !== version)
          return; // raced a write; resync follows
        setItems((prev) =>
          p === 1
            ? d.notifications
            : [
                ...prev,
                ...d.notifications.filter(
                  (n) => !prev.some((x) => x._id === n._id),
                ),
              ],
        );
        setPage(p);
        setHasMore(d.hasMore);
        setUnreadCount(d.unreadCount);
      } catch (err) {
        reportFailure("load", err);
      } finally {
        if (id === listSeq.current) {
          listBusy.current = false;
          if (mounted.current) setLoading(false);
        }
      }
    },
    [setUnreadCount, reportFailure],
  );

  const fetchCount = useCallback(
    async (force = false) => {
      if (countBusy.current && !force) return;
      const id = ++countSeq.current;
      const version = writeVersion.current;
      countBusy.current = true;
      try {
        const { unreadCount } = await getUnreadCount();
        failing.current = false;
        if (id !== countSeq.current || !mounted.current) return;
        if (pendingWrites.current > 0 || writeVersion.current !== version)
          return;
        const changed = unreadCount !== unreadRef.current;
        setUnreadCount(unreadCount);
        if (changed && openRef.current) void loadList(filterRef.current, 1);
      } catch (err) {
        reportFailure("unread-count", err);
      } finally {
        if (id === countSeq.current) countBusy.current = false;
      }
    },
    [loadList, setUnreadCount, reportFailure],
  );

  const refreshNow = useCallback(() => {
    if (document.hidden || pendingWrites.current > 0) return;
    if (openRef.current && pageRef.current === 1) {
      if (!listBusy.current) void loadList(filterRef.current, 1);
    } else {
      void fetchCount();
    }
  }, [loadList, fetchCount]);

  const tick = useCallback(() => {
    if (streamUp.current) {
      skipTicks.current = (skipTicks.current + 1) % 6;
      if (skipTicks.current !== 0) return;
    }
    refreshNow();
  }, [refreshNow]);

  useEffect(() => {
    mounted.current = true;
    refreshNow();
    const timer = setInterval(tick, POLL_MS);
    const onVisible = () => {
      if (!document.hidden) refreshNow();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", refreshNow);
    return () => {
      mounted.current = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", refreshNow);
    };
  }, [tick, refreshNow]);

  useEffect(() => {
    const close = openNotificationStream({
      onOpen: () => {
        streamUp.current = true;
        refreshNow();
      },
      onClose: () => {
        streamUp.current = false;
      },
      onNotification: (n) => {
        if (!mounted.current || seenIds.current.has(n._id)) return;
        seenIds.current.add(n._id);
        void fetchCount(true);
        if (openRef.current) void loadList(filterRef.current, 1);
        window.dispatchEvent(
          new CustomEvent(NOTIFICATION_EVENT, { detail: n }),
        );
        toast(n.message ? `${n.title}: ${n.message}` : n.title, "info", 5000);
      },
    });
    return close;
  }, [fetchCount, loadList, refreshNow]);

  useEffect(() => {
    const onChanged = () => {
      void fetchCount(true);
      if (openRef.current) void loadList(filterRef.current, 1);
    };
    window.addEventListener(NOTIFICATIONS_CHANGED, onChanged);
    return () => window.removeEventListener(NOTIFICATIONS_CHANGED, onChanged);
  }, [fetchCount, loadList]);

  useEffect(() => {
    if (open) void loadList(filter, 1);
  }, [open, filter, loadList]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node))
        setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const resync = useCallback(() => {
    void fetchCount(true);
    if (openRef.current) void loadList(filterRef.current, 1);
  }, [fetchCount, loadList]);

  const write = (
    action: () => Promise<unknown>,
    what: string,
    rollback?: () => void,
  ) => {
    pendingWrites.current += 1;
    writeVersion.current += 1;
    action()
      .catch((err) => {
        console.error(`[notifications] ${what} failed:`, err);
        rollback?.();
        toast(`Could not ${what}. Please try again.`, "error");
      })
      .finally(() => {
        pendingWrites.current -= 1;
        writeVersion.current += 1;
        if (mounted.current) resync();
      });
  };

  const openItem = (n: AppNotification) => {
    if (!n.isRead) {
      const prevItems = items;
      const prevCount = unreadRef.current;
      void runOptimistic({
        apply: () => {
          setItems((prev) =>
            prev.map((x) => (x._id === n._id ? { ...x, isRead: true } : x)),
          );
          setUnreadCount(Math.max(0, prevCount - 1));
        },
        commit: () =>
          new Promise<void>((resolve, reject) => {
            write(
              () =>
                markNotificationRead(n._id).then(
                  () => resolve(),
                  (err) => {
                    reject(err);
                    throw err;
                  },
                ),
              "mark read",
            );
          }),
        rollback: () => {
          if (!mounted.current) return;
          setItems(prevItems);
          setUnreadCount(prevCount);
        },
      });
    }
    setOpen(false);
    router.push(targetFor(role, n));
    setTimeout(() => window.dispatchEvent(new Event(FOCUS_RECORD_EVENT)), 0);
  };

  const markAll = () => {
    const prevItems = items;
    const prevCount = unreadRef.current;
    void runOptimistic({
      apply: () => {
        setItems((prev) => prev.map((x) => ({ ...x, isRead: true })));
        setUnreadCount(0);
      },
      commit: () =>
        new Promise<void>((resolve, reject) => {
          write(
            () =>
              markAllNotificationsRead().then(
                () => resolve(),
                (err) => {
                  reject(err);
                  throw err;
                },
              ),
            "mark all read",
          );
        }),
      rollback: () => {
        if (!mounted.current) return;
        setItems(prevItems);
        setUnreadCount(prevCount);
      },
    });
  };

  const dismiss = (n: AppNotification) => {
    setItems((prev) => prev.filter((x) => x._id !== n._id));
    if (!n.isRead) setUnreadCount(Math.max(0, unreadRef.current - 1));
    write(() => deleteNotification(n._id), "delete");
  };

  const changeFilter = (f: NotificationFilter) => {
    if (f === filter) return;
    setItems([]);
    setFilter(f);
  };

  return (
    <div ref={rootRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={L("Notifications", "सूचनाएं", "सूचना")}
        aria-haspopup="dialog"
        aria-expanded={open}
        className={`relative flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg text-[18px] transition-colors ${
          themed
            ? "text-[var(--w-text-secondary)] hover:bg-[var(--w-surface-subtle)] hover:text-[var(--w-text)]"
            : tone === "light"
              ? "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
              : "rounded-full text-[19px] text-white hover:bg-white/10"
        }`}
      >
        <FiBell />
        {unread > 0 && (
          <span
            className={`absolute -right-0.5 -top-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full border-2 px-1 text-[10px] font-bold leading-none text-white ${
              themed
                ? "border-[var(--w-header)] bg-[#dc2626]"
                : tone === "light"
                  ? "border-white bg-red-600"
                  : "border-[#0b1f47] bg-[#ff4757]"
            }`}
          >
            {unread > 99 ? "99+" : unread}
          </span>
        )}
      </button>
      <NotificationPanel
        open={open}
        items={items}
        loading={loading}
        hasMore={hasMore}
        filter={filter}
        unreadCount={unread}
        themed={themed}
        L={L}
        onFilter={changeFilter}
        onMarkAll={markAll}
        onLoadMore={() => loadList(filter, page + 1)}
        onOpenItem={openItem}
        onDismissItem={dismiss}
      />
    </div>
  );
}
