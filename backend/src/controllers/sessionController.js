import { ROLES } from "../constants/roles.js";

export function me(req, res) {
  if (req.auth.role === ROLES.EMPLOYER) {
    const { _id, companyName, email } = req.user;
    return res.json({
      role: ROLES.EMPLOYER,
      user: { _id, companyName, email },
    });
  }
  return res.json({ role: ROLES.WORKER, user: req.user.toObject() });
}
