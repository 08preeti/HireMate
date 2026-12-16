// Wake-word lifecycle regression test.
//
// Runs the REAL useWakeWord hook, WakeIndicator and AssistantProvider against a simulated browser
// (virtual clock, fake microphone / AudioContext / AudioWorklet / WebSocket wake service / SpeechRecognition /
// TTS) and drives many consecutive "Hey Jarvis" interactions with nobody ever tapping the mic.
//
// Needs two dev tools that are not part of the app's dependencies, so nothing in package.json changes:
//   npm i --no-save jsdom esbuild && node --test tests/wakeWordLifecycle.test.mjs
// Without them the test is skipped (not failed).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.resolve(process.env.WAKE_SRC || path.join(HERE, "../src"));
const NODE_MODULES = path.resolve(process.env.WAKE_NODE_MODULES || path.join(HERE, "../node_modules"));

let esbuild;
let JSDOM;
try {
  esbuild = await import("esbuild");
  ({ JSDOM } = await import("jsdom"));
} catch {
  /* reported through the skip option below */
}
const SKIP = esbuild && JSDOM ? false : "needs dev tools: npm i --no-save jsdom esbuild";

// ───────────────────────────── bundle the real code once ─────────────────────────────
const STUBS = {
  "context/AuthContext": `
    const value = { authenticated: true, role: "worker", user: { _id: "w1" } };
    export const useAuth = () => value;`,
  "context/AdminAuthContext": `export const useOptionalAdminAuth = () => null;`,
  "context/LanguageContext": `
    const value = { language: "en" };
    export const useLanguage = () => value;`,
  "context/PlatformSettingsContext": `
    const value = { jarvisEnabled: true, voiceEnabled: true };
    export const usePlatformSettings = () => value;`,
  "lib/adminAssistantEngine": `
    export const greetAdmin = async () => ({});
    export const respondToAdmin = async () => ({});
    export const resetAdminAssistantCache = () => {};
    export const executeAdminAction = async () => ({});
    export const toAssistantResponse = (x) => x;`,
  "lib/jarvisRoles": `export const getJarvisRoleProfile = () => ({ badge: "W", suggestions: [] });`,
  "hooks/useAdminBadges": `export const refreshAdminBadges = () => {};`,
  "services/assistantApi": `
    const W = () => globalThis.__W;
    export const fetchGreeting = () => new Promise(() => {});
    export const fetchDailyBriefing = async () => ({});
    export const fetchWeather = async () => ({});
    export const executeAssistantAction = async () => ({});
    export const sendMessageToAssistant = async ({ message }) => {
      W().sent.push(message);
      await new Promise((r) => W().clock.setTimeout(r, W().replyMs));
      return { reply: "Done: " + message, spokenReply: "Done: " + message, suggestedQueries: [] };
    };`,
  "services/jarvisVoiceService": `
    const W = () => globalThis.__W;
    const tts = { timers: [], speaking: false };
    export const jarvisVoiceService = {
      getState: () => ({ isSpeaking: tts.speaking }),
      subscribe: () => () => {},
      stop: () => { tts.timers.forEach((t) => W().clock.clear(t)); tts.timers = []; tts.speaking = false; },
      speak: (text, o) => {
        W().spoken.push(text);
        tts.timers.push(W().clock.setTimeout(() => { tts.speaking = true; o.onStart && o.onStart(); }, 50));
        tts.timers.push(W().clock.setTimeout(() => { tts.speaking = false; o.onEnd && o.onEnd(); }, 2500));
      },
    };`,
  "services/wakeWords": `
    const W = () => globalThis.__W;
    export const fetchWakeWords = async () => {
      W().counters.words += 1;
      if (W().wordsFailures > 0) { W().wordsFailures -= 1; throw new Error("backend not ready"); }
      return { words: [{ id: "hey_jarvis", phrase: "Hey Jarvis", sensitivity: 0.5, active: true, version: 1 }] };
    };
    export const fetchWakeTicket = async () => {
      W().counters.tickets += 1;
      await new Promise((r) => W().clock.setTimeout(r, 30));
      if (W().ticketFailures > 0) { W().ticketFailures -= 1; throw new Error("ticket failed"); }
      return { ticket: "t" + W().counters.tickets };
    };`,
};

