"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { PLATFORM_REFRESH_EVENT } from "@/lib/platformEvents";
import { fetchWakeTicket, fetchWakeWords, type WakeWord } from "@/services/wakeWords";

const KEY = "hiremate_wake_word";
const WS_URL = process.env.NEXT_PUBLIC_WAKEWORD_WS_URL ?? "";

/** openWakeWord standby. It releases the microphone while `paused` (command capture, thinking, speaking). */
export function useWakeWord(available: boolean, paused: boolean, onWake: () => void) {
  const [words, setWords] = useState<WakeWord[]>([]);
  const [pref, setPref] = useState({ enabled: false, id: "" });
  const [attempt, setAttempt] = useState(0);
  const [cooling, setCooling] = useState(false);
  const [micOn, setMicOn] = useState(false);
  const [error, setError] = useState("");
  const admin = usePathname()?.startsWith("/admin") ?? false;
  const wakeRef = useRef(onWake);
  wakeRef.current = onWake;

  const word = words.find((w) => w.id === pref.id) ?? words[0];

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) || "null");
      if (saved) setPref(saved);
    } catch {}
  }, []);

  const save = useCallback((patch: Partial<typeof pref>) => {
    setError("");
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

  const listen = available && pref.enabled && Boolean(word) && !paused && !cooling;

  // Stream the microphone to the service only while in standby.
  useEffect(() => {
    if (!listen || !word) return;
    if (!WS_URL) {
      setError("Wake-word service URL is not configured");
      return;
    }
    let closed = false;
    let stream: MediaStream | undefined;
    let context: AudioContext | undefined;
    let socket: WebSocket | undefined;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const resume = () => void context?.resume();

    const stop = () => {
      closed = true;
      window.removeEventListener("pointerdown", resume);
      stream?.getTracks().forEach((t) => t.stop());
      void context?.close();
      socket?.close();
      setMicOn(false);
    };
    const fail = (message: string) => {
      if (closed) return;
      stop();
      setError(message);
      retry = setTimeout(() => setAttempt((n) => n + 1), 5000);
    };

    (async () => {
      const { ticket } = await fetchWakeTicket(admin);
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
      });
      if (closed) return stream.getTracks().forEach((t) => t.stop());
      context = new AudioContext({ sampleRate: 16000 });
      await context.audioWorklet.addModule("/wake-worklet.js");
      if (closed) return;
      const node = new AudioWorkletNode(context, "wake-pcm");
      context.createMediaStreamSource(stream).connect(node);
      window.addEventListener("pointerdown", resume);
      resume();

      socket = new WebSocket(WS_URL);
      socket.onopen = () => socket?.send(JSON.stringify({ ticket, wordId: word.id }));
      socket.onclose = (e) => {
        // 4004: the Admin changed or removed this word, so reload the list.
        if (e.code === 4004) window.dispatchEvent(new Event(PLATFORM_REFRESH_EVENT));
        fail("Wake service offline, retrying…");
      };
      socket.onmessage = (e) => {
        const { type } = JSON.parse(e.data);
        if (type === "ready") {
          setError("");
          setMicOn(true);
        } else if (type === "wake") {
          stop(); // frees the mic for speech recognition
          setCooling(true);
          setTimeout(() => wakeRef.current(), 250);
          setTimeout(() => setCooling(false), 2000);
        }
      };
      node.port.onmessage = (e: MessageEvent<ArrayBuffer>) => {
        // Drop frames rather than queue them on a slow connection.
        if (socket?.readyState === WebSocket.OPEN && socket.bufferedAmount < 64000) socket.send(e.data);
      };
    })().catch((err) =>
      fail(err?.name === "NotAllowedError" ? "Microphone is blocked" : err?.message || "Wake-up could not start"),
    );

    return () => {
      clearTimeout(retry);
      stop();
    };
  }, [listen, word?.id, word?.version, admin, attempt]);

  return { words, word, enabled: pref.enabled, micOn, error, save };
}