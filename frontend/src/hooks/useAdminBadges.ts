"use client";

import { useCallback, useEffect, useState } from "react";
import { portalBadgesApi } from "@/services/adminPortalApi";
import type { PortalBadges } from "@/types/adminPortal";

const REFRESH_EVENT = "hiremate:admin-badges-refresh";
const POLL_MS = 60_000;

/** Call after anything that changes a pending count (bulk actions, deciding a report). */
export function refreshAdminBadges(): void {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(REFRESH_EVENT));
}

/** Pending counts for the sidebar. Only keys the server allows this admin to see are present. */
export function useAdminBadges(enabled: boolean): PortalBadges {
  const [badges, setBadges] = useState<PortalBadges>({});

  const load = useCallback(async () => {
    try {
      const response = await portalBadgesApi.get();
      setBadges(response.data ?? {});
    } catch {
      // Badges are a convenience; keep the last known counts if a refresh fails.
    }
  }, []);

  useEffect(() => {
    if (!enabled) return;
    void load();
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, POLL_MS);
    const onRefresh = () => void load();
    window.addEventListener(REFRESH_EVENT, onRefresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener(REFRESH_EVENT, onRefresh);
    };
  }, [enabled, load]);

  return badges;
}
