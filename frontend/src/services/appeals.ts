import api from "./api";

export interface MyAppeal {
  reference: string;
  status: "open" | "under_review" | "resolved" | "rejected";
  message: string;
  submittedAt: string;
  decision: "approved" | "denied" | null;
  decidedAt: string | null;
  /** Written by the admin for the user. */
  decisionNote: string;
}

export interface AppealState {
  suspended: boolean;
  suspendedAt: string | null;
  canAppeal: boolean;
  reason: "not_suspended" | "pending" | "cooldown" | null;
  retryAt?: string;
  appeal: MyAppeal | null;
}

export const APPEAL_MIN_CHARS = 20;
export const APPEAL_MAX_CHARS = 2000;

export const getMyAppeal = (): Promise<AppealState> => api.get<AppealState>("/api/appeals/mine", true);

export const submitAppeal = (message: string): Promise<{ message: string; appeal: MyAppeal }> =>
  api.post("/api/appeals", { message }, true);