const ENTRY = `
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { AssistantProvider, useAssistant } from "@/context/AssistantContext";
import { WakeIndicator } from "@/components/assistant/WakeIndicator";
import { useVoiceInput } from "@/hooks/useVoiceInput";
import * as wake from "@/hooks/useWakeWord";

function Probe() {
  globalThis.__W.assistant = useAssistant();
  return null;
}
function VoiceBtn() {
  globalThis.__W.voice = useVoiceInput((skill, text) => globalThis.__W.voiceResults.push(text));
  return null;
}
export { act };
export const isVoiceCaptureActive = wake.isVoiceCaptureActive || (() => false);
export function mount() {
  const root = createRoot(document.getElementById("root"));
  act(() => {
    root.render(
      <AssistantProvider>
        <WakeIndicator />
        <Probe />
        <VoiceBtn />
      </AssistantProvider>,
    );
  });
  return () => act(() => root.unmount());
}
`;

const resolveFile = (abs) => {
  for (const ext of ["", ".ts", ".tsx", ".js", "/index.ts", "/index.tsx"]) {
    const file = abs + ext;
    if (fs.existsSync(file) && fs.statSync(file).isFile()) return file;
  }
  return null;
};

let bundleFile = "";
async function bundle() {
  if (bundleFile) return bundleFile;
  const out = path.join(os.tmpdir(), `wake-bundle-${process.pid}-${Date.now()}.mjs`);
  await esbuild.build({
    stdin: { contents: ENTRY, resolveDir: SRC, loader: "tsx", sourcefile: "entry.tsx" },
    bundle: true,
    format: "esm",
    platform: "browser",
    jsx: "automatic",
    outfile: out,
    logLevel: "error",
    nodePaths: [NODE_MODULES],
    define: { "process.env.NODE_ENV": '"development"', "process.env.NEXT_PUBLIC_WAKEWORD_WS_URL": '"wss://wake.test/ws"' },
    plugins: [
      {
        name: "wake-harness",
        setup(build) {
          build.onResolve({ filter: /^next\/navigation$/ }, () => ({ path: "next-navigation", namespace: "stub" }));
          build.onResolve({ filter: /^(\.{1,2}\/|@\/)/ }, (args) => {
            const abs = args.path.startsWith("@/")
              ? path.join(SRC, args.path.slice(2))
              : path.resolve(args.resolveDir, args.path);
            const rel = path.relative(SRC, abs).replace(/\\/g, "/");
            if (STUBS[rel]) return { path: rel, namespace: "stub" };
            if (args.path.startsWith("@/")) {
              const file = resolveFile(abs);
              if (file) return { path: file };
            }
            return null;
          });
          build.onLoad({ filter: /.*/, namespace: "stub" }, (args) => ({
            contents:
              args.path === "next-navigation"
                ? `export const usePathname = () => globalThis.__W.pathname; export const useRouter = () => ({ push() {} });`
                : STUBS[args.path],
            loader: "js",
            resolveDir: SRC,
          }));
        },
      },
    ],
  });
  bundleFile = out;
  return out;
}

