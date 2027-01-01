import Employer from "../models/Employer.js";
import Worker from "../models/Worker.js";
import { ROLES } from "../constants/roles.js";
import { verifyToken } from "../utils/token.js";
import {
  accountSuspendedError,
  isAccountSuspended,
} from "../utils/accountStatus.js";
import { sendError } from "../utils/httpError.js";

function readBearer(req) {
  const header = req.headers.authorization || "";
  const [scheme, token] = header.split(" ");
  return scheme === "Bearer" && token ? token : null;
}

/**
 * `omit` keeps large fields that no request handler reads from `req.user` (the employer's photo data
 * URL and the ever-growing verification history) out of the query that runs on EVERY signed-in request.
 */
export async function resolveIdentity(token, { allowSuspended = false } = {}) {
  const { id, role, issuedAt } = verifyToken(token);

  if (role === ROLES.EMPLOYER) {
    const employer = await (Employer as any).findById(id).select(
      // /auth/me (allowSuspended) returns the photo; nothing returns an employer's history from here.
      allowSuspended
        ? "-password -verificationHistory"
        : "-password -photo -verificationHistory",
    );
    // A password reset signs out every session that started before it.
    const changedAt = employer?.passwordChangedAt;
    if (changedAt && issuedAt < Math.floor(changedAt.getTime() / 1000))
      return null;
    return employer
      ? {
          auth: { id: employer._id.toString(), role },
          user: employer,
          suspended: isAccountSuspended(employer),
        }
      : null;
  }
  if (role === ROLES.WORKER) {
    const worker = await Worker.findById(id).select(
      // /auth/me returns the whole worker record, history included, so it is only omitted elsewhere.
      allowSuspended
        ? "-otp -otpExpires -otpAttempts"
        : "-otp -otpExpires -otpAttempts -verificationHistory",
    );
    return worker
      ? {
          auth: { id: worker._id.toString(), role, phone: worker.phone },
          user: worker,
          suspended: isAccountSuspended(worker),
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
    const identity = await resolveIdentity(token, { allowSuspended });
    if (!identity)
      return res.status(401).json({ message: "Account not found" });
    if (identity.suspended && !allowSuspended)
      return sendError(
        res,
        accountSuspendedError(identity.user, identity.auth.role),
      );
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
