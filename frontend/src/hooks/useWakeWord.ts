"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { PLATFORM_REFRESH_EVENT } from "@/lib/platformEvents";
import { fetchWakeTicket, fetchWakeWords, type WakeWord } from "@/services/wakeWords";

const KEY = "hiremate_wake_word";
const RAW_WS_URL = process.env.NEXT_PUBLIC_WAKEWORD_WS_URL ?? "";
// Bump when /wake-worklet.js changes so browsers do not keep serving a cached older copy.
const WORKLET_URL = "/wake-worklet.js?v=2";
const READY_TIMEOUT_MS = 20000; // first connection may download the model on the service
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);
const WAKE_COOLDOWN_MS = 1500; // ignore a repeat detection of the same utterance
// Sent by the assistant while speech recognition is using the microphone for a command.
const CAPTURE_EVENT = "hiremate:voice-capture";

/**
 * Phones let speech recognition take the microphone exclusively, so there the wake stream must step aside while
 * a command is captured. Desktop browsers share the microphone, so detection keeps running the whole time.
 */
export const needsExclusiveMic = () =>
  typeof navigator !== "undefined" && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

/**
 * Turns whatever is in NEXT_PUBLIC_WAKEWORD_WS_URL into a socket URL the browser accepts:
 * http(s) -> ws(s), a bare host gets the service's "/ws" path, 0.0.0.0 becomes the page's own host,
 * and an https page never tries a plain ws:// (blocked as mixed content).
 */
function socketUrl(raw: string): string {
  const value = raw.trim();
  if (!value) return "";
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(value) ? value : `ws://${value}`);
    if (url.protocol === "http:") url.protocol = "ws:";
    else if (url.protocol === "https:") url.protocol = "wss:";
    if (url.hostname === "0.0.0.0") url.hostname = window.location.hostname;
    if (window.location.protocol === "https:" && url.protocol === "ws:" && !LOCAL_HOSTS.has(url.hostname)) {
      url.protocol = "wss:";
    }
    if (url.pathname === "" || url.pathname === "/") url.pathname = "/ws";
    return url.toString();
  } catch {
    return "";
  }
}

/**
 * openWakeWord detection. It keeps listening for the wake phrase for as long as wake-up is enabled, including
 * while JARVIS is thinking, speaking or capturing a command, so "Hey Jarvis" works mid-conversation.
 * It never pauses for TTS playback, thinking or command capture, so "Hey Jarvis" interrupts JARVIS at any point.
 * The one exception is phones (see `needsExclusiveMic`), where speech recognition must own the microphone.
 *
 * Wake-up is ON by default. Until the user touches the toggle, every visit and refresh starts listening
 * (the browser asks for the microphone the first time). An explicit ON/OFF choice is remembered.
 */
