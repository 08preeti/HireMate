import { hashPassword } from "../utils/password.js";
import mongoose from "mongoose";
import Admin from "../models/Admin.js";
import AdminSession from "../models/AdminSession.js";
import AuditLog from "../models/AuditLog.js";
import {
  ADMIN_ACCOUNT_TYPES,
  ADMIN_ROLE_PRESETS,
  ADMIN_STATUS,
  ALL_ADMIN_PERMISSIONS,
  effectivePermissions,
  resolvePresetPermissions,
} from "../constants/adminRoles.js";
import { HttpError } from "../utils/httpError.js";
import {
  cleanText,
  escapeRegex,
  paginated,
  parsePagination,
} from "../utils/adminPortalUtils.js";
import {
  normalizeEmail,
  validateAdminPassword,
  validateAdminProfile,
} from "../validators/adminAuthValidators.js";
import { revokeAllSessions } from "./adminSessionService.js";
import { auditFromRequest } from "./adminAuditService.js";
import { getSecurityPolicy } from "./adminSettingsRuntime.js";

const dto = (admin, activeSessions = 0) => ({
  id: String(admin._id),
  name: admin.name,
  email: admin.email,
  role: admin.accountType,
  accountType: admin.accountType,
  permissions: effectivePermissions(admin),
  status: admin.status === ADMIN_STATUS.DISABLED ? "deactivated" : "active",
  rawStatus: admin.status,
  mfaEnabled: admin.mfa?.enabled === true,
  lastLoginAt: admin.lastLoginAt || null,
  createdAt: admin.createdAt,
  updatedAt: admin.updatedAt,
  activeSessions,
});

async function sessionCounts(ids) {
  if (!ids.length) return new Map();
  const rows = await AdminSession.aggregate([
    {
      $match: {
        admin: { $in: ids },
        revokedAt: null,
        expiresAt: { $gt: new Date() },
      },
    },
    { $group: { _id: "$admin", count: { $sum: 1 } } },
  ]);
  return new Map(rows.map((row) => [String(row._id), row.count]));
}

async function assertStaffAdmin(id) {
  if (!mongoose.isValidObjectId(id))
    throw new HttpError(404, "Administrator not found");
  const admin = await (Admin as any).findById(id);
  if (!admin) throw new HttpError(404, "Administrator not found");
  if (admin.accountType === ADMIN_ACCOUNT_TYPES.SUPER_ADMIN)
    throw new HttpError(
      403,
      "Super Admin accounts are protected and cannot be modified here.",
    );
  return admin;
}

function normalizePermissionList(value) {
  if (!Array.isArray(value))
    throw new HttpError(400, "Permissions must be a list.");
  const unique = [...new Set(value.map((permission) => String(permission)))];
  const invalid = unique.filter(
    (permission) => !ALL_ADMIN_PERMISSIONS.includes(permission as any),
  );
  if (invalid.length)
    throw new HttpError(400, `Unknown permission: ${invalid.join(", ")}`);
  return unique;
}