// ───────────────────────────── virtual clock ─────────────────────────────
class Clock {
  constructor() {
    this.now = 1_700_000_000_000;
    this.seq = 0;
    this.timers = new Map();
    this.act = null;
  }
  setTimeout = (fn, ms = 0, ...args) => {
    const id = ++this.seq;
    this.timers.set(id, { id, at: this.now + Math.max(0, Number(ms) || 0), fn, args, every: 0 });
    return id;
  };
  setInterval = (fn, ms = 0, ...args) => {
    const id = ++this.seq;
    const every = Math.max(1, Number(ms) || 1);
    this.timers.set(id, { id, at: this.now + every, fn, args, every });
    return id;
  };
  // Timers that never touch React (audio frames, observers) run without paying for an act() each.
  rawInterval = (fn, ms) => {
    const id = this.setInterval(fn, ms);
    this.timers.get(id).raw = true;
    return id;
  };
  clear = (id) => {
    this.timers.delete(id);
  };
  next(limit) {
    let best = null;
    for (const t of this.timers.values()) {
      if (t.at <= limit && (!best || t.at < best.at || (t.at === best.at && t.id < best.id))) best = t;
    }
    return best;
  }
  async advance(ms) {
    const limit = this.now + ms;
    for (;;) {
      const t = this.next(limit);
      if (!t) break;
      this.now = Math.max(this.now, t.at);
      if (t.every) t.at = this.now + t.every;
      else this.timers.delete(t.id);
      this.fired = (this.fired || 0) + 1;
      if (process.env.WAKE_DEBUG && this.fired % 500 === 0) console.error("fired", this.fired, "t+", this.now - 1_700_000_000_000);
      if (t.raw) {
        t.fn(...t.args);
        continue;
      }
      await this.act(async () => {
        t.fn(...t.args);
        for (let i = 0; i < 12; i++) await Promise.resolve();
      });
    }
    this.now = limit;
    await this.act(async () => {
      for (let i = 0; i < 12; i++) await Promise.resolve();
    });
  }
}

// ───────────────────────────── simulated browser world ─────────────────────────────
function makeWorld(opts) {
  const clock = new Clock();
  return {
    opts: { releaseLagMs: 250, ...opts },
    clock,
    pathname: "/worker-dashboard",
    replyMs: 600,
    sent: [],
    spoken: [],
    voiceResults: [],
    counters: { words: 0, tickets: 0, gum: 0 },
    streams: [],
    contexts: [],
    nodes: [],
    sockets: [],
    recogs: [],
    recogActive: 0,
    lastRecogRelease: -1e9,
    audio: { id: 0, until: 0 },
    service: { up: true, wakes: 0, restartAfterWake: Boolean(opts.restartAfterWake) },
    deafSince: null,
    worstDeaf: 0,
    permission: "granted",
    gumFailures: [],
    ticketFailures: 0,
    wordsFailures: opts.wordsFailures || 0,
    assistant: null,
    voice: null,
  };
}

