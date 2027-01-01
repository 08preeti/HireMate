"use client";

import React from "react";
import { useAssistant } from "../../context/AssistantContext";
import { AssistantOrb } from "./AssistantOrb";
import { AssistantHUD } from "./AssistantHUD";
import { WakeIndicator } from "./WakeIndicator";

export function HireMateAssistant() {
  const { isOpen, orbState, toggleAssistant, isAvailable } = useAssistant();

  if (!isAvailable) return null;

  return (
    <>
      <div className="fixed bottom-20 right-3.5 sm:right-6 lg:bottom-6 z-[950] flex items-center gap-2 group">
        <WakeIndicator />
        <AssistantOrb
          state={orbState}
          size={42}
          onClick={toggleAssistant}
          className="cursor-pointer"
        />
      </div>

      <AssistantHUD />
    </>
  );
}

export default HireMateAssistant;
