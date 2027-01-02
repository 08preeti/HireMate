"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  FiBarChart2,
  FiBriefcase,
  FiCheckSquare,
  FiClipboard,
  FiCpu,
  FiCreditCard,
  FiFileText,
  FiGrid,
  FiList,
  FiSettings,
  FiShield,
  FiTag,
  FiUser,
  FiUserCheck,
  FiUsers,
  FiVolume2,
  FiX,
} from "react-icons/fi";
import type { IconType } from "react-icons";
import { useAdminAuth } from "@/context/AdminAuthContext";
import { cn } from "@/lib/cn";

interface NavItem {
  href: string;
  label: string;
  icon: IconType;
  permission?: string;
  superOnly?: boolean;
}

interface NavSection {
  label: string;
  items: NavItem[];
}

const NAV: NavSection[] = [
  {
    label: "Workspace",
    items: [
      {
        href: "/admin/dashboard",
        label: "Overview",
        icon: FiGrid,
        permission: "dashboard.view",
      },
      {
        href: "/admin/workers",
        label: "Workers",
        icon: FiUsers,
        permission: "users.view",
      },
      {
        href: "/admin/employers",
        label: "Employers",
        icon: FiBriefcase,
        permission: "users.view",
      },
      {
        href: "/admin/jobs",
        label: "Jobs",
        icon: FiClipboard,
        permission: "jobs.view",
      },
      {
        href: "/admin/applications",
        label: "Applications",
        icon: FiFileText,
        permission: "applications.view",
      },
      {
        href: "/admin/work",
        label: "Work",
        icon: FiCheckSquare,
        permission: "work.view",
      },
      {
        href: "/admin/monetization",
        label: "Subscriptions",
        icon: FiCreditCard,
        permission: "dashboard.view",
      },
    ],
  },
  {
    label: "Trust & Safety",
    items: [
      {
        href: "/admin/reports",
        label: "Reports",
        icon: FiShield,
        permission: "reports.manage",
      },
      {
        href: "/admin/audit-logs",
        label: "Audit logs",
        icon: FiList,
        permission: "audit.view",
      },
    ],
  },
  {
    label: "Engagement",
    items: [
      {
        href: "/admin/announcements",
        label: "Announcements",
        icon: FiVolume2,
        permission: "announcements.manage",
      },
      {
        href: "/admin/jarvis",
        label: "JARVIS",
        icon: FiCpu,
        permission: "jarvis.view",
      },
      {
        href: "/admin/analytics",
        label: "Analytics",
        icon: FiBarChart2,
        permission: "analytics.view",
      },
    ],
  },
  {
    label: "System",
    items: [
      {
        href: "/admin/categories",
        label: "Job categories",
        icon: FiTag,
        permission: "settings.manage",
      },
      {
        href: "/admin/settings",
        label: "Platform settings",
        icon: FiSettings,
        permission: "settings.manage",
      },
      {
        href: "/admin/admins",
        label: "Staff admins",
        icon: FiUserCheck,
        permission: "admins.manage",
        superOnly: true,
      },
    ],
  },
];

interface AdminSidebarProps {
  open: boolean;
  onClose: () => void;
}

export default function AdminSidebar({ open, onClose }: AdminSidebarProps) {
  const pathname = usePathname();
  const { admin } = useAdminAuth();
  const isSuper = admin?.accountType === "super_admin";

  const sections = NAV.map((section) => ({
    ...section,
    items: section.items.filter(
      (item) =>
        (!item.permission || admin?.permissions.includes(item.permission)) &&
        (!item.superOnly || isSuper),
    ),
  })).filter((section) => section.items.length > 0);

  return (
    <>
      {open && (
        <button
          type="button"
          aria-label="Close menu"
          onClick={onClose}
          className="fixed inset-0 z-30 bg-slate-900/30 backdrop-blur-sm lg:hidden"
        />
      )}
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r border-slate-200 bg-white transition-transform duration-200 lg:translate-x-0",
          open ? "translate-x-0" : "-translate-x-full",
        )}
      >
        <div className="flex h-16 items-center justify-between border-b border-slate-100 px-5">
          <Link
            href="/admin/dashboard"
            className="flex items-center gap-2.5"
            onClick={onClose}
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-navy-900 text-sm font-bold text-white">
              H
            </span>
            <span className="leading-tight">
              <span className="block text-sm font-semibold text-slate-900">
                HireMate
              </span>
              <span className="block text-[10px] font-semibold uppercase tracking-[0.14em] text-brand-600">
                Super Admin
              </span>
            </span>
          </Link>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close menu"
            className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 lg:hidden"
          >
            <FiX size={18} />
          </button>
        </div>

        <nav
          className="flex-1 space-y-5 overflow-y-auto px-3 py-4"
          aria-label="Admin navigation"
        >
          {sections.map((section) => (
            <div key={section.label}>
              <div className="px-3 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-400">
                {section.label}
              </div>
              <div className="space-y-0.5">
                {section.items.map(({ href, label, icon: Icon }) => {
                  const active =
                    pathname === href || pathname.startsWith(`${href}/`);
                  return (
                    <Link
                      key={href}
                      href={href}
                      onClick={onClose}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                        active
                          ? "bg-brand-50 text-brand-700"
                          : "text-slate-600 hover:bg-slate-50 hover:text-slate-900",
                      )}
                    >
                      <Icon
                        size={16}
                        className={active ? "text-brand-600" : "text-slate-400"}
                      />
                      {label}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        {admin && (
          <div className="border-t border-slate-100 p-3">
            <Link
              href="/admin/account"
              onClick={onClose}
              className={cn(
                "flex items-center gap-3 rounded-lg px-3 py-2 transition-colors",
                pathname.startsWith("/admin/account")
                  ? "bg-brand-50"
                  : "hover:bg-slate-50",
              )}
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-100 text-slate-500">
                <FiUser size={15} />
              </span>
              <span className="min-w-0 leading-tight">
                <span className="block truncate text-sm font-medium text-slate-900">
                  {admin.name}
                </span>
                <span className="block truncate text-[11px] text-slate-500">
                  {isSuper ? "Super Admin" : "Staff Admin"}
                </span>
              </span>
            </Link>
          </div>
        )}
      </aside>
    </>
  );
}
