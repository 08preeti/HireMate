/** api.ts fires this when a call answers 503 MAINTENANCE_MODE / JARVIS_*, so the UI re-reads the platform settings at once. */
export const PLATFORM_REFRESH_EVENT = "hiremate:platform-refresh";
