"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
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

// Reconnect schedule. It never gives up: the last step repeats for as long as wake-up is switched on.
const BACKOFF_MS = [500, 1000, 2000, 4000, 8000, 15000, 30000];
const STABLE_MS = 3000; // a connection must survive this long before the backoff starts over
// Health watchdog: a stream that is open but deaf (muted, stalled, suspended) is rebuilt, not trusted.
const WATCHDOG_MS = 500;
const STALL_MS = 4000; // a running audio graph that delivers no frames for this long is dead
const MUTE_RECYCLE_MS = 2500; // a microphone track that stays muted this long (outside a capture) is dead
const MUTE_AFTER_CAPTURE_MS = 700; // ...but right after a capture, a track that did not come back is judged sooner
const BUSY_RETRY_MS = 400; // the microphone is briefly busy (hand-back): retry quickly, not exponentially
const BACKLOG_MS = 5000; // a socket that cannot drain its send buffer this long is dead
const SETTLE_MS = 350; // phones: let the OS hand the microphone back after speech recognition
const CAPTURE_STALE_MS = 30000; // a capture nobody refreshed for this long is treated as leaked

// ── Shared microphone arbitration ─────────────────────────────────────────────────────────────────────
// Everything that records speech (the assistant, the worker voice search) announces itself here, so the
// wake detector can hand the microphone over on devices that cannot share it and take it back afterwards.
// Owners are tracked by name and expire when nobody refreshes them, so one missed "done" can never leave
// wake-up switched off for good.
const holders = new Map<string, number>(); // owner -> last time it said it was capturing
const subscribers = new Set<() => void>();
let storeVersion = 0;
let lastRelease = 0;
let learnedExclusive = false;
let liveMics = 0;

const notify = () => {
  storeVersion += 1;
  subscribers.forEach((fn) => fn());
};
const subscribeStore = (fn: () => void) => {
  subscribers.add(fn);
  return () => {
    subscribers.delete(fn);
  };
};
const readStore = () => storeVersion;

/** Called by anything that is about to use (or has finished using) the microphone for speech recognition. */
export function setVoiceCapture(owner: string, active: boolean) {
  if (active) {
    const had = holders.has(owner);
    holders.set(owner, Date.now()); // calling again simply refreshes the owner
    if (!had) notify();
    return;
  }
  if (!holders.delete(owner)) return;
  if (!holders.size) lastRelease = Date.now();
  notify();
}

export const isVoiceCaptureActive = () => holders.size > 0;

/** Drops capture owners that stopped refreshing, e.g. a session that ended without saying so. */
export function pruneStaleCaptures(maxAge = CAPTURE_STALE_MS) {
  const now = Date.now();
  let changed = false;
  holders.forEach((seen, owner) => {
    if (now - seen > maxAge) {
      holders.delete(owner);
      changed = true;
    }
  });
  if (!changed) return;
  if (!holders.size) lastRelease = now;
  notify();
}

/** True while the wake detector itself holds the microphone open. */
export const isWakeMicOpen = () => liveMics > 0;

/** Speech recognition failed to get the microphone while the wake stream held it: from now on hand it over. */
export function learnExclusiveMic() {
  if (learnedExclusive) return;
  learnedExclusive = true;
  notify();
}

/**
 * Phones let speech recognition take the microphone exclusively, so there the wake stream must step aside while
 * a command is captured. Desktop browsers normally share the microphone, so detection keeps running the whole
 * time there, unless a device proves otherwise (see `learnExclusiveMic`).
 */
export const needsExclusiveMic = () =>
  learnedExclusive || (typeof navigator !== "undefined" && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent));

