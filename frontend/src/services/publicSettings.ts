import api from "./api";

export interface PublicJobCategory {
  name: string;
  slug: string;
  /** Admin-chosen type (group) the category is listed under; empty means use the built-in grouping. */
  type?: string;
  imageUrl?: string | null;
  imageVersion?: number;
}

/** What GET /api/public/settings returns: the parts of Admin Settings the app needs at runtime. */
export interface PublicSettings {
  platform: { name: string; supportEmail: string };
  maintenance: { enabled: boolean; message: string };
  jobCategories: PublicJobCategory[];
  languages: string[];
  /** The enabled languages the app has translations for (en / hi / mr). */
  languageCodes: string[];
  jarvis: { enabled: boolean; voiceEnabled: boolean };
}

export function fetchPublicSettings(): Promise<PublicSettings> {
  return api.get<PublicSettings>("/api/public/settings");
}

export function fetchPublicJobCategories(): Promise<{ categories: PublicJobCategory[] }> {
  return api.get<{ categories: PublicJobCategory[] }>("/api/public/job-categories");
}
