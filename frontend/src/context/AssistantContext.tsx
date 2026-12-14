"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "./AuthContext";
import { useLanguage } from "./LanguageContext";
import { usePlatformSettings } from "./PlatformSettingsContext";
import { announceAssistantDataChanged } from "@/lib/assistantEvents";
import { isAdminRoute } from "@/lib/adminRoute";
import {
  fetchGreeting,
  fetchDailyBriefing,
  fetchWeather,
  sendMessageToAssistant,
  executeAssistantAction,
} from "@/services/assistantApi";
import {
  jarvisVoiceService,
  type JarvisVoiceState,
} from "@/services/jarvisVoiceService";
import {
  JARVIS_VOICE_CONFIG,
  AISHA_LANGUAGE_CAPABILITIES,
  type JarvisVoiceIdentity,
} from "@/services/jarvisVoiceConfig";
import type {
  AssistantGreeting,
  AssistantMessage,
  AssistantOrbState,
  ConfirmationPayload,
  DailyBriefing,
  WeatherData,
} from "@/types/assistant";

// Web Speech types
interface RecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((e: any) => void) | null;
  onresult: ((e: any) => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}
type RecognitionCtor = new () => RecognitionLike;
type SpeechWindow = Window & {
  SpeechRecognition?: RecognitionCtor;
  webkitSpeechRecognition?: RecognitionCtor;
};

export { JARVIS_VOICE_CONFIG };

interface AssistantContextValue {
  isOpen: boolean;
  isMinimized: boolean;
  orbState: AssistantOrbState;
  messages: AssistantMessage[];
  activeTranscript: string;
  continuousVoice: boolean;
  isMuted: boolean;
  isListening: boolean;
  isSpeaking: boolean;
  autoplayBlocked: boolean;
  jarvisVoice: JarvisVoiceIdentity;
  voiceState: JarvisVoiceState;
  greeting: AssistantGreeting | null;
  weather: WeatherData | null;
  briefing: DailyBriefing | null;
  pendingConfirmation: ConfirmationPayload | null;
  openAssistant: () => void;
  closeAssistant: () => void;
  toggleAssistant: () => void;
  toggleMinimize: () => void;
  toggleContinuousVoice: () => void;
  toggleMute: () => void;
  startVoiceGreeting: () => void;
  startListening: () => void;
  stopListening: () => void;
  sendMessage: (text: string) => Promise<void>;
  confirmPendingAction: () => Promise<void>;
  cancelPendingAction: () => void;
  loadDailyBriefing: () => Promise<void>;
  loadWeather: () => Promise<void>;
  speakText: (text: string, options?: { isGreeting?: boolean }) => void;
  stopSpeaking: () => void;
}

const AssistantContext = createContext<AssistantContextValue | undefined>(
  undefined,
);

