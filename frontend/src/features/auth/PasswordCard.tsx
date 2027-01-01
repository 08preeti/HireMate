"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { LuArrowLeft } from "react-icons/lu";

export const LABEL = "mb-1.5 block text-[13px] font-semibold text-[#0d2250]";
export const INPUT =
  "mb-4 w-full rounded-xl border-[1.5px] border-[#dbe4f0] bg-white px-4 py-3 text-[15px] text-[#0d2250] outline-none transition placeholder:text-[#a9b3c5] focus:border-[#1a6cf0] focus:shadow-[0_0_0_4px_rgba(26,108,240,0.12)]";
export const BUTTON =
  "w-full cursor-pointer rounded-xl bg-[#0b57d0] py-3.5 text-[15px] font-semibold text-white transition hover:brightness-95 disabled:cursor-not-allowed disabled:opacity-70";
export const ERROR =
  "mb-4 rounded-lg bg-red-50 px-3 py-2 text-[13px] text-danger";

export default function PasswordCard({
  title,
  back,
  children,
}: {
  title: string;
  back: string;
  children: ReactNode;
}) {
  return (
    <main className="font-poppins flex min-h-screen items-center justify-center bg-[#f3f7ff] px-5 py-10">
      <div className="w-full max-w-[440px] rounded-[20px] border border-[#e6ecf5] bg-white p-6 shadow-[0_12px_40px_rgba(20,50,110,0.07)]">
        <h1 className="mb-4 text-[24px] font-extrabold text-[#0d2250]">
          {title}
        </h1>
        {children}
        <Link
          href="/employer-login"
          className="mt-5 flex items-center justify-center gap-2 text-[14px] font-semibold text-[#1a6cf0] no-underline hover:underline"
        >
          <LuArrowLeft size={16} aria-hidden="true" /> {back}
        </Link>
      </div>
    </main>
  );
}
