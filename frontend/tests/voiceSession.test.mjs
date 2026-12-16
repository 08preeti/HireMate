import test from "node:test";
import assert from "node:assert/strict";
import { createVoiceSession, assessAudioHealth, stripWakePhrase } from "../src/lib/voiceSession.ts";

// A stand-in for the browser's SpeechRecognition that the test drives by hand.
class FakeRecognition {
  static all = [];
  constructor() {
    this.started = 0;
    this.aborted = false;
    this.throwOnStart = 0;
    this.onstart = this.onend = this.onerror = this.onresult = null;
    FakeRecognition.all.push(this);
  }
  start() {
    if (this.throwOnStart > 0) {
      this.throwOnStart -= 1;
      throw new Error("InvalidStateError");
    }
    this.started += 1;
    this.onstart?.();
  }
  stop() {
    this.onend?.();
  }
  abort() {
    this.aborted = true;
  }
  // Test helpers: what the browser would deliver.
  say(text, isFinal) {
    this.onresult?.({ results: [Object.assign([{ transcript: text }], { isFinal })] });
  }
  close() {
    this.onend?.();
  }
  fail(error) {
    this.onerror?.({ error });
  }
}

function setup(options) {
  FakeRecognition.all = [];
  const log = { commands: [], fatals: [], active: [], capture: [], interim: [] };
  let handover = false;
  const session = createVoiceSession(
    {
      createRecognition: () => new FakeRecognition(),
      getLanguage: () => "en-IN",
      onActive: (a) => log.active.push(a),
      onCapture: (a) => log.capture.push(a),
      onInterim: (t) => log.interim.push(t),
      onCommand: (t) => log.commands.push(t),
      onFatal: (c) => log.fatals.push(c),
      needsHandover: () => handover,
    },
    options,
  );
  const last = () => FakeRecognition.all[FakeRecognition.all.length - 1];
  return { session, log, last, setHandover: (v) => (handover = v) };
}

const released = (log) => log.active.at(-1) === false && log.capture.at(-1) === false;

test("20 consecutive wake-ups each deliver their command and hand the microphone back", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  const { session, log, last } = setup();

  for (let turn = 1; turn <= 20; turn++) {
    session.start(); // the wake word fired
    assert.equal(session.isActive(), true, `turn ${turn}: listening`);
    assert.equal(log.capture.at(-1), true, `turn ${turn}: wake detector told to step aside`);

    const rec = last();
    assert.equal(rec.started, 1, `turn ${turn}: a fresh recognizer was started`);
    rec.say("hey jarvis show", false);
    t.mock.timers.tick(300);
    rec.say(`Hey Jarvis show my jobs ${turn}`, true);

    assert.equal(log.commands.at(-1), `show my jobs ${turn}`, `turn ${turn}: command delivered without the wake phrase`);
    assert.equal(session.isActive(), false, `turn ${turn}: session closed`);
    assert.equal(released(log), true, `turn ${turn}: microphone released for wake detection`);

    rec.close(); // the browser's own end event after abort must not disturb anything
    t.mock.timers.tick(1000); // reply is spoken, quiet period
  }
  assert.equal(log.commands.length, 20);
  assert.deepEqual(log.fatals, []);
});

test("wake-up while a session is already open replaces it cleanly", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  const { session, log, last } = setup();

  session.start();
  const first = last();
  session.start(); // "Hey Jarvis" again, mid-listen
  t.mock.timers.tick(150);
  const second = last();

  assert.notEqual(first, second);
  assert.equal(first.aborted, true);
  first.say("stale words from the old recognizer", true); // must be ignored
  first.close();
  assert.deepEqual(log.commands, []);

  second.say("open my profile", true);
  assert.deepEqual(log.commands, ["open my profile"]);
  assert.equal(released(log), true);
});

test("wake phrase alone is not a command and the recognizer is re-opened (the old stuck-listening bug)", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  const { session, log, last } = setup();

  session.start();
  const first = last();
  first.say("hey jarvis", false); // interim only, then the browser closes the session
  first.close();
  assert.deepEqual(log.commands, []);
  assert.equal(session.isActive(), true, "still wants to listen");

  t.mock.timers.tick(200); // restart delay
  const second = last();
  assert.notEqual(second, first, "a new recognizer was opened instead of sitting dead");
  assert.equal(second.started, 1);

  second.say("show jobs near me", true);
  assert.deepEqual(log.commands, ["show jobs near me"]);
  assert.equal(released(log), true);
});

