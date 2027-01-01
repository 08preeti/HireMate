"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  FiExternalLink,
  FiLogOut,
  FiMenu,
  FiShield,
  FiUser,
} from "react-icons/fi";
import { useAdminAuth } from "@/context/AdminAuthContext";
import { cn } from "@/lib/cn";

interface AdminTopNavProps {
  title: string;
  onMenu: () => void;
}

export default function AdminTopNav({ title, onMenu }: AdminTopNavProps) {
  const { admin, signOut } = useAdminAuth();
  const router = useRouter();
  const pathname = usePathname();

  const handleSignOut = async () => {
    await signOut();
    router.replace("/admin/login");
  };

  return (
    <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-slate-200 bg-white/90 px-4 backdrop-blur sm:px-8">
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          onClick={onMenu}
          aria-label="Open menu"
          className="rounded-md p-2 text-slate-500 hover:bg-slate-100 lg:hidden"
        >
          <FiMenu size={20} />
        </button>
        <div className="min-w-0">
          <div className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
            HireMate Admin
          </div>
          <h1 className="truncate text-base font-semibold text-slate-900 sm:text-lg">
            {title}
          </h1>
        </div>
      </div>

      <div className="flex items-center gap-2 sm:gap-3">
        <Link
          href="/admin/security"
          className={cn(
            "hidden items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 sm:inline-flex",
            pathname.startsWith("/admin/security") &&
              "border-brand-200 bg-brand-50 text-brand-700",
          )}
        >
          <FiShield size={14} />
          Security
        </Link>
        <a
          href="/"
          className="hidden items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 md:inline-flex"
        >
          <FiExternalLink size={14} />
          View app
        </a>
        {admin && (
          <Link
            href="/admin/account"
            className="hidden text-right leading-tight sm:block"
          >
            <span className="block text-sm font-medium text-slate-900">
              {admin.name}
            </span>
            <span className="block text-[11px] text-slate-500">
              {admin.accountType === "super_admin"
                ? "Super Admin"
                : "Staff Admin"}
            </span>
          </Link>
        )}
        <Link
          href="/admin/account"
          aria-label="My account"
          className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-slate-100 text-slate-500 hover:bg-slate-200 sm:hidden"
        >
          <FiUser size={16} />
        </Link>
        <button
          type="button"
          onClick={handleSignOut}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          <FiLogOut size={15} />
          <span className="hidden sm:inline">Sign out</span>
        </button>
      </div>
    </header>
  );
}
