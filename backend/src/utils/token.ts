import jwt from "jsonwebtoken";
import { env } from "../config/env.js";
import { ROLES } from "../constants/roles.js";

export function signEmployerToken(employer) {
  return jwt.sign(
    { id: employer._id.toString(), role: ROLES.EMPLOYER },
    env.jwtSecret,
    { expiresIn: "7d" },
  );
}

export function signWorkerToken(worker) {
  return jwt.sign(
    { id: worker._id.toString(), phone: worker.phone, role: ROLES.WORKER },
    env.jwtSecret,
    { expiresIn: "30d" },
  );
}

export function verifyToken(token) {
  const decoded: any = jwt.verify(token, env.jwtSecret);

  const role = decoded.role || (decoded.phone ? ROLES.WORKER : ROLES.EMPLOYER);
  return { id: decoded.id, role, issuedAt: decoded.iat as number };
}
