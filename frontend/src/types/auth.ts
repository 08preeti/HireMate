// Roles, users and the one-and-only browser session.

export type UserRole = "worker" | "employer";

export type VerificationStatus =
  | "pending"
  | "more_info_requested"
  | "approved"
  | "rejected";

export interface VerificationDocMeta {
  id: string;
  docType: string;
  title: string;
  filename: string;
  contentType: string;
  sizeBytes: number;
  status: "submitted" | "approved" | "reupload_requested";
  reviewNote?: string;
  uploadedAt: string;
  url: string;
}

export interface VerificationHistoryEntry {
  event: string;
  status: string;
  note?: string;
  missingFields?: string[];
  actorType?: "worker" | "employer" | "admin" | "system";
  actorName?: string;
  at: string;
}

export interface VerificationCheckItem {
  key: string;
  label: string;
  required: boolean;
  done: boolean;
}

export interface VerificationCompleteness {
  percent: number;
  readyForVerification: boolean;
  missingRequired: { key: string; label: string }[];
  missingOptional: { key: string; label: string }[];
  checks: VerificationCheckItem[];
}

export interface ProfileVerificationSummary {
  status: VerificationStatus;
  verified: boolean;
  submitted?: boolean;
  hasDocuments?: boolean;
  submittedAt: string | null;
  reviewedAt: string | null;
  rejectionReason: string;
  notes: string;
  missingFields: string[];
  governmentIdType?: string;
  governmentIdMasked?: string;
  completeness: VerificationCompleteness;
  documents: VerificationDocMeta[];
  history: VerificationHistoryEntry[];
}

export interface LatLng {
  lat: number;
  lng: number;
}

export interface Worker {
  _id: string;
  id?: string;
  name: string;
  phone?: string;
  contact?: string;
  skills?: string;
  location?: string;
  address?: string;
  city?: string;
  state?: string;
  pincode?: string;
  gender?: "male" | "female" | "";
  governmentIdType?: string;
  governmentIdMasked?: string;
  verified?: boolean;
  verificationStatus?: VerificationStatus;
  verificationSubmittedAt?: string | null;
  rejectionReason?: string;
  verificationNotes?: string;
  verificationMissingFields?: string[];
  rating?: number | string;
  totalReviews?: number;
  currentLocation?: LatLng;
  // Optional verification / profile details shown on the dashboard. Each section hides when empty.
  /** Short self-introduction shown under "About Me". */
  about?: string;
  experienceYears?: number;
  /** True only once an admin has completed the background check. */
  backgroundVerified?: boolean;
  /** Documents an admin has reviewed, e.g. { title: "Driving Licence", detail: "MH-15-…", verified: true }. */
  documents?: WorkerDocument[];
  /** Preferred work locations (besides `location`). */
  serviceAreas?: string[];
  /** Free-text summary of previous work. */
  experienceDetails?: string;
  availability?: WorkerAvailability;
  createdAt?: string;
}

export interface WorkerAvailability {
  isAvailable?: boolean;
  /** Working days: mon … sun. */
  days?: string[];
  /** Daily start / end time, "HH:MM". */
  from?: string;
  to?: string;
}

export interface WorkerDocument {
  title: string;
  detail?: string;
  verified: boolean;
}

export interface Employer {
  _id: string;
  companyName?: string;
  email?: string;
  contactName?: string;
  phone?: string;
  industry?: string;
  address?: string;
  city?: string;
  state?: string;
  pincode?: string;
  website?: string;
  companySize?: string;
  about?: string;
  /** Small profile photo as a data URL ("" or missing = none). */
  photo?: string;
  governmentIdType?: string;
  governmentIdMasked?: string;
  status?: "active" | "pending" | "rejected" | "suspended";
  verified?: boolean;
  verificationStatus?: VerificationStatus;
  verificationSubmittedAt?: string | null;
  rejectionReason?: string;
  verificationNotes?: string;
  verificationMissingFields?: string[];
}

export type User = Worker | Employer;

/** The single source of truth for "who is logged in": ONE role, ONE token, ONE user. */
export interface WorkerSession {
  role: "worker";
  token: string;
  user: Worker;
}

export interface EmployerSession {
  role: "employer";
  token: string;
  user: Employer;
}

export type Session = WorkerSession | EmployerSession;

export type AuthStatus = "loading" | "authenticated" | "unauthenticated";