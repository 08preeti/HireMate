export const requireRole =
  (...allowed) =>
  (req, res, next) => {
    if (!req.auth)
      return res.status(401).json({ message: "Authentication required" });
    if (!allowed.includes(req.auth.role)) {
      return res
        .status(403)
        .json({
          message: `Access denied: ${allowed.join(" / ")} accounts only`,
        });
    }
    return next();
  };

export const allowVisitorOr =
  (...allowed) =>
  (req, res, next) => {
    if (!req.auth) return next();
    return requireRole(...allowed)(req, res, next);
  };