test("silence is retried, then times out back to wake-word standby", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  const { session, log, last } = setup({ idleMs: 15000 });

  session.start();
  // Chrome ends a silent session after ~8 s, over and over.
  for (let i = 0; i < 2; i++) {
    t.mock.timers.tick(6000);
    last().fail("no-speech");
    last().close();
    t.mock.timers.tick(200);
  }
  assert.equal(session.isActive(), true);
  t.mock.timers.tick(15000);
  assert.equal(session.isActive(), false, "idle timeout ended the session");
  assert.equal(released(log), true);
  assert.deepEqual(log.fatals, []);
  assert.deepEqual(log.commands, []);

  // ...and the very next wake-up works.
  session.start();
  last().say("hello", true);
  assert.deepEqual(log.commands, ["hello"]);
});

test("a blocked microphone is reported once, releases the mic, and the next attempt still works", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  const { session, log, last } = setup();

  session.start();
  last().fail("not-allowed");
  assert.deepEqual(log.fatals, ["mic-blocked"]);
  assert.equal(released(log), true);

  session.start();
  last().say("what is the weather", true);
  assert.deepEqual(log.commands, ["what is the weather"]);
});

test("a single network hiccup is retried quietly, a second one is reported", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  const { session, log, last } = setup();

  session.start();
  last().fail("network");
  last().close();
  t.mock.timers.tick(200);
  assert.deepEqual(log.fatals, []);
  last().fail("network");
  assert.deepEqual(log.fatals, ["mic-network"]);
  assert.equal(released(log), true);
});

test("a recognizer that keeps closing instantly is declared unstable and released", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  const { session, log, last } = setup();

  session.start();
  for (let i = 0; i < 5 && log.fatals.length === 0; i++) {
    last().close();
    t.mock.timers.tick(200);
  }
  assert.deepEqual(log.fatals, ["mic-unstable"]);
  assert.equal(released(log), true);
});

test("start() that throws once (browser still tearing down) is retried", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  FakeRecognition.all = [];
  const log = { commands: [], fatals: [] };
  let first = true;
  const session = createVoiceSession({
    createRecognition: () => {
      const rec = new FakeRecognition();
      if (first) rec.throwOnStart = 1;
      first = false;
      return rec;
    },
    getLanguage: () => "en-IN",
    onActive() {},
    onCapture() {},
    onInterim() {},
    onCommand: (c) => log.commands.push(c),
    onFatal: (c) => log.fatals.push(c),
  });

  session.start();
  t.mock.timers.tick(250);
  const rec = FakeRecognition.all.at(-1);
  assert.equal(rec.started, 1, "second attempt started it");
  rec.say("go to dashboard", true);
  assert.deepEqual(log.commands, ["go to dashboard"]);
  assert.deepEqual(log.fatals, []);
});

test("manual stop sends what was heard, or just releases when nothing was", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  const { session, log, last } = setup();

  session.start();
  last().say("show active work", false);
  session.stop();
  assert.deepEqual(log.commands, ["show active work"]);
  assert.equal(released(log), true);

  session.start();
  session.stop();
  assert.deepEqual(log.commands, ["show active work"]);
  assert.equal(released(log), true);
});

test("phones: the wake detector is told to step aside before the recognizer starts", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  const { session, log, last, setHandover } = setup();
  setHandover(true);

  session.start();
  assert.equal(log.capture[0], true);
  assert.equal(FakeRecognition.all.at(-1).started, 0, "not yet: giving the detector time to release the mic");
  t.mock.timers.tick(200);
  assert.equal(last().started, 1);
  last().say("call support", true);
  assert.deepEqual(log.commands, ["call support"]);
  assert.equal(released(log), true);
});

test("wake phrase stripping", () => {
  assert.equal(stripWakePhrase("Hey Jarvis, show jobs"), "show jobs");
  assert.equal(stripWakePhrase("jarvis"), "");
  assert.equal(stripWakePhrase("show jobs"), "show jobs");
});

test("audio health: dead tracks and stalled workers restart, paused contexts only resume", () => {
  const base = { trackState: "live", contextState: "running", msSinceFrame: 100, msMuted: 0, msBacklogged: 0 };
  assert.equal(assessAudioHealth(base), "ok");
  assert.equal(assessAudioHealth({ ...base, trackState: "ended" }), "restart");
  assert.equal(assessAudioHealth({ ...base, contextState: "closed" }), "restart");
  assert.equal(assessAudioHealth({ ...base, contextState: "suspended", msSinceFrame: 60000 }), "resume");
  assert.equal(assessAudioHealth({ ...base, contextState: "interrupted" }), "resume");
  assert.equal(assessAudioHealth({ ...base, msSinceFrame: 4500 }), "restart");
  assert.equal(assessAudioHealth({ ...base, msMuted: 3500 }), "restart");
  assert.equal(assessAudioHealth({ ...base, msBacklogged: 5500 }), "restart");
});