import { adminPortalRequest } from "./adminApi";
import api from "./api";

export interface WakeWord {
  id: string;
  phrase: string;
  sensitivity: number;
  active: boolean;
  version: number;
  compatible?: boolean;
}

export const fetchWakeWords = () => api.get<{ words: WakeWord[] }>("/api/public/wake-words");

export const fetchWakeTicket = (admin: boolean) =>
  admin
    ? adminPortalRequest<{ ticket: string }>("GET", "/wake-ticket")
    : api.get<{ ticket: string }>("/api/assistant/wake-ticket", true);