function installWorld(W, win) {
  const { clock, opts } = W;
  const g = globalThis;
  const define = (key, value) => Object.defineProperty(g, key, { value, configurable: true, writable: true });

  class FakeTrack {
    constructor() {
      this.kind = "audio";
      this.readyState = "live";
      this.muted = false;
      this.onended = null;
    }
    stop() {
      this.readyState = "ended"; // like a real track: stop() raises no "ended" event
    }
    end() {
      if (this.readyState === "ended") return;
      this.readyState = "ended";
      this.onended && this.onended(new win.Event("ended"));
    }
  }
  class FakeStream {
    constructor() {
      this.tracks = [new FakeTrack()];
    }
    getTracks() {
      return this.tracks;
    }
    getAudioTracks() {
      return this.tracks;
    }
  }
  W.liveStreams = () => W.streams.filter((s) => s.tracks[0].readyState === "live");

  Object.defineProperty(win.navigator, "userAgent", {
    value: opts.mobile
      ? "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/126 Mobile Safari/537.36"
      : "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126 Safari/537.36",
    configurable: true,
  });
  Object.defineProperty(win, "isSecureContext", { value: true, configurable: true });
  Object.defineProperty(win.navigator, "mediaDevices", {
    configurable: true,
    value: {
      getUserMedia: () =>
        new Promise((resolve, reject) => {
          W.counters.gum += 1;
          clock.setTimeout(() => {
            const queued = W.gumFailures.shift();
            if (queued) return reject(Object.assign(new Error(queued), { name: queued }));
            const busy = W.recogActive > 0 || clock.now - W.lastRecogRelease < W.opts.releaseLagMs;
            if (opts.exclusive && busy) return reject(Object.assign(new Error("busy"), { name: "NotReadableError" }));
            const stream = new FakeStream();
            W.streams.push(stream);
            resolve(stream);
          }, 20);
        }),
    },
  });
  Object.defineProperty(win.navigator, "permissions", {
    configurable: true,
    value: { query: async () => ({ state: W.permission, onchange: null }) },
  });

  class FakeRecognition {
    constructor() {
      this.lang = "";
      this.continuous = false;
      this.interimResults = false;
      this.maxAlternatives = 1;
      this.onstart = this.onend = this.onerror = this.onresult = null;
      this.state = "idle";
      W.recogs.push(this);
    }
    start() {
      if (this.state !== "idle") throw Object.assign(new Error("already started"), { name: "InvalidStateError" });
      this.state = "starting";
      clock.setTimeout(() => {
        if (this.state !== "starting") return;
        this.state = "running";
        W.recogActive += 1;
        if (opts.exclusive && W.liveStreams().length) return this.fail("audio-capture"); // microphone still held
        if (opts.sharedMicBreaks && W.liveStreams().length) return this.fail("audio-capture");
        for (const s of W.liveStreams()) {
          if (opts.hijack === "end") s.tracks[0].end();
          if (opts.hijack === "mute-stuck") s.tracks[0].muted = true;
          if (opts.hijack === "mute-brief") s.tracks[0].muted = true;
        }
        this.onstart && this.onstart();
        this.noSpeech = clock.setTimeout(() => this.fail("no-speech"), 6000);
      }, 30);
    }
    finish() {
      if (this.state === "ended") return;
      const wasRunning = this.state === "running";
      this.state = "ended";
      clock.clear(this.noSpeech);
      if (wasRunning) {
        W.recogActive -= 1;
        W.lastRecogRelease = clock.now;
        if (opts.hijack === "mute-brief") for (const s of W.liveStreams()) s.tracks[0].muted = false;
        if (opts.refusal && !W.refusalUsed) {
          W.refusalUsed = true;
          W.gumFailures.push("NotAllowedError"); // permission is still "granted": a transient refusal
        }
      }
      this.onend && this.onend();
    }
    fail(code) {
      this.onerror && this.onerror({ error: code });
      this.finish();
    }
    stop() {
      clock.setTimeout(() => this.finish(), 30);
    }
    abort() {
      this.aborted = true; // a real recogniser delivers nothing after abort()
      clock.setTimeout(() => {
        if (this.state === "running") this.onerror && this.onerror({ error: "aborted" });
        this.finish();
      }, 30);
    }
    hear(text) {
      if (this.state !== "running" || this.aborted) return false;
      clock.clear(this.noSpeech);
      const result = Object.assign([{ transcript: text }], { isFinal: true });
      this.onresult && this.onresult({ results: [result] });
      clock.setTimeout(() => this.finish(), 80);
      return true;
    }
  }
  W.runningRecog = () => [...W.recogs].reverse().find((r) => r.state === "running" && !r.aborted);
  win.webkitSpeechRecognition = FakeRecognition;

  class FakeAudioContext {
    constructor() {
      this.state = opts.contextStartsSuspended ? "suspended" : "running";
      this.destination = {};
      this.onstatechange = null;
      W.contexts.push(this);
    }
    get audioWorklet() {
      return { addModule: () => new Promise((r) => clock.setTimeout(r, 10)) };
    }
    createGain() {
      return { gain: { value: 1 }, connect() {}, disconnect() {} };
    }
    createMediaStreamSource(stream) {
      return {
        connect: (node) => {
          node.stream = stream;
          node.start();
        },
        disconnect() {},
      };
    }
    resume() {
      return new Promise((done) =>
        clock.setTimeout(() => {
          if (this.state !== "closed" && this.state !== "running" && !(opts.needsGesture && !W.gestured)) {
            this.state = "running";
            this.onstatechange && this.onstatechange();
          }
          done();
        }, 5),
      );
    }
    close() {
      return new Promise((done) =>
        clock.setTimeout(() => {
          if (this.state !== "closed") {
            this.state = "closed";
            this.onstatechange && this.onstatechange();
          }
          done();
        }, 5),
      );
    }
  }
  class FakeNode {
    constructor(ctx) {
      this.ctx = ctx;
      this.port = { onmessage: null };
      this.timer = 0;
      W.nodes.push(this);
    }
    connect() {}
    disconnect() {
      clock.clear(this.timer);
      this.timer = 0;
    }
    start() {
      this.timer = clock.rawInterval(() => this.pump(), 80);
    }
    pump() {
      const track = this.stream && this.stream.tracks[0];
      if (!track || track.readyState !== "live" || this.ctx.state !== "running") return;
      const frame = new Int16Array(1280);
      if (!track.muted && clock.now < W.audio.until) frame[0] = W.audio.id; // the person is speaking
      this.port.onmessage && this.port.onmessage({ data: frame.buffer });
    }
  }
  win.AudioContext = FakeAudioContext;
  define("AudioContext", FakeAudioContext);
  define("AudioWorkletNode", FakeNode);

  class FakeWS {
    constructor(url) {
      this.url = url;
      this.readyState = 0;
      this.binaryType = "blob";
      this.bufferedAmount = 0;
      this.onopen = this.onclose = this.onmessage = this.onerror = null;
      this.ready = false;
      this.lastFrameAt = clock.now;
      this.utt = 0;
      this.uttFrames = 0;
      this.fired = false;
      W.sockets.push(this);
      clock.setTimeout(() => {
        if (this.readyState !== 0) return;
        if (!W.service.up) {
          this.readyState = 3;
          return this.onclose && this.onclose({ code: 1006 });
        }
        this.readyState = 1;
        this.onopen && this.onopen({});
      }, 30);
    }
    send(data) {
      if (this.readyState !== 1) throw new Error("socket is not open");
      if (typeof data === "string") {
        clock.setTimeout(() => {
          if (this.readyState !== 1) return;
          this.ready = true;
          this.lastFrameAt = clock.now;
          this.emit({ type: "ready" });
          this.watch = clock.setInterval(() => {
            if (clock.now - this.lastFrameAt > 30000) this.serverClose(1000); // server's 30 s receive timeout
          }, 1000);
        }, 100);
        return;
      }
      if (!this.ready) return;
      this.lastFrameAt = clock.now;
      const id = new Int16Array(data)[0];
      if (!id) return;
      if (id !== this.utt) {
        this.utt = id;
        this.uttFrames = 0;
        this.fired = false;
      }
      this.uttFrames += 1;
      if (!this.fired && this.uttFrames >= 8) {
        // ~640 ms of the phrase reached the model
        this.fired = true;
        W.service.wakes += 1;
        this.emit({ type: "wake" });
        if (W.service.restartAfterWake) clock.setTimeout(() => this.serverClose(1000), 100);
      }
    }
    emit(obj) {
      clock.setTimeout(() => {
        if (this.readyState === 1 && this.onmessage) this.onmessage({ data: JSON.stringify(obj) });
      }, 5);
    }
    serverClose(code) {
      if (this.readyState === 3) return;
      this.readyState = 3;
      clock.clear(this.watch);
      this.onclose && this.onclose({ code });
    }
    close() {
      if (this.readyState === 3) return;
      this.readyState = 3;
      clock.clear(this.watch);
    }
  }
  FakeWS.OPEN = 1;
  define("WebSocket", FakeWS);

  // The person.
  W.sayWake = () => {
    W.audio = { id: W.audio.id + 1, until: clock.now + 1000 };
    // A recognizer that happens to be open (desktop shares the microphone) hears the phrase too.
    const heardBy = W.runningRecog();
    if (heardBy && !opts.exclusive) clock.setTimeout(() => W.runningRecog() && W.runningRecog().hear("Hey Jarvis"), 1000);
  };
  W.sayCommand = (text) => {
    const recog = W.runningRecog();
    return recog ? recog.hear(text) : false;
  };
}

