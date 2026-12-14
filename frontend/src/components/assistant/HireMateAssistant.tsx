"use client";

import React from "react";
import { usePathname } from "next/navigation";
import { useAssistant } from "../../context/AssistantContext";
import { useAuth } from "../../context/AuthContext";
import { usePlatformSettings } from "../../context/PlatformSettingsContext";
import { AssistantOrb } from "./AssistantOrb";
import { AssistantHUD } from "./AssistantHUD";
import { isAdminRoute } from "../../lib/adminRoute";

export function HireMateAssistant() {
  const { authenticated } = useAuth();
  const { isOpen, orbState, toggleAssistant } = useAssistant();
  const { jarvisEnabled } = usePlatformSettings();
  const pathname = usePathname();

  // The Admin Portal has its own assistant (components/admin/AdminAssistant, mounted by the admin
  // layout). This Worker / Employer assistant must never appear anywhere under /admin.
  if (isAdminRoute(pathname)) return null;

  // JARVIS switched off in Admin Settings (or platform in maintenance): no orb, no panel.
  if (!authenticated || !jarvisEnabled) return null;

  return (
    <>
      {/* ── Fixed Bottom-Right Floating AI Orb ── */}
      <div className="fixed bottom-20 right-3.5 sm:right-6 lg:bottom-6 z-[950] flex items-center gap-2 group">
        <AssistantOrb
          state={orbState}
          size={42}
          onClick={toggleAssistant}
          className="cursor-pointer"
        />
      </div>

      {/* ── Compact Siri / Gemini HUD Overlay ── */}
      <AssistantHUD />
    </>
  );
}

export default HireMateAssistant;