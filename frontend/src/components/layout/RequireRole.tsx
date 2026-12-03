"use client";

import type { ReactNode } from "react";
import { useRoleGuard } from "@/hooks/useRoleGuard";
import Loader from "@/components/ui/Loader";
import type { UserRole } from "@/types";

interface RequireRoleProps {
  role: UserRole;

  allowVisitors?: boolean;
  children: ReactNode;
}

export default function RequireRole({
  role,
  allowVisitors = false,
  children,
}: RequireRoleProps) {
  const allowed = useRoleGuard(role, { allowVisitors });
  if (!allowed) return <Loader />;
  return <>{children}</>;
}
