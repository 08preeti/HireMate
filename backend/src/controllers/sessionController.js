import { ROLES } from "../constants/roles.js";
import { effectiveVerificationStatus } from "../utils/profileVerification.js";

export function me(req, res) {
  if (req.auth.role === ROLES.EMPLOYER) {
<<<<<<< HEAD
    const {
      _id,
      companyName,
      email,
      status,
      verified,
      rejectionReason,
      verificationNotes,
      verificationMissingFields,
      verificationSubmittedAt,
    } = req.user;
    const verificationStatus = effectiveVerificationStatus(req.user, ROLES.EMPLOYER);
    return res.json({
      role: ROLES.EMPLOYER,
      user: {
        _id,
        companyName,
        email,
        status: status || "active",
        verified: verified === true || verificationStatus === "approved",
        verificationStatus,
        verificationSubmittedAt: verificationSubmittedAt || null,
        rejectionReason: verificationStatus === "rejected" ? rejectionReason || "" : "",
        verificationNotes: verificationNotes || "",
        verificationMissingFields: Array.isArray(verificationMissingFields) ? verificationMissingFields : [],
      },
    });
  }
  const plainWorker = req.user.toObject();
  delete plainWorker.governmentIdNumber;
  const verificationStatus = effectiveVerificationStatus(plainWorker, ROLES.WORKER);
  return res.json({
    role: ROLES.WORKER,
    user: {
      ...plainWorker,
      verified: plainWorker.verified === true || verificationStatus === "approved",
      verificationStatus,
    },
  });
}
=======
    const { _id, companyName, email, status, photo } = req.user;
    return res.json({
      role: ROLES.EMPLOYER,
      user: { _id, companyName, email, status: status || "active", photo: photo || "" },
    });
  }
  return res.json({ role: ROLES.WORKER, user: req.user.toObject() });
}
>>>>>>> 2c5d15ebfaf92cdbb01b94686a98fc2d503298af
