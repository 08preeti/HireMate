"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useLanguage } from "@/context/LanguageContext";
import { matchSkill } from "@/components/ui/VoiceSearch";
import { needsExclusiveMic, setVoiceCapture } from "@/hooks/useWakeWord";

// The Web Speech API is not in TypeScript's DOM typings, so describe the parts we use.
interface RecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
  onresult: ((e: { results: ArrayLike<{ length: number; [i: number]: { transcript: string } }> }) => void) | null;
  start: () => void;
  stop: () => void;
  abort?: () => void;
}
type RecognitionCtor = new () => RecognitionLike;
type SpeechWindow = Window & { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };

/** One-shot voice input in the worker's language. onResult gets the matched skill (or null) and the transcript. */
export function useVoiceInput(onResult: (skill: string | null, transcript: string) => void) {
  const { language } = useLanguage();
  const [listening, setListening] = useState(false);
  const [unsupported, setUnsupported] = useState(false);
  const recogRef = useRef<RecognitionLike | null>(null);

  // Tell the wake detector the microphone is in use, so the two never fight over it (phones cannot share it).
  const release = useCallback(() => setVoiceCapture("voice-input", false), []);

  const stop = useCallback(() => {
    recogRef.current?.stop();
    release();
  }, [release]);

  // Leaving the page mid-recording must not leave the microphone claimed.
  useEffect(
    () => () => {
      try {
        recogRef.current?.abort?.();
      } catch {}
      recogRef.current = null;
      setVoiceCapture("voice-input", false);
    },
    [],
  );

  const start = useCallback(() => {
    const w = window as SpeechWindow;
    const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Ctor) { setUnsupported(true); return; }
    setUnsupported(false);

    const recog = new Ctor();
    recog.lang = language === "hi" ? "hi-IN" : language === "mr" ? "mr-IN" : "en-IN";
    recog.interimResults = false;
    recog.maxAlternatives = 3;
    recog.onstart = () => setListening(true);
    // Both always end the session, so both give the microphone back (the detector then resumes by itself).
    // (A replaced session's late events must not release the claim of the one that replaced it.)
    recog.onend = () => { if (recogRef.current === recog) { setListening(false); release(); } };
    recog.onerror = () => { if (recogRef.current === recog) { setListening(false); release(); } };
    recog.onresult = (e) => {
      const transcript = e.results[0]?.[0]?.transcript ?? "";
      onResult(matchSkill(transcript), transcript);
    };
    recogRef.current = recog;
    setVoiceCapture("voice-input", true);
    // Phones: the wake detector needs a moment to release the microphone before recognition can take it.
    setTimeout(() => {
      if (recogRef.current !== recog) return;
      try {
        recog.start();
      } catch {
        setListening(false);
        release();
      }
    }, needsExclusiveMic() ? 250 : 0);
  }, [language, onResult, release]);

  return { listening, unsupported, start, stop };
}