export async function listAdmins(rawQuery: any = {}) {
  const { page, limit, skip } = parsePagination(rawQuery);
  const filter: any = {};
  if (rawQuery.status === "active") filter.status = ADMIN_STATUS.ACTIVE;
  if (rawQuery.status === "deactivated") filter.status = ADMIN_STATUS.DISABLED;
  if (
    rawQuery.role &&
    Object.values(ADMIN_ACCOUNT_TYPES).includes(rawQuery.role)
  )
    filter.accountType = rawQuery.role;
  const search = cleanText(rawQuery.search);
  if (search) {
    const rx = new RegExp(escapeRegex(search), "i");
    filter.$or = [{ name: rx }, { email: rx }];
  }

  const [rows, total] = await Promise.all([
    (Admin as any)
      .find(filter)
      .sort({ accountType: 1, createdAt: 1, _id: 1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Admin.countDocuments(filter),
  ]);
  const counts = await sessionCounts(rows.map((row) => row._id));
  return paginated(
    rows.map((row) => dto(row, counts.get(String(row._id)) || 0)),
    total,
    page,
    limit,
  );
}

export async function createStaffAdmin(req) {
  const name = cleanText(req.body?.name, 80);
  const email = cleanText(req.body?.email, 254);
  const password = req.body?.password;
  validateAdminProfile({ name, email });
  const policy = await getSecurityPolicy();
  validateAdminPassword(password, {
    email,
    minLength: policy.passwordMinLength,
  });
  let permissions;
  if (req.body?.preset !== undefined && req.body?.preset !== "") {
    const presetPermissions = resolvePresetPermissions(req.body.preset);
    if (!presetPermissions)
      throw new HttpError(400, "Choose a valid role preset.");
    permissions = presetPermissions;
  } else {
    permissions = normalizePermissionList(req.body?.permissions ?? []);
  }

  const normalizedEmail = normalizeEmail(email);
  if (await Admin.exists({ email: normalizedEmail }))
    throw new HttpError(
      409,
      "An administrator with this email already exists.",
    );

  const passwordHash = await hashPassword(password);
  const admin = await (Admin as any).create({
    name: name.trim(),
    email: normalizedEmail,
    passwordHash,
    accountType: ADMIN_ACCOUNT_TYPES.STAFF_ADMIN,
    status: ADMIN_STATUS.ACTIVE,
    permissions,
    createdBy: req.admin?._id ?? null,
  });

  await auditFromRequest(req, {
    action: "admin.created",
    module: "admin_management",
    targetType: "admin",
    targetId: admin._id,
    targetLabel: admin.name,
    details: { email: admin.email, permissions: admin.permissions },
  });

  return dto(admin.toObject());
}

export async function updateStaffAdmin(req) {
  const admin = await assertStaffAdmin(req.params.id);
  const { name, email, permissions } = req.body || {};

  const previousPermissions = [...admin.permissions];
  if (name !== undefined) {
    const value = cleanText(name, 80);
    if (value.length < 2)
      throw new HttpError(400, "Name must be between 2 and 80 characters.");
    admin.name = value;
  }
  if (email !== undefined) {
    const value = cleanText(email, 254);
    validateAdminProfile({ name: admin.name, email: value });
    const normalizedEmail = normalizeEmail(value);
    const duplicate = await (Admin as any).findOne({
      email: normalizedEmail,
      _id: { $ne: admin._id },
    });
    if (duplicate)
      throw new HttpError(
        409,
        "An administrator with that email already exists.",
      );
    admin.email = normalizedEmail;
  }
  if (req.body?.preset !== undefined && req.body?.preset !== "") {
    const presetPermissions = resolvePresetPermissions(req.body.preset);
    if (!presetPermissions)
      throw new HttpError(400, "Choose a valid role preset.");
    admin.permissions = presetPermissions;
  } else if (permissions !== undefined) {
    admin.permissions = normalizePermissionList(permissions);
  }

  await admin.save();

  await auditFromRequest(req, {
    action: "admin.updated",
    module: "admin_management",
    targetType: "admin",
    targetId: admin._id,
    targetLabel: admin.name,
    details: {
      fields: Object.keys(req.body || {}),
      previousPermissions,
      permissions: admin.permissions,
    },
  });

  return dto(admin.toObject());
}

export async function toggleStaffAdmin(req) {
  const admin = await assertStaffAdmin(req.params.id);
  const nextStatus =
    admin.status === ADMIN_STATUS.ACTIVE
      ? ADMIN_STATUS.DISABLED
      : ADMIN_STATUS.ACTIVE;
  admin.status = nextStatus;
  if (nextStatus === ADMIN_STATUS.DISABLED) admin.tokenVersion += 1;
  await admin.save();
  if (nextStatus === ADMIN_STATUS.DISABLED) {
    await revokeAllSessions(admin._id, {
      ip: req.ip,
      userAgent: req.get("user-agent"),
    });
  }

  await auditFromRequest(req, {
    action:
      nextStatus === ADMIN_STATUS.ACTIVE
        ? "admin.activated"
        : "admin.deactivated",
    module: "admin_management",
    targetType: "admin",
    targetId: admin._id,
    targetLabel: admin.name,
    details: { status: nextStatus },
  });

  return {
    status: nextStatus === ADMIN_STATUS.ACTIVE ? "active" : "deactivated",
  };
}

export async function revokeStaffAdminSessions(req) {
  const admin = await assertStaffAdmin(req.params.id);
  await revokeAllSessions(admin._id, {
    ip: req.ip,
    userAgent: req.get("user-agent"),
  });
  await auditFromRequest(req, {
    action: "admin.sessions_revoked",
    module: "admin_management",
    targetType: "admin",
    targetId: admin._id,
    targetLabel: admin.name,
  });
  return { revoked: true };
}

export async function resetStaffAdminPassword(req) {
  const admin = await assertStaffAdmin(req.params.id);
  const newPassword = req.body?.newPassword;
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
    action: "admin.password_reset",
    module: "admin_management",
    targetType: "admin",
    targetId: admin._id,
    targetLabel: admin.name,
  });
  return { reset: true };
}

export async function getStaffAdminActivity(req) {
  const admin = await (Admin as any).findById(req.params.id).lean();
  if (!admin) throw new HttpError(404, "Administrator not found");
  const { page, limit, skip } = parsePagination(req.query);
  const [logs, total] = await Promise.all([
    (AuditLog as any)
      .find({ adminId: admin._id })
      .sort({ occurredAt: -1, _id: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    AuditLog.countDocuments({ adminId: admin._id }),
  ]);

  return {
    admin: {
      id: String(admin._id),
      name: admin.name,
      email: admin.email,
      role: admin.accountType,
      status: admin.status,
    },
    ...paginated(
      logs.map((log) => ({
        id: String(log._id),
        action: log.action,
        module: log.module,
        targetType: log.targetType,
        targetLabel: log.targetLabel,
        details: log.details,
        ip: log.ip,
        occurredAt: log.occurredAt,
      })),
      total,
      page,
      limit,
    ),
  };
}

export async function listPermissionCatalogue() {
  return ALL_ADMIN_PERMISSIONS;
}

export function listRolePresets() {
  return Object.entries(ADMIN_ROLE_PRESETS).map(([key, permissions]) => ({
    key,
    label: key === "moderator" ? "Moderator" : "Admin",
    permissions: [...permissions],
  }));
}
