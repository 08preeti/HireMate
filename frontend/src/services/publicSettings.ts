import api from "./api";

/** What GET /api/public/settings returns: the parts of Admin Settings the app needs at runtime. */
export interface PublicSettings {
  platform: { name: string; supportEmail: string };
  maintenance: { enabled: boolean; message: string };
  jobCategories: { name: string; slug: string }[];
  languages: string[];
  /** The enabled languages the app has translations for (en / hi / mr). */
  languageCodes: string[];
  jarvis: { enabled: boolean; voiceEnabled: boolean };
}

export function fetchPublicSettings(): Promise<PublicSettings> {
  return api.get<PublicSettings>("/api/public/settings");
}
