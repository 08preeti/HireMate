/**
 * Speech-recognition session controller for JARVIS, plus the health check used by the wake-word pipeline.
 *
 * Framework-free on purpose (no React, no DOM globals) so the lifecycle can be tested with a fake recognizer.
 *
 * A session is "one conversation turn of listening": it opens the browser's speech recognition, keeps it open
 * through quiet gaps, hands the finished command to `onCommand`, and ALWAYS releases the microphone again
 * (`onActive(false)` + `onCapture(false)`) so wake-word detection can take over. Every exit path ends in that
 * same release, which is what lets "Hey Jarvis" keep working turn after turn.
 */

export interface RecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error?: string }) => void) | null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  onresult: ((e: any) => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

export type VoiceFatalCode =
  | "unsupported"
  | "mic-blocked"
  | "mic-unavailable"
  | "mic-network"
  | "mic-unstable"
  | "mic-start";

export interface VoiceSessionHooks {
  /** A fresh recognizer, or null when the browser has none. */
  createRecognition: () => RecognitionLike | null;
  /** BCP-47 tag for the current language, read at every (re)start. */
  getLanguage: () => string;
  /** The recognizer is open (true) or released (false). Drives isListening and the orb. */
  onActive: (active: boolean) => void;
  /** Tells the wake-word detector to release (true) / take back (false) the microphone. */
  onCapture: (active: boolean) => void;
  /** Live transcript for the HUD. Empty string clears it. */
  onInterim: (text: string) => void;
  /** A finished command, wake phrase already removed. Never empty. */
  onCommand: (text: string) => void;
  /** A problem that retrying cannot fix. The session has already been released. */
  onFatal: (code: VoiceFatalCode) => void;
  /** Phones give the microphone to speech recognition exclusively; the wake detector needs a moment to let go. */
  needsHandover?: () => boolean;
}

export interface VoiceSessionOptions {
  /** No real speech for this long ends the session and returns to wake-word standby. */
  idleMs?: number;
  /** Interim speech followed by this much silence is treated as finished. */
  silenceMs?: number;
  /** Pause before re-opening a recognizer the browser closed. */
  restartDelayMs?: number;
  /** More than this many browser-side closes inside `restartWindowMs` means the mic is unstable. */
  maxRestarts?: number;
  restartWindowMs?: number;
}

export interface VoiceSession {
  /** Start (or restart) listening. Safe to call at any moment, including while already listening. */
  start: () => void;
  /** Manual stop: sends whatever was heard so far, otherwise just releases the microphone. */
  stop: () => void;
  /** Release everything silently, without sending anything. */
  abort: () => void;
  isActive: () => boolean;
}

// Speech recognition hears the wake phrase too ("Hey Jarvis, show jobs"). It is not part of the command.
export const stripWakePhrase = (text: string) =>
  text.replace(/^\s*(?:(?:hey|hi|hello|ok|okay)[\s,]+)?jarvis\b[\s,.!?:;-]*/i, "").trim();

export function createVoiceSession(hooks: VoiceSessionHooks, options: VoiceSessionOptions = {}): VoiceSession {
  const idleMs = options.idleMs ?? 15000;
  const silenceMs = options.silenceMs ?? 800;
  const restartDelayMs = options.restartDelayMs ?? 150;
  const maxRestarts = options.maxRestarts ?? 3;
  const restartWindowMs = options.restartWindowMs ?? 3000;

  let generation = 0; // bumps whenever a recognizer is replaced or the session ends: late events become no-ops
  let recognizer: RecognitionLike | null = null;
  let wanting = false; // the mic should stay open until a command is sent, it is stopped, or it goes idle
  let dispatched = false;
  let capturing = false;
  let pending = "";
  let networkRetried = false;
  let restarts: number[] = [];
  let silenceTimer: ReturnType<typeof setTimeout> | undefined;
  let idleTimer: ReturnType<typeof setTimeout> | undefined;
  let spawnTimer: ReturnType<typeof setTimeout> | undefined;

  const setCapture = (active: boolean) => {
    if (capturing === active) return;
    capturing = active;
    hooks.onCapture(active);
  };

  const clearTimers = () => {
    clearTimeout(silenceTimer);
    clearTimeout(idleTimer);
    clearTimeout(spawnTimer);
    silenceTimer = idleTimer = spawnTimer = undefined;
  };

  const dropRecognizer = () => {
    generation += 1; // anything the old recognizer still says is ignored
    const old = recognizer;
    recognizer = null;
    if (!old) return;
    old.onstart = old.onend = old.onerror = old.onresult = null;
    try {
      old.abort();
    } catch {}
  };

  /** The one exit: every path out of listening goes through here, so the microphone is always handed back. */
  const release = () => {
    wanting = false;
    pending = "";
    clearTimers();
    dropRecognizer();
    hooks.onInterim("");
    hooks.onActive(false);
    setCapture(false);
  };

  const armIdle = () => {
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => {
      if (wanting && !dispatched) release(); // nobody spoke: back to wake-word standby
    }, idleMs);
  };

  const fatal = (code: VoiceFatalCode) => {
    release();
    hooks.onFatal(code);
  };

  /** Sends `text` as the command. Returns false (and keeps listening) when it was only the wake phrase. */
  const finish = (text: string): boolean => {
    clearTimeout(silenceTimer);
    silenceTimer = undefined;
    const command = stripWakePhrase(text).replace(/[.,!?;:]+$/g, "").trim();
    if (!command) {
      pending = "";
      hooks.onInterim("");
      return false;
    }
    if (dispatched) return true;
    dispatched = true;
    release();
    hooks.onCommand(command);
    return true;
  };

  const spawn = (delay: number) => {
    const rec = hooks.createRecognition();
    if (!rec) return fatal("unsupported");

    dropRecognizer();
    recognizer = rec;
    const mine = generation;
    const current = () => mine === generation && recognizer === rec;

    rec.continuous = false;
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    rec.lang = hooks.getLanguage();

    rec.onstart = () => {
      if (!current()) return;
      hooks.onActive(true);
    };

    rec.onresult = (e) => {
      if (!current()) return;
      networkRetried = false;
      let interim = "";
      let final = "";
      for (let i = 0; i < e.results.length; i++) {
        if (e.results[i].isFinal) final += e.results[i][0].transcript;
        else interim += e.results[i][0].transcript;
      }
      const heard = (final || interim).trim();
      if (heard) {
        pending = heard;
        hooks.onInterim(heard);
        if (stripWakePhrase(heard)) armIdle(); // real speech is coming in: don't cut a slow speaker off
      }
      clearTimeout(silenceTimer);
      if (final.trim()) finish(final.trim());
      else if (interim.trim()) silenceTimer = setTimeout(() => current() && finish(interim.trim()), silenceMs);
    };

    rec.onerror = (e) => {
      if (!current() || dispatched) return;
      const code = e?.error;
      if (code === "not-allowed" || code === "service-not-allowed") fatal("mic-blocked");
      else if (code === "audio-capture") fatal("mic-unavailable");
      else if (code === "network") {
        // One hiccup is retried quietly (onend re-opens the recognizer); a second in a row is a real outage.
        if (networkRetried) fatal("mic-network");
        else networkRetried = true;
      }
      // "no-speech" and "aborted" are normal endings: onend decides whether to keep listening.
    };

    rec.onend = () => {
      if (!current() || dispatched) return;
      // The browser closed the session. Text already heard is the command (unless it was only the wake phrase).
      if (pending.trim() && finish(pending)) return;
      if (!wanting) return release();

      const now = Date.now();
      restarts = restarts.filter((t) => now - t < restartWindowMs);
      if (restarts.length >= maxRestarts) return fatal("mic-unstable");
      restarts.push(now);
      clearTimeout(spawnTimer);
      spawnTimer = setTimeout(() => {
        if (current() && wanting && !dispatched) spawn(0);
      }, restartDelayMs);
    };

    const begin = (retry: boolean) => {
      if (!current()) return;
      try {
        rec.start();
      } catch {
        // "already started" right after the previous recognizer was torn down: give the browser a beat, once.
        if (retry) spawnTimer = setTimeout(() => begin(false), 200);
        else fatal("mic-start");
      }
    };
    if (delay > 0) spawnTimer = setTimeout(() => begin(true), delay);
    else begin(true);
  };

  return {
    start() {
      const wasActive = wanting;
      const handingOver = (hooks.needsHandover?.() ?? false) && !capturing;
      clearTimers();
      wanting = true;
      dispatched = false;
      pending = "";
      networkRetried = false;
      restarts = [];
      hooks.onInterim("");
      // Show the listening state at once, so the mic button reads "stop" and a second tap stops, not restarts.
      hooks.onActive(true);
      setCapture(true);
      armIdle();
      // Phones: let the wake detector release the microphone. Replacing a session that is still open
      // (a wake-up while listening) waits briefly so the old one fully closes first.
      spawn(handingOver ? 200 : wasActive ? 100 : 0);
    },

    stop() {
      wanting = false;
      clearTimeout(silenceTimer);
      silenceTimer = undefined;
      const text = pending.trim();
      if (text && !dispatched && finish(text)) return; // a manual stop sends what was heard
      release();
    },

    abort() {
      release();
    },

    isActive() {
      return wanting;
    },
  };
}

/**
 * Wake-word audio pipeline health. Called every couple of seconds while "Hey Jarvis" detection runs.
 *  - "ok":      nothing to do
 *  - "resume":  the audio context is paused (autoplay policy, tab switch, interruption): nudge it, don't rebuild
 *  - "restart": the pipeline is silently dead (mic unplugged or taken by another app, worklet stalled,
 *               socket backed up): tear it down and build it again
 */
export type AudioHealth = "ok" | "resume" | "restart";

export function assessAudioHealth(input: {
  trackState: "live" | "ended" | "missing";
  contextState: string;
  msSinceFrame: number;
  msMuted: number;
  msBacklogged: number;
}): AudioHealth {
  if (input.trackState !== "live") return "restart";
  if (input.contextState === "closed") return "restart";
  if (input.contextState !== "running") return "resume";
  if (input.msSinceFrame > 4000) return "restart";
  if (input.msMuted > 3000) return "restart";
  if (input.msBacklogged > 5000) return "restart";
  return "ok";
}