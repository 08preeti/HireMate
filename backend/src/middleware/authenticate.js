import Employer from "../models/Employer.js";
import Worker from "../models/Worker.js";
import { ROLES } from "../constants/roles.js";
import { verifyToken } from "../utils/token.js";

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
      ? { auth: { id: employer._id.toString(), role }, user: employer }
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
        }
      : null;
  }
  return null;
}

export async function authenticate(req, res, next) {
  const token = readBearer(req);
  if (!token)
    return res.status(401).json({ message: "Authentication required" });
  try {
    const identity = await resolveIdentity(token);
    if (!identity)
      return res.status(401).json({ message: "Account not found" });
    req.auth = identity.auth;
    req.user = identity.user;
    return next();
  } catch {
    return res.status(401).json({ message: "Invalid or expired token" });
  }
}

export async function optionalAuthenticate(req, res, next) {
  if (!readBearer(req)) return next();
  return authenticate(req, res, next);
}
