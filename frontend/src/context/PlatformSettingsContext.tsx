"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  fetchPublicSettings,
  type PublicJobCategory,
  type PublicSettings,
} from "@/services/publicSettings";
import { PLATFORM_REFRESH_EVENT } from "@/lib/platformEvents";
import type { Language } from "@/types";

const ALL_LANGUAGES: readonly Language[] = ["en", "hi", "mr"];
const POLL_MS = 60_000;
const POLL_MAINTENANCE_MS = 20_000;

/** Used only until the server answers, or if it cannot be reached (then nothing is switched off). */
const FALLBACK_CATEGORIES = [
  "Cook",
  "Driver",
  "Plumber",
  "Electrician",
  "Security Guard",
  "Housekeeping",
  "Delivery",
  "Construction",
  "Helper",
  "Other",
].map((name) => ({ name, slug: name.toLowerCase().replace(/\s+/g, "-"), imageUrl: null }));

interface PlatformSettingsValue {
  /** True once the first request has finished (successfully or not). */
  ready: boolean;
  platformName: string;
  supportEmail: string;
  maintenance: { enabled: boolean; message: string };
  /** Active job categories, exactly as managed in Admin Settings. */
  jobCategories: PublicJobCategory[];
  /** Enabled languages the app can show. Never empty. */
  languageCodes: Language[];
  /** JARVIS is on, and the platform is not in maintenance. */
  jarvisEnabled: boolean;
  /** JARVIS voice is on (implies jarvisEnabled). */
  voiceEnabled: boolean;
  refresh: () => Promise<void>;
}

const DEFAULTS: PlatformSettingsValue = {
  ready: false,
  platformName: "HireMate",
  supportEmail: "",
  maintenance: { enabled: false, message: "" },
  jobCategories: FALLBACK_CATEGORIES,
  languageCodes: [...ALL_LANGUAGES],
  jarvisEnabled: false,
  voiceEnabled: false,
  refresh: async () => {},
};

const PlatformSettingsContext = createContext<PlatformSettingsValue>(DEFAULTS);

const isLanguage = (value: string): value is Language =>
  (ALL_LANGUAGES as readonly string[]).includes(value);

export function PlatformSettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<PublicSettings | null>(null);
  const [ready, setReady] = useState(false);
  const inFlight = useRef<Promise<void> | null>(null);

  const refresh = useCallback((): Promise<void> => {
    if (inFlight.current) return inFlight.current;
    const run = fetchPublicSettings()
      .then((next) => setSettings(next))
      .catch(() => {
        /* keep what we have: an unreachable server must never switch features off */
      })
      .finally(() => {
        setReady(true);
        inFlight.current = null;
      });
    inFlight.current = run;
    return run;
  }, []);

  const maintenanceOn = settings?.maintenance.enabled === true;

  useEffect(() => {
    void refresh();
    const onFocus = () => void refresh();
    const onEvent = () => void refresh();
    window.addEventListener("focus", onFocus);
    window.addEventListener(PLATFORM_REFRESH_EVENT, onEvent);
    return () => {
      window.removeEventListener("focus", onFocus);
      window.removeEventListener(PLATFORM_REFRESH_EVENT, onEvent);
    };
  }, [refresh]);

  useEffect(() => {
    const timer = window.setInterval(
      () => {
        if (document.visibilityState === "visible") void refresh();
      },
      maintenanceOn ? POLL_MAINTENANCE_MS : POLL_MS,
    );
    return () => window.clearInterval(timer);
  }, [refresh, maintenanceOn]);

  const value = useMemo<PlatformSettingsValue>(() => {
    if (!settings) return { ...DEFAULTS, ready, refresh };
    const codes = settings.languageCodes.filter(isLanguage);
    return {
      ready,
      platformName: settings.platform.name || DEFAULTS.platformName,
      supportEmail: settings.platform.supportEmail,
      maintenance: settings.maintenance,
      jobCategories: settings.jobCategories,
      languageCodes: codes.length ? codes : ["en"],
      jarvisEnabled: !settings.maintenance.enabled && settings.jarvis.enabled,
      voiceEnabled:
        !settings.maintenance.enabled && settings.jarvis.enabled && settings.jarvis.voiceEnabled,
      refresh,
    };
  }, [settings, ready, refresh]);

  // Before the first answer JARVIS stays hidden (no flash); if the server was unreachable it stays on.
  const resolved = useMemo<PlatformSettingsValue>(
    () =>
      !settings && ready ? { ...value, jarvisEnabled: true, voiceEnabled: true } : value,
    [value, settings, ready],
  );

  return (
    <PlatformSettingsContext.Provider value={resolved}>{children}</PlatformSettingsContext.Provider>
  );
}

export function usePlatformSettings(): PlatformSettingsValue {
  return useContext(PlatformSettingsContext);
}