// ───────────────────────────── helpers ─────────────────────────────
async function until(W, cond, maxMs, step = 50) {
  const start = W.clock.now;
  while (!cond()) {
    if (W.clock.now - start >= maxMs) return false;
    await W.clock.advance(step);
  }
  return true;
}

// Ground truth, independent of the hook's own flags: is a healthy audio path really reaching the service?
const armed = (W) => {
  const live = W.liveStreams();
  const track = live.length === 1 ? live[0].tracks[0] : null;
  const ctx = W.contexts.some((c) => c.state === "running");
  const sock = W.sockets.some((s) => s.readyState === 1 && s.ready && W.clock.now - s.lastFrameAt < 400);
  return Boolean(track && !track.muted && ctx && sock);
};

const uiText = (win) => (win.document.querySelector("[role=status]")?.textContent || "").trim();

function diagnose(W, win) {
  const streams = W.streams.map((s) => `${s.tracks[0].readyState}${s.tracks[0].muted ? "+muted" : ""}`).join(",");
  const ctxs = W.contexts.map((c) => c.state).join(",");
  const socks = W.sockets.map((s) => `${s.readyState}${s.ready ? "r" : ""}`).join(",");
  return `streams[${streams}] contexts[${ctxs}] sockets[${socks}] ui="${uiText(win)}"`;
}