export function AssistantProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  // The Admin Portal has its own assistant (components/admin/AdminAssistant). This Worker / Employer
  // provider must stay completely idle there: no greeting, no speech, no location prompt.
  const onAdminRoute = isAdminRoute(pathname);
  const { authenticated, role, user } = useAuth();
  const { language } = useLanguage();
  // Admin Settings → JARVIS: `jarvisEnabled` hides/blocks the assistant, `voiceEnabled` the voice features.
  const { jarvisEnabled, voiceEnabled } = usePlatformSettings();

  const [isOpen, setIsOpen] = useState(false);
  const [isMinimized, setIsMinimized] = useState(false);
  const [orbState, setOrbState] = useState<AssistantOrbState>("idle");
  const [messages, setMessages] = useState<AssistantMessage[]>([]);
  const [activeTranscript, setActiveTranscript] = useState("");
  const [continuousVoice, setContinuousVoice] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);

  const [greeting, setGreeting] = useState<AssistantGreeting | null>(null);
  const [weather, setWeather] = useState<WeatherData | null>(null);
  const [briefing, setBriefing] = useState<DailyBriefing | null>(null);
  const [pendingConfirmation, setPendingConfirmation] =
    useState<ConfirmationPayload | null>(null);

  const recogRef = useRef<RecognitionLike | null>(null);
  const coordsRef = useRef<{ latitude?: number; longitude?: number }>({});
  const silenceTimerRef = useRef<NodeJS.Timeout | null>(null);
  const welcomedUserIdRef = useRef<string | null>(null);
  const pendingTranscriptRef = useRef<string>("");
  const transcriptDispatchedRef = useRef<boolean>(false);
  const speakTextRef = useRef<
    (text: string, options?: { isGreeting?: boolean }) => void
  >(() => {});
  const startListeningRef = useRef<() => void>(() => {});
  const isOpenRef = useRef(isOpen);
  isOpenRef.current = isOpen;

  const [voiceState, setVoiceState] = useState<JarvisVoiceState>(() =>
    jarvisVoiceService.getState(),
  );

  useEffect(() => {
    const unsubscribe = jarvisVoiceService.subscribe((vState) => {
      setVoiceState(vState);
      setIsSpeaking(vState.isSpeaking);
      if (vState.isSpeaking) {
        setOrbState("speaking");
      }
    });
    return () => {
      unsubscribe();
      jarvisVoiceService.stop();
    };
  }, []);

  useEffect(() => {
    try {
      const savedMute = localStorage.getItem("hm_jarvis_muted");
      if (savedMute) setIsMuted(savedMute === "true");
      const savedContinuous = localStorage.getItem("hm_jarvis_continuous");
      if (savedContinuous) setContinuousVoice(savedContinuous === "true");
    } catch {}
  }, []);

  useEffect(() => {
    if (onAdminRoute) return;
    if (typeof window !== "undefined" && navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          coordsRef.current = {
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
          };
        },
        () => {},
        { timeout: 8000 },
      );
    }
  }, [authenticated, onAdminRoute]);

  const stopSpeaking = useCallback(() => {
    jarvisVoiceService.stop();
    if (typeof window !== "undefined" && window.speechSynthesis) {
      window.speechSynthesis.cancel();
    }
    setIsSpeaking(false);
    if (orbState === "speaking") {
      setOrbState("idle");
    }
  }, [orbState]);

  const sendMessageInternal = useCallback(
    async (text: string, inputMode: "text" | "voice" = "text") => {
      if (!text.trim()) return;

      const userMsg: AssistantMessage = {
        id: `user-${Date.now()}`,
        role: "user",
        content: text.trim(),
        timestamp: new Date().toISOString(),
      };

      setMessages((prev) => [...prev, userMsg]);
      setOrbState("thinking");

      try {
        const res = await sendMessageToAssistant({
          message: text.trim(),
          context: {
            currentRoute: pathname,
            latitude: coordsRef.current.latitude,
            longitude: coordsRef.current.longitude,
            inputMode,
            preferredLanguage: language,
          },
        });

        const assistantMsg: AssistantMessage = {
          id: `asst-${Date.now()}`,
          role: "assistant",
          content: res.reply,
          timestamp: new Date().toISOString(),
          action: res.action,
          suggestedQueries: res.suggestedQueries,
          error: res.error,
        };

        setMessages((prev) => [...prev, assistantMsg]);

        if (res.action?.route) {
          router.push(res.action.route);
        } else if (res.action?.clientAction?.route) {
          router.push(res.action.clientAction.route);
        }
        if (res.action?.prefill && typeof window !== "undefined") {
          window.dispatchEvent(
            new CustomEvent("hiremate:prefill-job", {
              detail: res.action.prefill,
            }),
          );
        }

        if (res.action?.requiresConfirmation) {
          setPendingConfirmation(res.action as ConfirmationPayload);
          setOrbState("confirmation");
        } else if (res.action?.type === "cancel_confirmation") {
          setPendingConfirmation(null);
          setOrbState("idle");
        } else if (res.action) {
          setOrbState("executing");
          setTimeout(() => setOrbState("success"), 1200);
          setTimeout(() => setOrbState("idle"), 2500);
        } else {
          setOrbState("idle");
        }

        speakTextRef.current(res.reply);
      } catch (err: any) {
        const errorMsg: AssistantMessage = {
          id: `err-${Date.now()}`,
          role: "assistant",
          content:
            "I am having trouble communicating with the server right now. Please try again.",
          timestamp: new Date().toISOString(),
          error: err.message,
        };
        setMessages((prev) => [...prev, errorMsg]);
        setOrbState("error");
        speakTextRef.current(
          "I encountered a connection error. Please try again.",
        );
        setTimeout(() => setOrbState("idle"), 3000);
      }
    },
    [pathname, router, language],
  );

  const sendMessage = useCallback(
    async (text: string) => {
      await sendMessageInternal(text, "text");
    },
    [sendMessageInternal],
  );

  const commitTranscript = useCallback(
    (textOverride?: string) => {
      if (silenceTimerRef.current) {
        clearTimeout(silenceTimerRef.current);
        silenceTimerRef.current = null;
      }
      const rawToSend = (textOverride || pendingTranscriptRef.current).trim();

      const toSend = rawToSend.replace(/[.,!?;:]+$/g, "").trim() || rawToSend;
      if (toSend && !transcriptDispatchedRef.current) {
        transcriptDispatchedRef.current = true;
        pendingTranscriptRef.current = "";
        setActiveTranscript("");
        try {
          recogRef.current?.abort();
        } catch {}
        setIsListening(false);
        setOrbState("thinking");
        sendMessageInternal(toSend, "voice");
      }
    },
    [sendMessageInternal],
  );

  const stopListening = useCallback(() => {
    if (silenceTimerRef.current) {
      clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }
    const currentText = pendingTranscriptRef.current.trim();
    if (currentText && !transcriptDispatchedRef.current) {
      commitTranscript(currentText);
      return;
    }
    try {
      recogRef.current?.stop();
    } catch {}
    setIsListening(false);
    setActiveTranscript("");
    if (orbState === "listening") {
      setOrbState("idle");
    }
  }, [orbState, commitTranscript]);

  const speakText = useCallback(
    (text: string, options?: { isGreeting?: boolean }) => {
      if (isMuted || !voiceEnabled || !text) return;

      jarvisVoiceService.speak(text, {
        language,
        onStart: () => {
          setIsSpeaking(true);
          setOrbState("speaking");
          setAutoplayBlocked(false);
        },
        onEnd: () => {
          setIsSpeaking(false);
          setOrbState("idle");
          if (continuousVoice && isOpenRef.current) {
            setTimeout(() => {
              startListeningRef.current?.();
            }, 400);
          }
        },
        onError: (err) => {
          setIsSpeaking(false);
          setOrbState("idle");
          if (options?.isGreeting) {
            setAutoplayBlocked(true);
          }
          console.warn("[JARVIS Alisha Voice]", err.message);
        },
      });
    },
    [isMuted, voiceEnabled, language, continuousVoice],
  );

  speakTextRef.current = speakText;

  const startListeningInternal = useCallback(() => {
    if (!voiceEnabled) return;
    const w = window as SpeechWindow;
    const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Ctor) return;

    stopSpeaking();

    try {
      recogRef.current?.abort();
    } catch {}

    pendingTranscriptRef.current = "";
    transcriptDispatchedRef.current = false;

    const recog = new Ctor();
    recog.continuous = false;
    recog.interimResults = true;
    recog.maxAlternatives = 1;
    recog.lang =
      language === "hi" ? "hi-IN" : language === "mr" ? "mr-IN" : "en-IN";

    recog.onstart = () => {
      setIsListening(true);
      setOrbState("listening");
      setActiveTranscript("");
      transcriptDispatchedRef.current = false;
    };

    recog.onresult = (e: any) => {
      let interim = "";
      let final = "";
      for (let i = 0; i < e.results.length; ++i) {
        if (e.results[i].isFinal) {
          final += e.results[i][0].transcript;
        } else {
          interim += e.results[i][0].transcript;
        }
      }
      const heard = (final || interim).trim();
      if (heard) {
        pendingTranscriptRef.current = heard;
        setActiveTranscript(heard);
      }

      if (silenceTimerRef.current) clearTimeout(silenceTimerRef.current);
      if (final.trim()) {
        commitTranscript(final.trim());
      } else if (interim.trim()) {
        silenceTimerRef.current = setTimeout(() => {
          commitTranscript(interim.trim());
        }, 800);
      }
    };

    recog.onerror = () => {
      if (
        pendingTranscriptRef.current.trim() &&
        !transcriptDispatchedRef.current
      ) {
        commitTranscript();
      } else {
        setIsListening(false);
        setOrbState("idle");
      }
    };

    recog.onend = () => {
      if (
        pendingTranscriptRef.current.trim() &&
        !transcriptDispatchedRef.current
      ) {
        commitTranscript();
      } else {
        setIsListening(false);
        if (orbState === "listening") {
          setOrbState("idle");
        }
      }
    };

    recogRef.current = recog;
    startListeningRef.current = startListeningInternal;
    try {
      recog.start();
    } catch {
      setIsListening(false);
    }
  }, [voiceEnabled, language, stopSpeaking, orbState, commitTranscript]);

  const startListening = useCallback(() => {
    startListeningInternal();
  }, [startListeningInternal]);

  const confirmPendingAction = useCallback(async () => {
    if (!pendingConfirmation) return;
    setOrbState("executing");

    try {
      const res = await executeAssistantAction(
        pendingConfirmation.action,
        pendingConfirmation.details,
      );

      const confirmMsg: AssistantMessage = {
        id: `conf-${Date.now()}`,
        role: "system",
        content: `Action executed successfully: ${res.result?.message || pendingConfirmation.title}`,
        timestamp: new Date().toISOString(),
      };

      setMessages((prev) => [...prev, confirmMsg]);
      setPendingConfirmation(null);
      setOrbState("success");
      if (pendingConfirmation.action === "update_profile") {
        announceAssistantDataChanged({
          area: "profile",
          worker: res.result?.profile,
        });
      } else if (
        pendingConfirmation.action === "create_job_post" ||
        pendingConfirmation.action === "post_job"
      ) {
        announceAssistantDataChanged({ area: "jobs" });
      }

      speakText(
        res.result?.message || "Action confirmed and executed successfully.",
      );
      setTimeout(() => setOrbState("idle"), 2000);
    } catch (err: any) {
      setOrbState("error");
      const errMsg: AssistantMessage = {
        id: `err-conf-${Date.now()}`,
        role: "system",
        content: `Failed to execute: ${err.message}`,
        timestamp: new Date().toISOString(),
        error: err.message,
      };
      setMessages((prev) => [...prev, errMsg]);
      speakText(`Error: ${err.message}`);
      setTimeout(() => setOrbState("idle"), 3000);
    }
  }, [pendingConfirmation, speakText]);

  const cancelPendingAction = useCallback(() => {
    setPendingConfirmation(null);
    setOrbState("idle");
    const cancelMsg: AssistantMessage = {
      id: `canc-${Date.now()}`,
      role: "system",
      content: "Action cancelled.",
      timestamp: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, cancelMsg]);
    speakText("Action cancelled.");
  }, [speakText]);
  const loadWeather = useCallback(async () => {
    try {
      const w = await fetchWeather(coordsRef.current);
      setWeather(w);
    } catch {}
  }, []);

  const loadDailyBriefing = useCallback(async () => {
    try {
      setOrbState("thinking");
      const b = await fetchDailyBriefing(coordsRef.current);
      setBriefing(b);
      setOrbState("idle");
      if (b.voiceBriefing) {
        speakText(b.voiceBriefing);
      }
    } catch {
      setOrbState("error");
      setTimeout(() => setOrbState("idle"), 2000);
    }
  }, [speakText]);

  // Switched off while in use: close the panel / stop any speech and listening right away.
  useEffect(() => {
    if (jarvisEnabled) return;
    setIsOpen(false);
    setOrbState("idle");
  }, [jarvisEnabled]);

  useEffect(() => {
    if (voiceEnabled) return;
    jarvisVoiceService.stop();
    try {
      recogRef.current?.abort();
    } catch {}
    setIsListening(false);
    setIsSpeaking(false);
    setAutoplayBlocked(false);
  }, [voiceEnabled]);

  useEffect(() => {
    // Entering /admin: drop any Worker / Employer assistant state and silence it, so a leftover
    // Worker / Employer session in this browser can never greet (or speak) inside the Admin Portal.
    if (onAdminRoute) {
      jarvisVoiceService.stop();
      try {
        recogRef.current?.abort();
      } catch {}
      setIsOpen(false);
      setIsListening(false);
      setIsSpeaking(false);
      setOrbState("idle");
      setGreeting(null);
      setBriefing(null);
      setMessages([]);
      setPendingConfirmation(null);
      welcomedUserIdRef.current = null;
      return;
    }

    if (!authenticated || !user) {
      setGreeting(null);
      setBriefing(null);
      setMessages([]);
      welcomedUserIdRef.current = null;
      return;
    }

    // JARVIS off: no greeting call at all (the backend would answer 503).
    if (!jarvisEnabled) return;

    const currentUserId = (user as any)._id || (user as any).id || role;
    if (welcomedUserIdRef.current === currentUserId) {
      return;
    }
    welcomedUserIdRef.current = currentUserId;

    let isSubscribed = true;
    fetchGreeting(coordsRef.current)
      .then((g) => {
        if (!isSubscribed) return;
        setGreeting(g);
        if (g.weather) setWeather(g.weather);

        setMessages((prev) => {
          if (prev.length === 0) {
            return [
              {
                id: `greet-${Date.now()}`,
                role: "assistant",
                content: g.spokenGreeting,
                timestamp: g.timestamp,
                suggestedQueries: g.suggestedActions.map((a) => a.query),
              },
            ];
          }
          return prev;
        });
        setIsOpen(true);
        setOrbState("greeting");
        if (!isMuted) {
          speakTextRef.current(g.spokenGreeting, { isGreeting: true });
        }
      })
      .catch(() => {});

    return () => {
      isSubscribed = false;
    };
  }, [authenticated, user, role, isMuted, jarvisEnabled, onAdminRoute]);

  const startVoiceGreeting = useCallback(() => {
    setAutoplayBlocked(false);
    if (greeting?.spokenGreeting) {
      speakText(greeting.spokenGreeting);
    }
  }, [greeting, speakText]);

  const openAssistant = useCallback(() => {
    setIsOpen(true);
    setIsMinimized(false);
  }, []);

  const closeAssistant = useCallback(() => {
    setIsOpen(false);
    stopSpeaking();
    stopListening();
  }, [stopSpeaking, stopListening]);

  const toggleAssistant = useCallback(() => {
    if (isOpen) {
      closeAssistant();
    } else {
      openAssistant();
    }
  }, [isOpen, closeAssistant, openAssistant]);

  const toggleMinimize = useCallback(() => {
    setIsMinimized((prev) => !prev);
  }, []);

  const toggleContinuousVoice = useCallback(() => {
    setContinuousVoice((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("hm_jarvis_continuous", String(next));
      } catch {}
      return next;
    });
  }, []);

  const toggleMute = useCallback(() => {
    setIsMuted((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("hm_jarvis_muted", String(next));
      } catch {}
      if (next) {
        stopSpeaking();
      }
      return next;
    });
  }, [stopSpeaking]);

  const value: AssistantContextValue = {
    isOpen,
    isMinimized,
    orbState,
    messages,
    activeTranscript,
    continuousVoice,
    isMuted,
    isListening,
    isSpeaking,
    autoplayBlocked,
    jarvisVoice: JARVIS_VOICE_CONFIG,
    voiceState,
    greeting,
    weather,
    briefing,
    pendingConfirmation,
    openAssistant,
    closeAssistant,
    toggleAssistant,
    toggleMinimize,
    toggleContinuousVoice,
    toggleMute,
    startVoiceGreeting,
    startListening,
    stopListening,
    sendMessage,
    confirmPendingAction,
    cancelPendingAction,
    loadDailyBriefing,
    loadWeather,
    speakText,
    stopSpeaking,
  };

  return (
    <AssistantContext.Provider value={value}>
      {children}
    </AssistantContext.Provider>
  );
}

export function useAssistant(): AssistantContextValue {
  const context = useContext(AssistantContext);
  if (!context) {
    throw new Error("useAssistant must be used within an AssistantProvider");
  }
  return context;
}
