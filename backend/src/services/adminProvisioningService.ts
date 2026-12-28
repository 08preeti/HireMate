import bcrypt from "bcryptjs";
import Admin from "../models/Admin.js";
import { env } from "../config/env.js";
import { ADMIN_ACCOUNT_TYPES, ADMIN_STATUS } from "../constants/adminRoles.js";
import { HttpError } from "../utils/httpError.js";
import {
  normalizeEmail,
  validateAdminPassword,
  validateAdminProfile,
} from "../validators/adminAuthValidators.js";

const SUPER_ADMIN_EXISTS =
  "A Super Admin already exists. Only one Super Admin is allowed on this platform.";

/** The unique partial index is what makes "exactly one Super Admin" race-safe — refuse to run without it. */
async function assertSingleSuperAdminIndex() {
  await Admin.init();
  const indexes = await Admin.collection.indexes();
  const ok = indexes.some(
    (i) =>
      i.unique === true &&
      i.key?.accountType === 1 &&
      i.partialFilterExpression?.accountType === ADMIN_ACCOUNT_TYPES.SUPER_ADMIN,
  );
  if (!ok)
    throw new Error(
      "The 'one_super_admin_only' database index is missing; refusing to create a Super Admin without it.",
    );
}

/**
 * Creates THE Super Admin. Used only by backend/scripts/createSuperAdmin.js —
 * there is no HTTP route for this. Safe under concurrency: the database's unique
 * partial index rejects a second Super Admin even if two processes race past the check.
 */
export async function provisionSuperAdmin({ name, email, password }) {
  validateAdminProfile({ name, email });
  const normalizedEmail = normalizeEmail(email);
  validateAdminPassword(password, { email: normalizedEmail });

  await assertSingleSuperAdminIndex();

  if (await Admin.exists({ accountType: ADMIN_ACCOUNT_TYPES.SUPER_ADMIN }))
    throw new HttpError(409, SUPER_ADMIN_EXISTS);

  const passwordHash = await bcrypt.hash(password, env.admin.bcryptCost);
  try {
    const admin = await (Admin as any).create({
      name: name.trim(),
      email: normalizedEmail,
      passwordHash,
      accountType: ADMIN_ACCOUNT_TYPES.SUPER_ADMIN,
      status: ADMIN_STATUS.ACTIVE,
      permissions: [],
      createdBy: null,
    });
    return { id: String(admin._id), email: admin.email, name: admin.name };
  } catch (err) {
    if (err?.code === 11000) {
      if (err.keyPattern?.email)
        throw new HttpError(409, "An admin with this email already exists");
      throw new HttpError(409, SUPER_ADMIN_EXISTS);
    }
    throw err;
  }
}
