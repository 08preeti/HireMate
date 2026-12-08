"use client";

import React from "react";
import { useAssistant } from "../../context/AssistantContext";
import { useAuth } from "../../context/AuthContext";
import { AssistantOrb } from "./AssistantOrb";
import { AssistantHUD } from "./AssistantHUD";

export function HireMateAssistant() {
  const { authenticated } = useAuth();
  const { isOpen, orbState, toggleAssistant } = useAssistant();

  if (!authenticated) return null;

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