type MicPermission = "granted" | "denied" | "prompt" | "unknown";
async function micPermission(): Promise<MicPermission> {
  try {
    const status = await navigator.permissions?.query({ name: "microphone" as PermissionName });
    return status ? (status.state as MicPermission) : "unknown";
  } catch {
    return "unknown"; // not supported everywhere (e.g. Safari, Firefox)
  }
}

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
 * while JARVIS is thinking, speaking or capturing a command, so "Hey Jarvis" works mid-conversation, and it
 * repairs itself: whatever interrupts the stream (a command capture, a muted or revoked microphone, a suspended
 * audio graph, a dropped socket, a restarted service) it is rebuilt automatically, with no tap on the mic.
 * The one deliberate pause is on phones (see `needsExclusiveMic`), where speech recognition must own the
 * microphone: detection releases it for the capture and takes it back the moment the capture is over.
 *
 * Wake-up is ON by default. Until the user touches the toggle, every visit and refresh starts listening
 * (the browser asks for the microphone the first time). An explicit ON/OFF choice is remembered.
 */
export function useWakeWord(available: boolean, onWake: () => void) {
  const [words, setWords] = useState<WakeWord[]>([]);
  const [pref, setPref] = useState({ enabled: true, id: "" });
  const [prefLoaded, setPrefLoaded] = useState(false);
  const [blocked, setBlocked] = useState(false); // microphone permission really denied
  const [attempt, setAttempt] = useState(0);
  const [micOn, setMicOn] = useState(false);
  const [error, setError] = useState("");
  const admin = usePathname()?.startsWith("/admin") ?? false;
  const wakeRef = useRef(onWake);
  wakeRef.current = onWake;
  const failures = useRef(0);
  const lastWake = useRef(0);
  const hadMic = useRef(false); // the microphone worked at least once in this page session
  const busyTries = useRef(0); // consecutive "microphone busy" refusals
  const loaded = useRef(false); // the wake word list has been fetched at least once

  // Re-render whenever a capture starts or ends (the assistant, voice search), so the hand-over is exact.
  useSyncExternalStore(subscribeStore, readStore, () => 0);
  const yieldMic = needsExclusiveMic() && isVoiceCaptureActive();
  const capturing = isVoiceCaptureActive();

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

  // The word list. A failed first load is retried with a growing delay, so a slow or briefly offline backend at
  // page load can never leave wake-up without a word for the rest of the session.
  useEffect(() => {
    if (!available) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let delay = 2000;
    const load = () => {
      clearTimeout(timer);
      fetchWakeWords()
        .then((r) => {
          if (cancelled) return;
          loaded.current = true;
          delay = 2000;
          setWords(r.words);
        })
        .catch(() => {
          if (cancelled || loaded.current) return;
          timer = setTimeout(load, delay);
          delay = Math.min(delay * 2, 30000);
        });
    };
    load();
    window.addEventListener("focus", load);
    window.addEventListener(PLATFORM_REFRESH_EVENT, load);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      window.removeEventListener("focus", load);
      window.removeEventListener(PLATFORM_REFRESH_EVENT, load);
    };
  }, [available]);

  // Capture owners that never reported back expire here, so a lost "finished" signal cannot silence wake-up.
  useEffect(() => {
    if (!capturing) return;
    const id = setInterval(() => pruneStaleCaptures(), 5000);
    return () => clearInterval(id);
  }, [capturing]);

  const listen = available && prefLoaded && pref.enabled && Boolean(word) && !blocked && !yieldMic;

  // Once blocked, stop asking. Resume by itself if the person allows the microphone in the browser settings.
  useEffect(() => {
    if (!blocked) return;
    let status: PermissionStatus | undefined;
    const recheck = () =>
      void micPermission().then((state) => {
        if (state === "granted") {
          setBlocked(false);
          setError("");
        }
      });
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
      .catch(() => {}); // not supported everywhere (e.g. Firefox): toggling, refocusing or refreshing retries instead
    window.addEventListener("focus", recheck);
    return () => {
      window.removeEventListener("focus", recheck);
      if (status) status.onchange = null;
    };
  }, [blocked]);

  // Stream the microphone to the service for as long as wake-up should be live.
  useEffect(() => {
    if (!listen || !word) return;
    const url = socketUrl(RAW_WS_URL);
    if (!url) {
      setError("Wake-word service URL is not configured");
      return;
    }
    let closed = false;
    let ready = false;
    let counted = false;
    let stream: MediaStream | undefined;
    let context: AudioContext | undefined;
    let node: AudioWorkletNode | undefined;
    let socket: WebSocket | undefined;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let readyTimer: ReturnType<typeof setTimeout> | undefined;
    let stableTimer: ReturnType<typeof setTimeout> | undefined;
    let watchdog: ReturnType<typeof setInterval> | undefined;
    let lastFrame = Date.now();
    let mutedSince = 0;
    let backlogSince = 0;

    const resume = () => {
      if (context && context.state !== "running" && context.state !== "closed") void context.resume().catch(() => {});
    };

    const stop = () => {
      closed = true;
      ready = false;
      clearTimeout(readyTimer);
      clearTimeout(stableTimer);
      clearInterval(watchdog);
      window.removeEventListener("pointerdown", resume);
      window.removeEventListener("keydown", resume);
      if (node) node.port.onmessage = null;
      try {
        node?.disconnect();
      } catch {}
      stream?.getTracks().forEach((t) => {
        t.onended = null;
        t.stop();
      });
      if (counted) {
        counted = false;
        liveMics -= 1;
      }
      if (context && context.state !== "closed") {
        context.onstatechange = null;
        void context.close().catch(() => {});
      }
      if (socket) {
        socket.onclose = null;
        socket.onmessage = null;
        socket.close();
      }
      setMicOn(false);
    };

    // Tear the pipeline down and rebuild it after `delay` ms. This is the single recovery path for every failure.
    const fail = (message: string, delay?: number, backoff = true) => {
      if (closed) return;
      stop();
      setError(message);
      if (backoff) failures.current += 1;
      retry = setTimeout(
        () => setAttempt((n) => n + 1),
        delay ?? BACKOFF_MS[Math.min(failures.current - 1, BACKOFF_MS.length - 1)],
      );
    };

    // Something suggests the network or the device is back (or the person returned): do not wait out the backoff.
    const kick = () => {
      if (!closed || retry === undefined) return;
      clearTimeout(retry);
      retry = undefined;
      setAttempt((n) => n + 1);
    };

    // Is the stream actually delivering audio? Open is not the same as alive.
    const check = () => {
      if (closed) return;
      const now = Date.now();

      if (context && context.state === "closed") return fail("Microphone audio stopped, restarting…", 500);
      const running = context?.state === "running";
      if (!running) resume();

      const track = stream?.getAudioTracks()[0];
      if (track) {
        if (track.readyState === "ended") return fail("Microphone was disconnected, restarting…", 500);
        if (track.muted) mutedSince ||= now;
        else mutedSince = 0;
        // While speech recognition may own the microphone (desktop) a muted track is expected; judge it after.
        const since = Math.max(mutedSince, lastRelease);
        const limit = now - lastRelease < 5000 ? MUTE_AFTER_CAPTURE_MS : MUTE_RECYCLE_MS;
        if (mutedSince && !isVoiceCaptureActive() && now - since > limit) {
          return fail("Microphone was silenced, restarting…", 500);
        }
      }

      if (ready && running && now - lastFrame > STALL_MS) {
        return fail("Microphone stopped sending audio, restarting…", 500);
      }

      if (socket && socket.readyState === WebSocket.OPEN && socket.bufferedAmount > 64000) {
        backlogSince ||= now;
        if (now - backlogSince > BACKLOG_MS) return fail("Wake connection stalled, restarting…", 500);
      } else {
        backlogSince = 0;
      }

      // Audio graphs that are not running (Safari needs a tap after an interruption) are not live wake-up.
      if (ready) {
        setMicOn(running && !mutedSince);
        setError(running ? "" : "Tap anywhere to resume wake-up");
      }
    };

    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      resume();
      kick();
      check();
    };
    const onFocus = () => {
      resume();
      kick();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", kick);
    window.addEventListener("focus", onFocus);

    (async () => {
      if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
        throw new Error("Microphone needs a secure (https) connection");
      }
      const Ctx =
        window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctx || !("audioWorklet" in Ctx.prototype)) {
        throw new Error("This browser does not support voice wake-up");
      }

      // Phones: speech recognition has only just let go of the microphone. Give the OS a beat to hand it back.
      if (needsExclusiveMic()) {
        const wait = SETTLE_MS - (Date.now() - lastRelease);
        if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
        if (closed) return;
      }

      stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
      });
      if (closed) return stream.getTracks().forEach((t) => t.stop());
      hadMic.current = true;
      busyTries.current = 0;
      counted = true;
      liveMics += 1;
      const track = stream.getAudioTracks()[0];
      // The browser or OS took the microphone away (another app, a device change): rebuild at once.
      if (track) track.onended = () => fail("Microphone was disconnected, restarting…", 500);

      // Native sample rate on purpose: Firefox/Safari reject a 16 kHz context fed by a microphone stream.
      // The worklet resamples to the 16 kHz the service expects.
      context = new Ctx();
      context.onstatechange = () => {
        if (!closed) resume();
      };
      await context.audioWorklet.addModule(WORKLET_URL);
      if (closed) return;
      node = new AudioWorkletNode(context, "wake-pcm", { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1] });
      node.port.onmessage = (e: MessageEvent<ArrayBuffer>) => {
        lastFrame = Date.now();
        // Audio goes out only once the service has loaded the model, and is dropped rather than queued when slow.
        if (ready && socket?.readyState === WebSocket.OPEN && socket.bufferedAmount < 64000) socket.send(e.data);
      };
      // Some browsers only run a worklet that is attached to the output, so route it through a muted gain.
      const mute = context.createGain();
      mute.gain.value = 0;
      context.createMediaStreamSource(stream).connect(node);
      node.connect(mute);
      mute.connect(context.destination);
      window.addEventListener("pointerdown", resume);
      window.addEventListener("keydown", resume);
      resume();
      lastFrame = Date.now();
      watchdog = setInterval(check, WATCHDOG_MS);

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
          return fail("Wake word changed, reloading…", 500);
        }
        // 4001: pass rejected or expired. A new one is issued on retry.
        if (e.code === 4001) return fail("Wake-up session was rejected, retrying…", failures.current < 2 ? 500 : undefined);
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
          setError("");
          setMicOn(true);
          // Only a connection that stays healthy resets the backoff, so a flapping service is not hammered.
          clearTimeout(stableTimer);
          stableTimer = setTimeout(() => {
            failures.current = 0;
          }, STABLE_MS);
        } else if (type === "wake") {
          const now = Date.now();
          if (now - lastWake.current < WAKE_COOLDOWN_MS) return;
          lastWake.current = now;
          failures.current = 0; // a delivered detection proves this connection was healthy
          try {
            wakeRef.current();
          } catch (err) {
            console.warn("[wake-word] wake handler failed", err);
          }
        }
      };
    })().catch(async (err) => {
      if (closed) return;
      if (err?.name === "NotAllowedError" || err?.name === "SecurityError") {
        // Only a real denial is final. A refusal while the permission is still granted (the microphone was
        // busy, the page lost focus, the OS interrupted) is transient and must never end wake-up for good.
        const state = await micPermission();
        if (closed) return;
        if (state === "denied" || (state !== "granted" && !hadMic.current)) {
          stop();
          setError("Microphone access is off. Allow it in your browser's site settings to use wake-up.");
          setBlocked(true);
          return;
        }
        return fail("Microphone was refused, retrying…");
      }
      if (err?.name === "NotReadableError") {
        // Usually speech recognition is still letting go of the microphone: look again soon and often.
        busyTries.current += 1;
        return fail("Microphone is in use by another app", Math.min(BUSY_RETRY_MS * busyTries.current, 3000), false);
      }
      fail(err?.name === "NotFoundError" ? "No microphone found" : err?.message || "Wake-up could not start");
    });

    return () => {
      clearTimeout(retry);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", kick);
      window.removeEventListener("focus", onFocus);
      stop();
    };
  }, [listen, word?.id, word?.version, admin, attempt]);

  return { words, word, enabled: pref.enabled, micOn, error, save, paused: yieldMic };
}