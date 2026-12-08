import Report from "../models/Report.js";
import Employer from "../models/Employer.js";
import Job from "../models/Job.js";
import { badgeKeysFor } from "../utils/adminBadgePermissions.js";

export { BADGE_PERMISSIONS, badgeKeysFor } from "../utils/adminBadgePermissions.js";

// Sidebar badge counts. A count is returned ONLY when the admin holds the permission that also
// lets them open that screen - an admin without it gets no key at all (not a zero), so the
// response cannot be used to learn how much pending work exists in areas they cannot see.

// "Pending" definitions (kept in step with the Overview dashboard and the list filters):
//  - reports:   status "open" (includes appeals, which are reports of type "appeal");
//  - employers: not yet verified and not suspended (suspended ones need reactivation, not approval);
//  - jobs:      moderationStatus "pending".
const COUNTERS = {
  reports: () => Report.countDocuments({ status: "open" }),
  employers: () => Employer.countDocuments({ verified: { $ne: true }, status: { $ne: "suspended" } }),
  jobs: () => Job.countDocuments({ moderationStatus: "pending" }),
};

export async function getBadgeCounts(admin) {
  const keys = badgeKeysFor(admin);
  const counts = await Promise.all(keys.map((key) => COUNTERS[key]()));
  return Object.fromEntries(keys.map((key, i) => [key, counts[i]]));
}
