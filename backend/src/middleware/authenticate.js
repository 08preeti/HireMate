import Employer from "../models/Employer.js";
import Worker from "../models/Worker.js";
import { ROLES } from "../constants/roles.js";
import { verifyToken } from "../utils/token.js";
import { isAccountBlocked } from "../utils/accountStatus.js";

function readBearer(req) {
  const header = req.headers.authorization || "";
  const [scheme, token] = header.split(" ");
  return scheme === "Bearer" && token ? token : null;
}

export async function resolveIdentity(token) {
  const { id, role } = verifyToken(token);

  if (role === ROLES.EMPLOYER) {
    const employer = await Employer.findById(id).select("-password");
    return employer
      ? {
          auth: { id: employer._id.toString(), role },
          user: employer,
          suspended:
            (employer.status === "suspended" || employer.status === "disabled") &&
            isAccountBlocked(employer),
        }
      : null;
  }
  if (role === ROLES.WORKER) {
    const worker = await Worker.findById(id).select(
      "-otp -otpExpires -otpAttempts",
    );
    return worker
      ? {
          auth: { id: worker._id.toString(), role, phone: worker.phone },
          user: worker,
          suspended:
            (worker.status === "suspended" || worker.status === "disabled") &&
            isAccountBlocked(worker),
        }
      : null;
  }
  return null;
}

export const ACCOUNT_SUSPENDED_CODE = "ACCOUNT_SUSPENDED";

/**
 * `allowSuspended` is for the few endpoints a suspended user must still reach (who am I, and the
 * appeal form). Every other protected endpoint answers a suspended account with 403 +
 * code ACCOUNT_SUSPENDED, which the web app turns into the appeal screen.
 */
async function authenticateWith(req, res, next, { allowSuspended }) {
  const token = readBearer(req);
  if (!token)
    return res.status(401).json({ message: "Authentication required" });
  try {
    const identity = await resolveIdentity(token);
    if (!identity)
      return res.status(401).json({ message: "Account not found" });
    if (identity.suspended && !allowSuspended)
      return res.status(403).json({
        message:
          "Your account is suspended. You can submit an appeal from the account status page.",
        code: ACCOUNT_SUSPENDED_CODE,
      });
    req.auth = identity.auth;
    req.user = identity.user;
    return next();
  } catch {
    return res.status(401).json({ message: "Invalid or expired token" });
  }
}

export const authenticate = (req, res, next) =>
  authenticateWith(req, res, next, { allowSuspended: false });

export const authenticateAllowSuspended = (req, res, next) =>
  authenticateWith(req, res, next, { allowSuspended: true });

export async function optionalAuthenticate(req, res, next) {
  if (!readBearer(req)) return next();
  return authenticate(req, res, next);
}