const KINDS = ["idle", "interrupt", "thinking", "silence", "idle", "interrupt", "thinking", "silence", "idle", "interrupt", "idle", "interrupt"];

async function runScenario(name, opts, { cycles = 12, voiceInput = false } = {}) {
  const W = makeWorld(opts);
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
    url: "https://app.test/",
    pretendToBeVisual: true,
  });
  const win = dom.window;
  const saved = {};
  const globals = {
    window: win,
    document: win.document,
    navigator: win.navigator,
    localStorage: win.localStorage,
    Event: win.Event,
    CustomEvent: win.CustomEvent,
    MessageEvent: win.MessageEvent,
    KeyboardEvent: win.KeyboardEvent,
    Node: win.Node,
    HTMLElement: win.HTMLElement,
    Element: win.Element,
    getComputedStyle: win.getComputedStyle.bind(win),
    IS_REACT_ACT_ENVIRONMENT: true,
    __W: W,
    setTimeout: W.clock.setTimeout,
    clearTimeout: W.clock.clear,
    setInterval: W.clock.setInterval,
    clearInterval: W.clock.clear,
  };
  for (const [key, value] of Object.entries(globals)) {
    saved[key] = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  }
  const realNow = Date.now;
  Date.now = () => W.clock.now;
  installWorld(W, win);

  const failures = [];
  const rearm = [];
  let unmount = () => {};
  try {
    const mod = await import(pathToFileURL(await bundle()).href + `?scenario=${encodeURIComponent(name)}`);
    W.clock.act = mod.act;
    unmount = mod.mount();

    // Start-up: the page loads and wake-up must arm on its own.
    if (!(await until(W, () => armed(W), 60000))) {
      failures.push(`start-up: wake-up never armed (${diagnose(W, win)})`);
      return { W, failures, rearm, win };
    }

    // Passive observer: how long is wake-up deaf while nobody is being listened to?
    W.clock.rawInterval(() => {
      const capturing = W.assistant && (W.assistant.isListening || W.runningRecog());
      const deaf = !armed(W) && !capturing;
      if (deaf && W.deafSince === null) W.deafSince = W.clock.now;
      if (!deaf && W.deafSince !== null) {
        W.worstDeaf = Math.max(W.worstDeaf, W.clock.now - W.deafSince);
        W.deafSince = null;
      }
    }, 50);
    const pause = opts.pauseMs ?? 1500;

    const wakeAndExpectCapture = async (label) => {
      if (!armed(W)) failures.push(`${label}: wake-up was not armed when "Hey Jarvis" was said (${diagnose(W, win)})`);
      const before = W.recogs.length;
      W.sayWake();
      const ok = await until(W, () => W.recogs.length > before && W.runningRecog(), 4500);
      if (!ok) failures.push(`${label}: "Hey Jarvis" did not start listening (${diagnose(W, win)})`);
      return ok;
    };
    const command = async (label, text) => {
      const sentBefore = W.sent.length;
      await until(W, () => W.runningRecog(), 3000);
      W.sayCommand(text);
      const ok = await until(W, () => W.sent.length > sentBefore, 3000);
      if (!ok) failures.push(`${label}: command "${text}" never reached the assistant`);
      return ok;
    };
    const settleToIdle = async (label) => {
      const t0 = W.clock.now;
      await until(W, () => !W.assistant.isListening && !W.assistant.isSpeaking && !W.runningRecog(), 15000);
      const ok = await until(W, () => armed(W), 8000);
      rearm.push(W.clock.now - t0);
      if (!ok) failures.push(`${label}: wake-up did not re-arm after the conversation turn (${diagnose(W, win)})`);
    };

    for (let i = 1; i <= cycles; i++) {
      const kind = KINDS[(i - 1) % KINDS.length];
      const label = `interaction ${i} (${kind})`;
      if (process.env.WAKE_DEBUG) console.error(`>> ${label} at t+${Math.round((W.clock.now - 1_700_000_000_000) / 1000)}s failures=${failures.length}`);
      W.replyMs = kind === "thinking" ? pause + 900 : 600;

      if (kind === "idle") {
        if (await wakeAndExpectCapture(label)) await command(label, `show jobs ${i}`);
      } else if (kind === "interrupt") {
        if (await wakeAndExpectCapture(label)) await command(label, `first request ${i}`);
        // JARVIS starts answering; interrupt it halfway through.
        const talking = await until(W, () => W.assistant.isSpeaking, 6000);
        if (!talking) failures.push(`${label}: JARVIS never started speaking`);
        await W.clock.advance(pause);
        if (await wakeAndExpectCapture(`${label} / interrupt`)) {
          if (W.assistant.isSpeaking) failures.push(`${label}: JARVIS kept talking over the interruption`);
          await command(`${label} / interrupt`, `second request ${i}`);
        }
      } else if (kind === "thinking") {
        if (await wakeAndExpectCapture(label)) await command(label, `slow request ${i}`);
        await W.clock.advance(pause); // still waiting for the reply
        if (await wakeAndExpectCapture(`${label} / while thinking`)) await command(`${label} / while thinking`, `follow-up ${i}`);
      } else if (kind === "silence") {
        if (await wakeAndExpectCapture(label)) {
          await W.clock.advance(7000); // says nothing: the browser ends the session, the assistant keeps it open
          if (opts.exclusive || opts.sharedMicBreaks || opts.hijack === "mute-brief" || opts.hijack === "mute-stuck") {
            // This device records exclusively: during a capture the wake detector is paused (and not needed, the
            // recogniser itself is listening). The person simply carries on speaking.
            await command(`${label} / while listening`, `late request ${i}`);
          } else if (await wakeAndExpectCapture(`${label} / while listening`)) {
            await command(`${label} / while listening`, `late request ${i}`);
          }
        }
      }

      await settleToIdle(label);
      await W.clock.advance(2000); // the person pauses before the next "Hey Jarvis"
    }

    if (voiceInput) {
      // A different feature (worker voice search) records speech: it must hand the microphone over and back.
      const before = W.voiceResults.length;
      await act(mod, () => W.voice.start());
      const started = await until(W, () => W.runningRecog(), 3000);
      if (!started) failures.push(`voice input: recognition never started (${diagnose(W, win)})`);
      else {
        W.sayCommand("I am a painter");
        await until(W, () => W.voiceResults.length > before, 2000);
        if (W.voiceResults.length === before) failures.push("voice input: result was lost");
      }
      const ok = await until(W, () => armed(W), 6000);
      if (!ok) failures.push(`voice input: wake-up did not resume afterwards (${diagnose(W, win)})`);
      // ...and wake-up still works afterwards.
      await W.clock.advance(1500);
      if (await wakeAndExpectCapture("after voice input")) await command("after voice input", "all done");
    }

    // Nothing may leak: one microphone, one audio graph, one socket, no stuck capture claim.
    const liveCtx = W.contexts.filter((c) => c.state !== "closed").length;
    const openSock = W.sockets.filter((s) => s.readyState !== 3).length;
    await until(W, () => !mod.isVoiceCaptureActive(), 2000);
    if (W.liveStreams().length > 1) failures.push(`leak: ${W.liveStreams().length} microphone streams open`);
    if (liveCtx > 1) failures.push(`leak: ${liveCtx} audio contexts open`);
    if (openSock > 1) failures.push(`leak: ${openSock} wake sockets open`);
    if (mod.isVoiceCaptureActive()) failures.push("a capture claim was never released");
    if (W.worstDeaf > (opts.maxDeafMs ?? 2000)) {
      failures.push(`wake-up was deaf for ${W.worstDeaf} ms while nobody was being listened to (limit ${opts.maxDeafMs ?? 2000} ms)`);
    }
    return { W, failures, rearm, win };
  } finally {
    try {
      await unmount();
    } catch {}
    Date.now = realNow;
    for (const key of Object.keys(globals)) {
      if (saved[key]) Object.defineProperty(globalThis, key, saved[key]);
      else delete globalThis[key];
    }
    dom.window.close();
  }
}
const act = async (mod, fn) => mod.act(async () => void fn());

