export interface WorkerCreditPlan {
  _id: string;
  slug: string;
  name: string;
  description: string;
  price: number;
  credits: number;
  validityDays: number | null;
  isDefaultFree: boolean;
  isActive: boolean;
  isArchived: boolean;
  displayOrder: number;
  isPopular: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface CreditLot {
  lotId: string;
  source: string;
  planName: string;
  initialCredits: number;
  remainingCredits: number;
  grantedAt: string;
  expiresAt: string | null;
}

export interface CreditTransaction {
  _id: string;
  type: string;
  amount: number;
  bucket: "free" | "purchased" | "mixed";
  balanceAfterFree: number;
  balanceAfterPurchased: number;
  balanceAfterTotal: number;
  note: string;
  expiresAt?: string | null;
  createdAt: string;
  planSnapshot?: {
    name?: string;
    price?: number;
    credits?: number;
    validityDays?: number | null;
  };
}

export interface PaymentRecord {
  _id: string;
  userType: "worker" | "employer";
  worker?: { _id: string; name?: string; email?: string; phone?: string } | string | null;
  employer?: { _id: string; companyName?: string; email?: string; contactName?: string } | string | null;
  purpose: "worker_credit_pack" | "employer_subscription" | "featured_job";
  planId: string;
  planSnapshot: Record<string, any>;
  targetJobId?: string | null;
  amount: number;
  amountPaise: number;
  currency: string;
  creditsQuantity?: number | null;
  razorpayOrderId: string;
  razorpayPaymentId?: string;
  status:
    | "created"
    | "pending"
    | "paid"
    | "failed"
    | "cancelled"
    | "refunded"
    | "partially_refunded";
  failureReason?: string;
  paidAt?: string | null;
  refundedAmount?: number;
  createdAt: string;
}

export interface WorkerCreditSummary {
  availableCredits: number;
  freeCreditsRemaining: number;
  purchasedCreditsRemaining: number;
  totalCreditsConsumed: number;
  totalCreditsExpired: number;
  expiringCredits: number;
  lowCreditAlert: "none" | "low_3" | "warning_1" | "empty_0";
  activeLots: CreditLot[];
  transactions: CreditTransaction[];
  purchases: PaymentRecord[];
}

export interface EmployerSubscriptionPlan {
  _id: string;
  slug: string;
  name: string;
  description: string;
  monthlyPrice: number;
  activeJobLimit: number;
  applicationLimitPerJob: number | null;
  features: string[];
  durationDays: number | null;
  isDefaultFree: boolean;
  isActive: boolean;
  isArchived: boolean;
  displayOrder: number;
  isPopular: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface EmployerSubscriptionSummary {
  subscription: {
    _id: string;
    planId: string;
    planName: string;
    planSlug: string;
    monthlyPrice: number;
    status: "active" | "expired" | "suspended" | "cancelled" | "downgraded";
    startDate: string;
    expiryDate: string | null;
    daysRemaining: number | null;
    activeJobLimit: number;
    activeJobCount: number;
    remainingJobAllowance: number;
    applicationLimitPerJob: number | null;
    features: string[];
    isDefaultFree: boolean;
  };
  notifications: Array<{
    type: "expiring_soon" | "expired" | "limit_reached" | "upgrade_recommended" | "suspended";
    severity: "info" | "warning" | "error";
    message: string;
  }>;
  subscriptionHistory: any[];
  paymentHistory: PaymentRecord[];
  featuredPurchases: FeaturedJobPurchase[];
}

export interface FeaturedJobPlan {
  _id: string;
  slug: string;
  name: string;
  description: string;
  durationDays: number;
  price: number;
  isActive: boolean;
  isArchived: boolean;
  displayOrder: number;
  isPopular: boolean;
}

export interface FeaturedJobPurchase {
  _id: string;
  employer: any;
  job: any;
  planSnapshot: {
    slug: string;
    name: string;
    durationDays: number;
    price: number;
  };
  status: "active" | "expired" | "refunded" | "cancelled";
  startsAt: string;
  expiresAt: string;
  createdAt: string;
}

export interface RazorpayOrderResponse {
  success: boolean;
  paymentId: string;
  razorpayOrderId: string;
  amount: number;
  amountPaise: number;
  currency: string;
  keyId: string;
  plan: Record<string, any>;
}
