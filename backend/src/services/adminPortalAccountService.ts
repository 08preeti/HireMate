import { hashPassword, verifyPassword } from "../utils/password.js";
import Admin from "../models/Admin.js";
import { HttpError } from "../utils/httpError.js";
import {
  normalizeEmail,
  validateAdminPassword,
  validateAdminProfile,
} from "../validators/adminAuthValidators.js";
import { revokeAllSessions } from "./adminSessionService.js";
import { auditFromRequest } from "./adminAuditService.js";
import { publicAdmin } from "./adminAuthService.js";
import { getSecurityPolicy } from "./adminSettingsRuntime.js";

export async function getAccount(req) {
  return publicAdmin(req.admin);
}

export async function updateAccount(req) {
  const admin = await (Admin as any).findById(req.admin._id);
  if (!admin) throw new HttpError(404, "Administrator not found");

  const name = req.body?.name;
  const email = req.body?.email;
  if (name === undefined && email === undefined)
    throw new HttpError(400, "Nothing to update.");

  const nextName = name !== undefined ? String(name).trim() : admin.name;
  const nextEmail = email !== undefined ? String(email).trim() : admin.email;
  validateAdminProfile({ name: nextName, email: nextEmail });
  const normalizedEmail = normalizeEmail(nextEmail);
  if (normalizedEmail !== admin.email) {
    if (await Admin.exists({ email: normalizedEmail, _id: { $ne: admin._id } }))
      throw new HttpError(
        409,
        "An administrator with that email already exists.",
      );
  }

  const previous = { name: admin.name, email: admin.email };
  admin.name = nextName;
  admin.email = normalizedEmail;
  await admin.save();

  await auditFromRequest(req, {
    action: "account.updated",
    module: "account",
    targetType: "admin",
    targetId: admin._id,
    targetLabel: admin.name,
    details: { previous },
  });

  return publicAdmin(admin);
}

export async function changePassword(req) {
  const admin = await (Admin as any)
    .findById(req.admin._id)
    .select("+passwordHash");
  if (!admin) throw new HttpError(404, "Administrator not found");

  const currentPassword = req.body?.currentPassword;
  const newPassword = req.body?.newPassword;
  if (!currentPassword || !newPassword)
    throw new HttpError(400, "Enter your current and new password.");

  const ok = await verifyPassword(currentPassword, admin.passwordHash);
  if (!ok) throw new HttpError(400, "Your current password is incorrect.");
  if (currentPassword === newPassword)
    throw new HttpError(
      400,
      "Choose a password you have not used in this session.",
    );
  const policy = await getSecurityPolicy();
  validateAdminPassword(newPassword, {
    email: admin.email,
    minLength: policy.passwordMinLength,
  });

  admin.passwordHash = await hashPassword(newPassword);
  admin.tokenVersion += 1;
  await admin.save();
  await revokeAllSessions(admin._id, {
    ip: req.ip,
    userAgent: req.get("user-agent"),
  });

  await auditFromRequest(req, {
    action: "account.password_changed",
    module: "account",
    targetType: "admin",
    targetId: admin._id,
    targetLabel: admin.name,
  });

  return { changed: true };
}
