"use client";

import { useState } from "react";
import { FiMic, FiMicOff } from "react-icons/fi";
import { useAssistant } from "../../context/AssistantContext";
import { usePlatformSettings } from "@/context/PlatformSettingsContext";
import { useWakeWord } from "@/hooks/useWakeWord";

export function WakeIndicator() {
  const { orbState, isListening, isSpeaking, openAssistant, startListening } = useAssistant();
  const { voiceEnabled } = usePlatformSettings();
  const [menu, setMenu] = useState(false);
  const thinking = orbState === "thinking" || orbState === "executing";
  // The wake detector knows by itself when a capture is running (the assistant announces it), so it needs no
  // listening flag from here. It stays armed through every reply and every conversation turn.
  const { words, word, enabled, micOn, error, save } = useWakeWord(voiceEnabled, () => {
    // Heard at any point in a conversation, including while JARVIS is speaking or already listening.
    // Starting voice input cuts off speech in progress and begins a fresh capture (dropping the wake phrase
    // itself), and the conversation history is left untouched.
    openAssistant();
    startListening();
  });

  if (!voiceEnabled || !words.length) return null;

  const text = isListening
    ? "I’m listening..."
    : thinking
      ? "Thinking..."
      : isSpeaking
        ? "Speaking..."
        : !enabled
          ? "Wake-up disabled"
          : error
            ? error
            : micOn
              ? `Say “${word?.phrase}” to wake me up`
              : "Starting wake-up...";
  const live = isListening || (enabled && micOn);

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setMenu((m) => !m)}
        aria-expanded={menu}
        className="flex max-w-[220px] items-center gap-1.5 rounded-full border border-slate-200 bg-white/95 px-3 py-1.5 text-[12px] font-medium text-slate-700 shadow-sm cursor-pointer"
      >
        <span className={`relative shrink-0 ${live ? "text-brand" : "text-slate-400"}`}>
          {live ? <FiMic /> : <FiMicOff />}
          {live && <span className={`absolute -right-1 -top-1 h-1.5 w-1.5 rounded-full bg-brand ${isListening ? "animate-ping" : "animate-pulse"}`} />}
        </span>
        <span role="status" className={`truncate ${thinking ? "animate-pulse" : ""}`}>{text}</span>
      </button>
      {menu && (
        <div className="absolute bottom-full right-0 mb-2 w-56 rounded-xl border border-slate-200 bg-white p-3 text-[12.5px] text-slate-700 shadow-lg">
          <label className="flex items-center justify-between gap-2 font-medium">
            Voice wake-up
            <input type="checkbox" checked={enabled} onChange={(e) => save({ enabled: e.target.checked })} />
          </label>
          <label className="mt-2 block">
            Wake word
            <select className="mt-1 w-full rounded-lg border border-slate-200 p-1.5" value={word?.id ?? ""} onChange={(e) => save({ id: e.target.value })}>
              {words.map((w) => (
                <option key={w.id} value={w.id}>{w.phrase}</option>
              ))}
            </select>
          </label>
          {error && <p className="mt-2 text-red-600">{error}</p>}
        </div>
      )}
    </div>
  );
}