export type NotificationType =
  | "job_match"
  | "application_submitted"
  | "application_accepted"
  | "application_declined"
  | "application_completed"
  | "new_application"
  | "worker_on_the_way"
  | "worker_arrived"
  | "worker_completed"
  | "offer_confirmed"
  | "offer_rejected"
  | "application_withdrawn"
  | "application_cancelled"
  | "job_closed"
  | "job_updated"
  | "job_filled"
  | "completion_requested"
  | "completion_approved"
  | "completion_rejected"
  | "review_received"
  | "announcement"
  | "job_moderated"
  | "job_unavailable"
  | "appeal_approved"
  | "appeal_denied"
  | "report_under_review"
  | "report_resolved"
  | "report_dismissed"
  | "report_received"
  | "report_warning"
  | "report_outcome"
  | "employer_approved"
  | "employer_rejected"
  | "verification_submitted"
  | "verification_resubmitted"
  | "verification_approved"
  | "verification_rejected"
  | "verification_more_info";

export interface AppNotification {
  _id: string;
  type: NotificationType;
  title: string;
  message: string;
  job?: string;
  application?: string;
  /** Structured data the UI uses to build a translated message (see i18n/notifications.ts). */
  meta?: {
    moderationStatus?: string;
    outcome?: string;
    reason?: string;
    verificationStatus?: string;
    missingFields?: string[];
  };
  isRead: boolean;
  createdAt: string;
}

export type NotificationFilter = "all" | "unread" | "read";

export interface NotificationsResponse {
  notifications: AppNotification[];
  total: number;
  unreadCount: number;
  page: number;
  limit: number;
  hasMore: boolean;
}
