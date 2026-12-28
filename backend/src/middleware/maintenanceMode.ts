import { getMaintenanceState } from "../services/platformSettings.js";

// Paths (relative to /api) that keep working during maintenance:
//  • /admin   — the whole Super Admin namespace, including /admin/auth/login
//  • /health  — uptime checks
//  • /public  — public settings, which the frontend reads to render the maintenance page
const EXEMPT = /^\/(admin|health|public)(\/|$)/;

/** While Maintenance mode is on, every worker/employer API answers 503 with `maintenanceMessage`. */
export async function maintenanceGuard(req, res, next) {
  if (req.method === "OPTIONS" || EXEMPT.test(req.path)) return next();
  let state;
  try {
    state = await getMaintenanceState();
  } catch {
    return next(); // never take the platform down because the settings could not be read
  }
  if (!state.enabled) return next();
  res.set({ "Retry-After": "120", "Cache-Control": "no-store" });
  return res.status(503).json({
    code: "MAINTENANCE_MODE",
    maintenance: true,
    message: state.message,
    maintenanceMessage: state.message,
  });
}
