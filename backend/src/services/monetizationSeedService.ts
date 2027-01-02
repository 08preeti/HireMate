import WorkerCreditPlan from "../models/WorkerCreditPlan.js";
import EmployerSubscriptionPlan from "../models/EmployerSubscriptionPlan.js";
import FeaturedJobPlan from "../models/FeaturedJobPlan.js";

export const DEFAULT_WORKER_PLANS = [
  {
    slug: "free",
    name: "Free",
    description: "5 lifetime application credits for every new worker.",
    price: 0,
    credits: 5,
    validityDays: null,
    isDefaultFree: true,
    isActive: true,
    isArchived: false,
    displayOrder: 1,
    isPopular: false,
  },
  {
    slug: "starter",
    name: "Starter",
    description: "10 application credits valid for 30 days.",
    price: 49,
    credits: 10,
    validityDays: 30,
    isDefaultFree: false,
    isActive: true,
    isArchived: false,
    displayOrder: 2,
    isPopular: false,
  },
  {
    slug: "value",
    name: "Value",
    description: "12 application credits valid for 30 days.",
    price: 99,
    credits: 12,
    validityDays: 30,
    isDefaultFree: false,
    isActive: true,
    isArchived: false,
    displayOrder: 3,
    isPopular: true,
  },
  {
    slug: "pro",
    name: "Pro",
    description: "30 application credits valid for 60 days.",
    price: 199,
    credits: 30,
    validityDays: 60,
    isDefaultFree: false,
    isActive: true,
    isArchived: false,
    displayOrder: 4,
    isPopular: false,
  },
];

export const DEFAULT_EMPLOYER_PLANS = [
  {
    slug: "free",
    name: "Free Plan",
    description: "Get started with 1 active job post and basic applicant details.",
    monthlyPrice: 0,
    activeJobLimit: 1,
    applicationLimitPerJob: 10,
    features: [
      "1 active job post",
      "Maximum 10 applications per job",
      "Basic applicant details",
      "Basic employer dashboard",
    ],
    durationDays: null,
    isDefaultFree: true,
    isActive: true,
    isArchived: false,
    displayOrder: 1,
    isPopular: false,
  },
  {
    slug: "starter",
    name: "Starter Plan",
    description: "For growing employers hiring across multiple roles.",
    monthlyPrice: 199,
    activeJobLimit: 3,
    applicationLimitPerJob: 50,
    features: [
      "3 active job posts",
      "Up to 50 applications per job",
      "Applicant management",
      "Contact shortlisted workers",
    ],
    durationDays: 30,
    isDefaultFree: false,
    isActive: true,
    isArchived: false,
    displayOrder: 2,
    isPopular: false,
  },
  {
    slug: "business",
    name: "Business Plan",
    description: "Scale hiring with priority job listings and hiring analytics.",
    monthlyPrice: 499,
    activeJobLimit: 10,
    applicationLimitPerJob: 200,
    features: [
      "10 active job posts",
      "Higher application limits",
      "Advanced applicant filtering",
      "Priority job listing",
      "Hiring analytics",
    ],
    durationDays: 30,
    isDefaultFree: false,
    isActive: true,
    isArchived: false,
    displayOrder: 3,
    isPopular: true,
  },
  {
    slug: "enterprise",
    name: "Enterprise Plan",
    description: "Full-scale hiring for large teams and agencies.",
    monthlyPrice: 999,
    activeJobLimit: 30,
    applicationLimitPerJob: null,
    features: [
      "30 active job posts",
      "Multiple hiring managers",
      "Advanced applicant management",
      "Featured job listings",
      "Priority support",
    ],
    durationDays: 30,
    isDefaultFree: false,
    isActive: true,
    isArchived: false,
    displayOrder: 4,
    isPopular: false,
  },
];

export const DEFAULT_FEATURED_JOB_PLANS = [
  {
    slug: "featured_3d",
    name: "3-Day Featured Boost",
    description: "Highlight your job at the top of worker listings for 3 days.",
    durationDays: 3,
    price: 49,
    isActive: true,
    isArchived: false,
    displayOrder: 1,
    isPopular: false,
  },
  {
    slug: "featured_7d",
    name: "7-Day Featured Boost",
    description: "Highlight your job at the top of worker listings for 7 days.",
    durationDays: 7,
    price: 99,
    isActive: true,
    isArchived: false,
    displayOrder: 2,
    isPopular: true,
  },
  {
    slug: "featured_15d",
    name: "15-Day Featured Boost",
    description: "Maximum visibility at the top of worker listings for 15 days.",
    durationDays: 15,
    price: 149,
    isActive: true,
    isArchived: false,
    displayOrder: 3,
    isPopular: false,
  },
];

let seededOnce = false;

export async function ensureDefaultMonetizationPlans({ force = false } = {}) {
  if (seededOnce && !force) return;

  await Promise.all([
    ...DEFAULT_WORKER_PLANS.map((plan) =>
      WorkerCreditPlan.updateOne(
        { slug: plan.slug },
        { $setOnInsert: plan },
        { upsert: true },
      ),
    ),
    ...DEFAULT_EMPLOYER_PLANS.map((plan) =>
      EmployerSubscriptionPlan.updateOne(
        { slug: plan.slug },
        { $setOnInsert: plan },
        { upsert: true },
      ),
    ),
    ...DEFAULT_FEATURED_JOB_PLANS.map((plan) =>
      FeaturedJobPlan.updateOne(
        { slug: plan.slug },
        { $setOnInsert: plan },
        { upsert: true },
      ),
    ),
  ]);

  seededOnce = true;
}

export function resetMonetizationSeedFlag() {
  seededOnce = false;
}
