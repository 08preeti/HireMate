"use client";

import React from "react";
import { useAssistant } from "../../context/AssistantContext";
import { AssistantOrb } from "./AssistantOrb";
import { AssistantHUD } from "./AssistantHUD";
import { WakeIndicator } from "./WakeIndicator";

// The one JARVIS for every role. Which role it serves (Worker, Employer, or Admin on /admin/*) and whether
// it is shown at all is decided in AssistantContext, from the route plus the matching auth context.
export function HireMateAssistant() {
  const { isOpen, orbState, toggleAssistant, isAvailable } = useAssistant();

  // Signed out, JARVIS switched off for Workers / Employers in Admin Settings, or the admin session is
  // still loading: no orb, no panel.
  if (!isAvailable) return null;

  return (
    <>
      {/* ── Fixed Bottom-Right Floating AI Orb ── */}
      <div className="fixed bottom-20 right-3.5 sm:right-6 lg:bottom-6 z-[950] flex items-center gap-2 group">
        <WakeIndicator />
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