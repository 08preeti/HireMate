// Per-role presentation for the single shared JARVIS. The HUD, orb, voice and confirmation flow are
// identical for every role; only the strings below (and the "brain" that answers) change with the role.
import { adminRoleLabel, adminSuggestions } from "@/lib/adminAssistantEngine";
import { canManageUsers } from "@/lib/adminAssistantKnowledge";
import type { AdminUser } from "@/types/admin";
import type { AssistantRole } from "@/types/assistant";

export interface JarvisRoleProfile {
  /** Small badge next to the JARVIS name in the HUD. */
  badge: string;
  /** Quick-suggestion chips under the dialogue. */
  suggestions: string[];
  inputPlaceholder: string;
  listenHint: string;
  languageTag: string;
  /** Worker / Employer get the weather pill; Admin shows its account label instead. */
  showWeather: boolean;
  statusLabel: string;
}

const WORKER: JarvisRoleProfile = {
  badge: "Personal Companion",
  suggestions: ["Show jobs near me", "Check my applications", "Mera experience 3 saal kar do", "Today's weather"],
  inputPlaceholder: "Ask in Hindi, Marathi, or English...",
  listenHint: "Speak in Hindi, Marathi, or English",
  languageTag: "Hi · Mr · En",
  showWeather: true,
  statusLabel: "",
};

const EMPLOYER: JarvisRoleProfile = {
  ...WORKER,
  badge: "Contractor Recruiter",
  suggestions: ["Review applicants", "Show active jobs", "Help me post a job", "Compare candidate profiles"],
};

export function getJarvisRoleProfile(
  role: AssistantRole,
  opts: { admin?: AdminUser | null; pathname?: string } = {},
): JarvisRoleProfile {
  if (role === "admin") {
    const admin = opts.admin ?? null;
    return {
      badge: admin ? (admin.accountType === "super_admin" ? "Super Admin Assistant" : "Staff Admin Assistant") : "Admin Sign-in Help",
      suggestions: adminSuggestions(admin, opts.pathname ?? ""),
      inputPlaceholder: admin ? "Ask about the platform or an admin task" : "Ask about signing in",
      listenHint: "Speak in English",
      languageTag: "En",
      showWeather: false,
      statusLabel: `${adminRoleLabel(admin)} · ${canManageUsers(admin) ? "confirms before changes" : "read-only"}`,
    };
  }
  return role === "employer" ? EMPLOYER : WORKER;
}