export function useWakeWord(available: boolean, commandActive: boolean, onWake: () => void) {
  const [words, setWords] = useState<WakeWord[]>([]);
  const [pref, setPref] = useState({ enabled: true, id: "" });
  const [prefLoaded, setPrefLoaded] = useState(false);
  const [blocked, setBlocked] = useState(false); // microphone permission denied or dismissed
  const [attempt, setAttempt] = useState(0);
  const [capturing, setCapturing] = useState(false);
  const [micOn, setMicOn] = useState(false);
  const [error, setError] = useState("");
  const admin = usePathname()?.startsWith("/admin") ?? false;
  const wakeRef = useRef(onWake);
  wakeRef.current = onWake;
  const failures = useRef(0);
  const lastWake = useRef(0);

  const word = words.find((w) => w.id === pref.id) ?? words[0];

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) || "null");
      if (saved && typeof saved === "object") {
        setPref((current) => ({
          enabled: typeof saved.enabled === "boolean" ? saved.enabled : current.enabled,
          id: typeof saved.id === "string" ? saved.id : current.id,
        }));
      }
    } catch {}
    setPrefLoaded(true); // the saved choice is known before the microphone is ever touched
  }, []);

  const save = useCallback((patch: Partial<typeof pref>) => {
    setError("");
    setBlocked(false); // toggling is a fresh request, so ask for the microphone again
    failures.current = 0;
    setPref((current) => {
      const next = { ...current, ...patch };
      try {
        localStorage.setItem(KEY, JSON.stringify(next));
      } catch {}
      return next;
    });
  }, []);

  useEffect(() => {
    if (!available) return;
    const load = () => fetchWakeWords().then((r) => setWords(r.words)).catch(() => {});
    void load();
    window.addEventListener("focus", load);
    window.addEventListener(PLATFORM_REFRESH_EVENT, load);
    return () => {
      window.removeEventListener("focus", load);
      window.removeEventListener(PLATFORM_REFRESH_EVENT, load);
    };
  }, [available]);

  // The assistant announces command capture before it starts recognition, so the handover has no overlap.
  useEffect(() => {
    const onCapture = (e: Event) => setCapturing(Boolean((e as CustomEvent<{ active?: boolean }>).detail?.active));
    window.addEventListener(CAPTURE_EVENT, onCapture);
    return () => window.removeEventListener(CAPTURE_EVENT, onCapture);
  }, []);

  const listen =
    available &&
    prefLoaded &&
    pref.enabled &&
    Boolean(word) &&
    !blocked &&
    !(needsExclusiveMic() && (commandActive || capturing));

  // Once blocked, stop asking. Resume by itself if the person allows the microphone in the browser settings.
  useEffect(() => {
    if (!blocked) return;
    let status: PermissionStatus | undefined;
    navigator.permissions
      ?.query({ name: "microphone" as PermissionName })
      .then((s) => {
        status = s;
        s.onchange = () => {
          if (s.state !== "denied") {
            setBlocked(false);
            setError("");
          }
        };
      })
      .catch(() => {}); // not supported everywhere (e.g. Firefox): toggling or refreshing retries instead
    return () => {
      if (status) status.onchange = null;
    };
  }, [blocked]);

  // Stream the microphone to the service only while in standby.
  useEffect(() => {
    if (!listen || !word) return;
    const url = socketUrl(RAW_WS_URL);
    if (!url) {
      setError("Wake-word service URL is not configured");
      return;
    }
    let closed = false;
    let ready = false;
    let stream: MediaStream | undefined;
    let context: AudioContext | undefined;
    let node: AudioWorkletNode | undefined;
    let socket: WebSocket | undefined;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let readyTimer: ReturnType<typeof setTimeout> | undefined;
    const resume = () => {
      if (context && context.state === "suspended") void context.resume().catch(() => {});
    };

    const stop = () => {
      closed = true;
      ready = false;
      clearTimeout(readyTimer);
      window.removeEventListener("pointerdown", resume);
      window.removeEventListener("keydown", resume);
      if (node) node.port.onmessage = null;
      try {
        node?.disconnect();
      } catch {}
      stream?.getTracks().forEach((t) => t.stop());
      if (context && context.state !== "closed") void context.close().catch(() => {});
      if (socket) {
        socket.onclose = null;
        socket.onmessage = null;
        socket.close();
      }
      setMicOn(false);
    };
    const fail = (message: string, immediate = false) => {
      if (closed) return;
      stop();
      setError(message);
      failures.current += 1;
      const delay = immediate ? 500 : Math.min(30000, 3000 * 2 ** Math.min(failures.current - 1, 4));
      retry = setTimeout(() => setAttempt((n) => n + 1), delay);
    };

    (async () => {
      if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
        throw new Error("Microphone needs a secure (https) connection");
      }
      const Ctx =
        window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctx || !("audioWorklet" in Ctx.prototype)) {
        throw new Error("This browser does not support voice wake-up");
      }

      stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
      });
      if (closed) return stream.getTracks().forEach((t) => t.stop());

      // Native sample rate on purpose: Firefox/Safari reject a 16 kHz context fed by a microphone stream.
      // The worklet resamples to the 16 kHz the service expects.
      context = new Ctx();
      await context.audioWorklet.addModule(WORKLET_URL);
      if (closed) return;
      node = new AudioWorkletNode(context, "wake-pcm", { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1] });
      // Some browsers only run a worklet that is attached to the output, so route it through a muted gain.
      const mute = context.createGain();
      mute.gain.value = 0;
      context.createMediaStreamSource(stream).connect(node);
      node.connect(mute);
      mute.connect(context.destination);
      window.addEventListener("pointerdown", resume);
      window.addEventListener("keydown", resume);
      resume();

      // Fetched only now: the pass lives 60 s, and the permission prompt above can take longer than that.
      const { ticket } = await fetchWakeTicket(admin);
      if (closed) return;

      let opened = false;
      socket = new WebSocket(url);
      socket.binaryType = "arraybuffer";
      readyTimer = setTimeout(() => fail("Wake service is not responding, retrying…"), READY_TIMEOUT_MS);
      socket.onopen = () => {
        opened = true;
        socket?.send(JSON.stringify({ ticket, wordId: word.id }));
      };
      socket.onclose = (e) => {
        // 4004: the Admin changed or removed this word, so reload the list.
        if (e.code === 4004) {
          window.dispatchEvent(new Event(PLATFORM_REFRESH_EVENT));
          return fail("Wake word changed, reloading…", true);
        }
        // 4001: pass rejected or expired. A new one is issued on retry.
        if (e.code === 4001) return fail("Wake-up session was rejected, retrying…", failures.current < 2);
        if (e.code === 1011) return fail("Wake service error, retrying…");
        if (!opened) return fail("Cannot reach the wake service (check its URL, https and allowed origins)");
        fail("Wake service offline, retrying…");
      };
      socket.onmessage = (e) => {
        if (typeof e.data !== "string") return;
        let type = "";
        try {
          type = JSON.parse(e.data).type;
        } catch {
          return;
        }
        if (type === "ready") {
          clearTimeout(readyTimer);
          ready = true;
          failures.current = 0;
          setError("");
          setMicOn(true);
        } else if (type === "wake") {
          const now = Date.now();
          if (now - lastWake.current < WAKE_COOLDOWN_MS) return;
          lastWake.current = now;
          wakeRef.current();
        }
      };
      node.port.onmessage = (e: MessageEvent<ArrayBuffer>) => {
        // Audio goes out only once the service has loaded the model, and is dropped rather than queued when slow.
        if (ready && socket?.readyState === WebSocket.OPEN && socket.bufferedAmount < 64000) socket.send(e.data);
      };
    })().catch((err) => {
      if (err?.name === "NotAllowedError" || err?.name === "SecurityError") {
        // Denied (or the prompt was dismissed). Retrying cannot succeed and would just nag, so stop here.
        if (closed) return;
        stop();
        setError("Microphone access is off. Allow it in your browser's site settings to use wake-up.");
        setBlocked(true);
        return;
      }
      fail(
        err?.name === "NotFoundError"
          ? "No microphone found"
          : err?.name === "NotReadableError"
            ? "Microphone is in use by another app"
            : err?.message || "Wake-up could not start",
      );
    });

    return () => {
      clearTimeout(retry);
      stop();
    };
  }, [listen, word?.id, word?.version, admin, attempt]);

  return { words, word, enabled: pref.enabled, micOn, error, save };
}