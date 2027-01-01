import type { UserRole } from "@/types";

export const ROLE_LOGIN: Record<UserRole, string> = {
  worker: "/worker-login",
  employer: "/employer-login",
};

export const ROLE_HOME: Record<UserRole, string> = {
  worker: "/worker-dashboard",
  employer: "/employer-dashboard",
};

export const ROLE_SELECT = "/";

export const STANDALONE_PATHS: readonly string[] = [
  ROLE_SELECT,
  "/worker-login",
  "/worker-register",
  "/employer-login",
  "/employer-register",
  "/employer-forgot-password",
  "/employer-reset-password",
];
export const isStandalonePath = (pathname: string): boolean =>
  STANDALONE_PATHS.includes(pathname);
export const SHELL_PATHS: string[] = [
  "/ai-suggestions",
  "/employer-dashboard",
  "/post-job",
  "/applications",
  "/workers",
  "/employer-jobs",
  "/employer-active-work",
  "/employer-completed-work",
  "/employer-notifications",
  "/employer-profile",
  "/employer-reports",
];
