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
import { useOptionalAdminAuth } from "./AdminAuthContext";
import { useLanguage } from "./LanguageContext";
import { usePlatformSettings } from "./PlatformSettingsContext";
import { announceAssistantDataChanged } from "@/lib/assistantEvents";
import { isAdminRoute, resolveJarvisRole } from "@/lib/adminRoute";
import {
  greetAdmin,
  respondToAdmin,
  resetAdminAssistantCache,
  executeAdminAction,
  toAssistantResponse,
} from "@/lib/adminAssistantEngine";
import { refreshAdminBadges } from "@/hooks/useAdminBadges";
import { getJarvisRoleProfile, type JarvisRoleProfile } from "@/lib/jarvisRoles";
import {
  type AssistantResponse,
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
import { isWakeMicOpen, learnExclusiveMic, needsExclusiveMic, setVoiceCapture } from "@/hooks/useWakeWord";
import {
  JARVIS_VOICE_CONFIG,
  AISHA_LANGUAGE_CAPABILITIES,
  type JarvisVoiceIdentity,
} from "@/services/jarvisVoiceConfig";
import type {
  AssistantGreeting,
  AssistantLink,
  AssistantMessage,
  AssistantOrbState,
  AssistantRole,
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
  /** Role JARVIS is serving right now ("admin" on /admin/*, otherwise the signed-in Worker / Employer). */
  assistantRole: AssistantRole | null;
  /** Whether JARVIS should be shown at all for the current route + identity. */
  isAvailable: boolean;
  /** Role-specific labels, suggestion chips and placeholders for the HUD. */
  roleProfile: JarvisRoleProfile;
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

// Speech recognition hears the wake phrase too ("Hey Jarvis, show jobs"). It is not part of the command.
const stripWakePhrase = (text: string) =>
  text.replace(/^\s*(?:(?:hey|hi|hello|ok|okay)[\s,]+)?jarvis\b[\s,.!?:;-]*/i, "").trim();

const BRAVE_VOICE_MESSAGE =
  "Brave blocks the speech service that voice input needs, so I can't hear commands in this browser. Please open HireMate in Chrome or Edge to talk to me, or type your message here.";

export function AssistantProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { authenticated, role, user } = useAuth();
  const adminAuth = useOptionalAdminAuth();

  // ── Role detection (single source of truth: resolveJarvisRole in lib/adminRoute) ─────────
  // /admin/* ALWAYS means the Admin role and AdminAuthContext, even if a Worker / Employer session
  // is still stored in this browser. Everywhere else it is the signed-in Worker / Employer.
  const onAdminRoute = isAdminRoute(pathname);
  const admin = adminAuth?.admin ?? null;
  const resolved = resolveJarvisRole({
    pathname,
    admin: adminAuth ? { status: adminAuth.status, id: admin?.id ?? null } : null,
    site: { authenticated, role: role ?? null, userId: (user as any)?._id || (user as any)?.id || "" },
  });
  const assistantRole: AssistantRole | null = resolved.role;
  const isAdminRole = assistantRole === "admin";
  const adminSignedIn = isAdminRole && !resolved.adminGuest;
  const siteRole: AssistantRole | null = isAdminRole ? null : assistantRole;
  // The identity whose conversation this is. A change wipes the session (see the reset effect).
  const identityKey = resolved.identityKey;
  const identityKeyRef = useRef<string | null>(identityKey);
  identityKeyRef.current = identityKey;
  const { language } = useLanguage();
  // Admin Settings → JARVIS: `jarvisEnabled` hides/blocks the assistant for Workers / Employers, `voiceEnabled`
  // the voice features. The Admin role is not tied to the Worker / Employer switch, so admins keep their help.
  const { jarvisEnabled, voiceEnabled } = usePlatformSettings();
  const isAvailable = isAdminRole || (!!siteRole && jarvisEnabled);
  const roleProfile = getJarvisRoleProfile(assistantRole ?? "worker", { admin, pathname: pathname ?? "" });
  // Admin replies are English-only (voice recognition and speech follow).
  const voiceLanguage = isAdminRole ? "en" : language;

  const [isOpen, setIsOpen] = useState(false);
  const [isMinimized, setIsMinimized] = useState(false);
  const [orbState, setOrbState] = useState<AssistantOrbState>("idle");
  const [messages, setMessages] = useState<AssistantMessage[]>([]);
  const [activeTranscript, setActiveTranscript] = useState("");
  const [continuousVoice, setContinuousVoice] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const isListeningRef = useRef(false);
  isListeningRef.current = isListening;
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);

  const [greeting, setGreeting] = useState<AssistantGreeting | null>(null);
  const [weather, setWeather] = useState<WeatherData | null>(null);
  const [briefing, setBriefing] = useState<DailyBriefing | null>(null);
  const confirmingRef = useRef(false);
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
  // Voice capture: the person wants the mic open until they stop it or a command is sent.
  const wantListeningRef = useRef(false);
  const captureRef = useRef(false);
  const restartsRef = useRef<number[]>([]);
  // Why the recognition session that just ended should be reopened on its own (see recog.onend).
  const retryReasonRef = useRef<"network" | "mic" | null>(null);
  const networkRetriesRef = useRef(0);
  const unsupportedToldRef = useRef(false);
  // Brave ships the Web Speech API but blocks the speech service behind it, so it fails with "network" every time.
  const braveRef = useRef(false);
  const braveToldRef = useRef(false);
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
    if (onAdminRoute || !siteRole) return;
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
  }, [authenticated, onAdminRoute, siteRole]);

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

      // No role (signed out, or a route JARVIS does not serve): nothing to talk to.
      if (!assistantRole) return;
      const askedAs = identityKeyRef.current;

      setMessages((prev) => [...prev, userMsg]);
      setOrbState("thinking");

      try {
        // Same pipeline for every role; only the "brain" differs. Admin never touches /api/assistant
        // (Worker / Employer bearer token) — it answers from AdminAuthContext + the Admin API.
        let res: AssistantResponse & { links?: AssistantLink[]; spokenReply?: string };
        if (isAdminRole) {
          res = toAssistantResponse(
            await respondToAdmin(text, { admin: adminSignedIn ? admin : null, pathname: pathname ?? "" }),
          );
        } else {
          res = await sendMessageToAssistant({
            message: text.trim(),
            context: {
              currentRoute: pathname,
              latitude: coordsRef.current.latitude,
              longitude: coordsRef.current.longitude,
              inputMode,
              preferredLanguage: language,
            },
          });
        }

        // Signed out / switched account / left the portal while waiting: drop the late answer.
        if (identityKeyRef.current !== askedAs) return;

        const assistantMsg: AssistantMessage = {
          id: `asst-${Date.now()}`,
          role: "assistant",
          content: res.reply,
          timestamp: new Date().toISOString(),
          action: res.action,
          suggestedQueries: res.suggestedQueries,
          links: res.links,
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

        speakTextRef.current(res.spokenReply ?? res.reply);
      } catch (err: any) {
        if (identityKeyRef.current !== askedAs) return;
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
    [pathname, router, language, assistantRole, isAdminRole, adminSignedIn, admin],
  );

  const sendMessage = useCallback(
    async (text: string) => {
      await sendMessageInternal(text, "text");
    },
    [sendMessageInternal],
  );

  // Tells the wake-word detector that speech recognition is using the microphone, so that on devices that cannot
  // share it the detector releases it for the capture and takes it back afterwards. The store is idempotent, and
  // calling again while active just refreshes the claim, so a long keep-alive capture is never mistaken for a leak.
  const setCapture = useCallback((active: boolean) => {
    captureRef.current = active;
    setVoiceCapture("assistant", active);
  }, []);

  const endCapture = useCallback(() => {
    wantListeningRef.current = false;
    setIsListening(false);
    setActiveTranscript("");
    setOrbState((state) => (state === "listening" ? "idle" : state));
    setCapture(false);
  }, [setCapture]);

  // Everything that belongs to one speech-recognition session, torn down in one place. The instance is detached
  // first, so its late "end" / "result" events can no longer restart or feed a session that is already over.
  const resetVoiceSession = useCallback(() => {
    wantListeningRef.current = false;
    if (silenceTimerRef.current) {
      clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }
    pendingTranscriptRef.current = "";
    retryReasonRef.current = null;
    const recog = recogRef.current;
    recogRef.current = null;
    try {
      recog?.abort();
    } catch {}
    setIsListening(false);
    setActiveTranscript("");
    setCapture(false);
  }, [setCapture]);

  const commitTranscript = useCallback(
    (textOverride?: string) => {
      if (silenceTimerRef.current) {
        clearTimeout(silenceTimerRef.current);
        silenceTimerRef.current = null;
      }
      const rawToSend = (textOverride || pendingTranscriptRef.current).trim();
      const withoutWake = stripWakePhrase(rawToSend);
      if (rawToSend && !withoutWake) {
        // Only the wake phrase was heard. Not a command: discard it and keep listening for the real one.
        pendingTranscriptRef.current = "";
        setActiveTranscript("");
        return;
      }

      const toSend = withoutWake.replace(/[.,!?;:]+$/g, "").trim() || withoutWake;
      if (toSend && !transcriptDispatchedRef.current) {
        transcriptDispatchedRef.current = true;
        wantListeningRef.current = false;
        pendingTranscriptRef.current = "";
        setActiveTranscript("");
        const finished = recogRef.current;
        recogRef.current = null; // late events from this session are ignored from here on
        try {
          finished?.abort();
        } catch {}
        setIsListening(false);
        setCapture(false);
        setOrbState("thinking");
        sendMessageInternal(toSend, "voice");
      }
    },
    [sendMessageInternal, setCapture],
  );

  const stopListening = useCallback(() => {
    wantListeningRef.current = false; // a manual stop must not be undone by the keep-alive restart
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
    setCapture(false);
    setOrbState((state) => (state === "listening" ? "idle" : state));
  }, [commitTranscript, setCapture]);

  const speakText = useCallback(
    (text: string, options?: { isGreeting?: boolean }) => {
      if (isMuted || !voiceEnabled || !text) return;
      // The person woke JARVIS while a reply was still being prepared and is talking now. The reply still lands
      // in the chat; it just isn't spoken over them.
      if (isListeningRef.current) return;

      jarvisVoiceService.speak(text, {
        language: voiceLanguage,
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
    [isMuted, voiceEnabled, voiceLanguage, continuousVoice],
  );

  speakTextRef.current = speakText;

  const startListeningInternal = useCallback(() => {
    if (!voiceEnabled) return;
    const w = window as SpeechWindow;
    const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;

    const tell = (content: string, error: string) =>
      setMessages((prev) => [
        ...prev,
        { id: `mic-${Date.now()}`, role: "assistant", content, timestamp: new Date().toISOString(), error },
      ]);
    // A problem that retrying cannot fix: say what it is, release the mic, and stop.
    const fail = (content: string, error: string) => {
      tell(content, error);
      endCapture();
      setOrbState("idle");
    };

    if (!Ctor) {
      // Said once: wake-up can still fire here, and every "Hey Jarvis" must not add the same message again.
      if (!unsupportedToldRef.current) {
        unsupportedToldRef.current = true;
        tell("Voice input isn't supported in this browser. Please use Chrome or Edge, or type your message.", "unsupported");
      }
      return;
    }
    if (braveRef.current) {
      // Don't start an attempt that is certain to fail. Explain once, so a wake-up doesn't flood the chat.
      if (!braveToldRef.current) {
        braveToldRef.current = true;
        tell(BRAVE_VOICE_MESSAGE, "mic-brave");
      }
      return;
    }

    stopSpeaking();

    const wasActive = wantListeningRef.current;
    wantListeningRef.current = true;
    // Only phones hand the microphone over from the wake detector (it keeps running on desktop).
    const handingOver = needsExclusiveMic() && !captureRef.current;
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
      voiceLanguage === "hi" ? "hi-IN" : voiceLanguage === "mr" ? "mr-IN" : "en-IN";

    // Late events from an instance that has been replaced must never touch the current session.
    const isCurrent = () => recogRef.current === recog;

    recog.onstart = () => {
      if (!isCurrent()) return;
      setIsListening(true);
      setOrbState("listening");
      setActiveTranscript("");
      transcriptDispatchedRef.current = false;
    };

    recog.onresult = (e: any) => {
      if (!isCurrent()) return;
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
        networkRetriesRef.current = 0; // the speech service is reachable again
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

    recog.onerror = (e: any) => {
      if (!isCurrent() || transcriptDispatchedRef.current) return;
      const code = e?.error;
      if (code === "not-allowed" || code === "service-not-allowed") {
        fail("Microphone access is blocked. Allow it in your browser's site settings, then tap the mic again.", "mic-blocked");
      } else if (code === "audio-capture") {
        if (!needsExclusiveMic() && isWakeMicOpen()) {
          // This device cannot share the microphone with the wake detector. Hand it over from now on and
          // reopen the session by itself once the detector has let go (see onend).
          learnExclusiveMic();
          retryReasonRef.current = "mic";
        } else {
          fail("I can't reach a microphone. Check that one is connected and not in use by another app.", "mic-unavailable");
        }
      } else if (code === "network") {
        if (braveRef.current) {
          braveToldRef.current = true;
          fail(BRAVE_VOICE_MESSAGE, "mic-brave");
        } else {
          retryReasonRef.current = "network"; // a hiccup: onend retries a couple of times before giving up
        }
      }
      // "no-speech" and "aborted" are normal endings: onend decides whether to keep listening.
    };

    recog.onend = () => {
      if (!isCurrent() || transcriptDispatchedRef.current) return;
      if (pendingTranscriptRef.current.trim()) {
        commitTranscript();
        return;
      }
      if (!wantListeningRef.current) {
        endCapture();
        return;
      }
      // Nothing was said before the browser closed the session (it does this after a few quiet seconds), or it
      // hit a recoverable error. Keep the mic open until the person stops it, unless it keeps failing.
      const reason = retryReasonRef.current;
      retryReasonRef.current = null;
      let delay = 150;
      if (reason === "network") {
        networkRetriesRef.current += 1;
        if (networkRetriesRef.current > 2) {
          networkRetriesRef.current = 0;
          fail("Voice recognition lost its connection. Check your internet and tap the mic to try again.", "mic-network");
          return;
        }
        delay = 800;
      } else if (reason === "mic") {
        delay = 500; // the wake detector is releasing the microphone
      } else {
        const now = Date.now();
        restartsRef.current = restartsRef.current.filter((t) => now - t < 3000);
        if (restartsRef.current.length >= 3) {
          fail("The microphone keeps closing. Tap the mic to try again.", "mic-unstable");
          return;
        }
        restartsRef.current.push(now);
      }
      setTimeout(() => {
        if (isCurrent() && wantListeningRef.current && !transcriptDispatchedRef.current) {
          startListeningRef.current();
        }
      }, delay);
    };

    recogRef.current = recog;
    startListeningRef.current = startListeningInternal;

    // Show the listening state at once, so the mic button reads "stop" and a second tap stops rather than restarts.
    setIsListening(true);
    setOrbState("listening");
    setCapture(true);
    // Phones: give the wake detector a moment to release the microphone. Replacing a session that is still
    // open (a wake-up while listening, or a keep-alive restart) waits briefly so the old one fully closes.
    const begin = (tries: number) => {
      if (!isCurrent()) return;
      try {
        recog.start();
      } catch {
        // Usually the previous session is still closing. Give it a moment and try again before giving up.
        if (tries < 2) {
          try {
            recog.abort();
          } catch {}
          setTimeout(() => begin(tries + 1), 250);
          return;
        }
        fail("I couldn't start the microphone. Please tap the mic to try again.", "mic-start");
      }
    };
    setTimeout(() => begin(0), handingOver ? 200 : wasActive ? 100 : 0);
  }, [voiceEnabled, voiceLanguage, stopSpeaking, commitTranscript, endCapture, setCapture]);

  useEffect(() => {
    const brave = (navigator as unknown as { brave?: { isBrave?: () => Promise<boolean> } }).brave;
    brave?.isBrave?.().then((yes) => { braveRef.current = Boolean(yes); }).catch(() => {});
  }, []);

  // Never leave the microphone open if the assistant goes away.
  useEffect(
    () => () => {
      wantListeningRef.current = false;
      try {
        recogRef.current?.abort();
      } catch {}
      setVoiceCapture("assistant", false);
    },
    [],
  );

  const startListening = useCallback(() => {
    startListeningInternal();
  }, [startListeningInternal]);

  const confirmPendingAction = useCallback(async () => {
    if (!pendingConfirmation || confirmingRef.current) return;
    // Admin cards (suspend / reactivate an account) are run by the Admin engine, never by /api/assistant.
    if (isAdminRole && !adminSignedIn) {
      setPendingConfirmation(null);
      setOrbState("idle");
      return;
    }
    confirmingRef.current = true;
    setOrbState("executing");

    try {
      let res: { result?: { message?: string; profile?: any } };
      if (isAdminRole) {
        const done = await executeAdminAction(admin, pendingConfirmation.action, pendingConfirmation.details);
        res = { result: { message: done.message } };
        announceAssistantDataChanged({ area: "admin-users" });
        refreshAdminBadges();
      } else {
        res = await executeAssistantAction(pendingConfirmation.action, pendingConfirmation.details);
      }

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
    } finally {
      confirmingRef.current = false;
    }
  }, [pendingConfirmation, speakText, isAdminRole, adminSignedIn, admin]);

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
    if (isAdminRole) return;
    try {
      const w = await fetchWeather(coordsRef.current);
      setWeather(w);
    } catch {}
  }, [isAdminRole]);

  const loadDailyBriefing = useCallback(async () => {
    if (isAdminRole) return;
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
  }, [speakText, isAdminRole]);

  // Switched off while in use: close the panel / stop any speech and listening right away.
  useEffect(() => {
    if (jarvisEnabled || isAdminRole) return;
    setIsOpen(false);
    setOrbState("idle");
  }, [jarvisEnabled, isAdminRole]);

  useEffect(() => {
    if (voiceEnabled) return;
    jarvisVoiceService.stop();
    resetVoiceSession();
    setIsSpeaking(false);
    setAutoplayBlocked(false);
  }, [voiceEnabled, resetVoiceSession]);

  // A different identity (sign in / out, another account, entering or leaving the Admin Portal): wipe the
  // conversation, silence speech and drop cached platform data, so nothing from one role or session is
  // ever shown, spoken or answered to the next.
  useEffect(() => {
    jarvisVoiceService.stop();
    resetVoiceSession();
    resetAdminAssistantCache();
    setIsOpen(false);
    setIsSpeaking(false);
    setOrbState("idle");
    setGreeting(null);
    setBriefing(null);
    setWeather(null);
    setMessages([]);
    setPendingConfirmation(null);
    welcomedUserIdRef.current = null;
  }, [identityKey, resetVoiceSession]);

  // Worker / Employer: spoken welcome + panel opens (unchanged behaviour).
  useEffect(() => {
    if (!siteRole || !user) return;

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
  }, [siteRole, user, role, isMuted, jarvisEnabled]);

  // Admin: the greeting (role + what needs attention) is prepared quietly and shown when the admin opens
  // JARVIS. No auto-open and no spoken welcome inside the portal.
  useEffect(() => {
    if (!isAdminRole || !identityKey) return;
    if (welcomedUserIdRef.current === identityKey) return;
    welcomedUserIdRef.current = identityKey;

    let isSubscribed = true;
    greetAdmin({ admin: adminSignedIn ? admin : null, pathname: pathname ?? "" }).then((reply) => {
      if (!isSubscribed || identityKeyRef.current !== identityKey) return;
      const out = toAssistantResponse(reply);
      setMessages((prev) =>
        prev.length > 0
          ? prev
          : [
              {
                id: `greet-${Date.now()}`,
                role: "assistant",
                content: out.reply,
                timestamp: new Date().toISOString(),
                links: out.links,
              },
            ],
      );
    });

    return () => {
      isSubscribed = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdminRole, identityKey, adminSignedIn]);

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
    assistantRole,
    isAvailable,
    roleProfile,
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