function report(name, r, extra = "") {
  console.log(
    `  [${r.failures.length ? "FAIL" : "ok  "}] ${name}: wakes detected=${r.W.service.wakes}, ` +
      `mic acquisitions=${r.W.counters.gum}, sockets=${r.W.sockets.length}, worst deaf gap=${r.W.worstDeaf}ms ${extra}`,
  );
  for (const f of r.failures.slice(0, 4)) console.log(`        - ${f}`);
}

// ───────────────────────────── scenarios ─────────────────────────────
const SCENARIOS = [
  ["desktop, microphone shared with speech recognition", { mobile: false }],
  ["desktop, recognition mutes the wake track briefly (Chrome quirk)", { mobile: false, hijack: "mute-brief" }],
  ["desktop, recognition leaves the wake track muted for good", { mobile: false, hijack: "mute-stuck", pauseMs: 2500, maxDeafMs: 3000 }],
  ["desktop, OS ends the wake track after every capture", { mobile: false, hijack: "end" }],
  ["desktop, device cannot share the mic (recognition: audio-capture)", { mobile: false, sharedMicBreaks: true }],
  ["phone, exclusive microphone, slow hand-back", { mobile: true, exclusive: true, releaseLagMs: 600, pauseMs: 2500, maxDeafMs: 3000 }],
  ["phone, exclusive microphone, one spurious permission refusal", { mobile: true, exclusive: true, refusal: true, pauseMs: 2500, maxDeafMs: 3000 }],
  ["wake service restarts after every detection", { mobile: false, restartAfterWake: true, pauseMs: 2000, maxDeafMs: 3000 }],
  ["backend not ready at page load (word list + ticket fail first)", { mobile: false, wordsFailures: 3, ticketFailures: 2 }],
];

for (const [name, opts] of SCENARIOS) {
  test(`12 consecutive wake-word interactions: ${name}`, { skip: SKIP, timeout: 120000 }, async () => {
    const r = await runScenario(name, opts, { cycles: 12 });
    report(name, r);
    assert.deepEqual(r.failures, []);
    assert.ok(r.W.service.wakes >= 18, `expected at least 18 wake detections, got ${r.W.service.wakes}`);
  });
}

test("worker voice input and wake-up share the phone microphone without a tap", { skip: SKIP, timeout: 120000 }, async () => {
  const r = await runScenario("voice input on a phone", { mobile: true, exclusive: true }, { cycles: 4, voiceInput: true });
  report("voice input on a phone", r);
  assert.deepEqual(r.failures, []);
});