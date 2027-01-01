import crypto from "crypto";
import fs from "fs";
import path from "path";
import { MsEdgeTTS, OUTPUT_FORMAT } from "msedge-tts";
import { getRedisClient } from "../config/redis.js";

export const ALISHA_VOICE_CONFIG = {
  id: "en-IN-NeerjaNeural",
  name: "Alisha",
  provider: "edge-neural",
  accent: "Indian",
  gender: "Female",
};

export const NEURAL_VOICES = {
  en: {
    voiceId: "en-IN-NeerjaNeural",
    name: "Alisha (NeerjaNeural)",
    language: "English",
    accent: "Indian",
    gender: "Female",
  },
  hi: {
    voiceId: "en-IN-NeerjaNeural",
    name: "Alisha (NeerjaNeural)",
    language: "Hindi",
    accent: "Indian",
    gender: "Female",
  },
  mr: {
    voiceId: "en-IN-NeerjaNeural",
    name: "Alisha (NeerjaNeural)",
    language: "Marathi",
    accent: "Indian",
    gender: "Female",
  },
};

const CACHE_DIR = path.resolve(process.cwd(), ".cache", "tts");
try {
  if (!fs.existsSync(CACHE_DIR)) {
    fs.mkdirSync(CACHE_DIR, { recursive: true });
  }
} catch (e) {}

const audioCache = new Map();
const MAX_CACHE_ENTRIES = 500;
const CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

function getCacheKey(voiceOrLang, text) {
  return crypto
    .createHash("sha256")
    .update(`${voiceOrLang}:${text.trim()}`)
    .digest("hex");
}

function cleanExpiredCache() {
  const now = Date.now();
  for (const [key, value] of audioCache.entries()) {
    if (now - value.timestamp > CACHE_TTL_MS) {
      audioCache.delete(key);
    }
  }
}

export function detectLanguage(text, langOverride?: any) {
  const devanagariCount = (text.match(/[\u0900-\u097F]/g) || []).length;
  if (devanagariCount > 2) {
    if (langOverride === "mr") return "mr";
    if (langOverride === "hi") return "hi";
    if (
      /(?:^|\s|[.,!?])(आहे|नाही|करा|करावं|मला|तुम्ही|आपण|होय|नमस्कार|धन्यवाद|मध्ये|का|कसे|कशी)(?:$|\s|[.,!?])/.test(
        text,
      )
    ) {
      return "mr";
    }
    return "hi";
  }
  return langOverride === "mr" || langOverride === "hi" ? langOverride : "en";
}

const DEVA_CONSONANTS = {
  क: "k",
  ख: "kh",
  ग: "g",
  घ: "gh",
  ङ: "n",
  च: "ch",
  छ: "chh",
  ज: "j",
  झ: "jh",
  ञ: "n",
  ट: "t",
  ठ: "th",
  ड: "d",
  ढ: "dh",
  ण: "n",
  त: "t",
  थ: "th",
  द: "d",
  ध: "dh",
  न: "n",
  प: "p",
  फ: "ph",
  ब: "b",
  भ: "bh",
  म: "m",
  य: "y",
  र: "r",
  ल: "l",
  ळ: "l",
  व: "v",
  श: "sh",
  ष: "sh",
  स: "s",
  ह: "h",
  क़: "q",
  ख़: "kh",
  ग़: "gh",
  ज़: "z",
  ड़: "d",
  ढ़: "dh",
  फ़: "f",
};

const DEVA_VOWELS = {
  अ: "a",
  आ: "aa",
  इ: "i",
  ई: "ee",
  उ: "u",
  ऊ: "oo",
  ऋ: "ri",
  ए: "e",
  ऐ: "ai",
  ओ: "o",
  औ: "au",
  ऑ: "o",
  अॅ: "a",
};

const DEVA_MATRAS = {
  "ा": "aa",
  "ि": "i",
  "ी": "ee",
  "ु": "u",
  "ू": "oo",
  "ृ": "ri",
  "े": "e",
  "ै": "ai",
  "ो": "o",
  "ौ": "au",
  "ॉ": "o",
  "ॅ": "e",
};

const DEVA_DIGITS = {
  "०": "0",
  "१": "1",
  "२": "2",
  "३": "3",
  "४": "4",
  "५": "5",
  "६": "6",
  "७": "7",
  "८": "8",
  "९": "9",
};

function transliterateDevanagariWord(word) {
  let out = "";
  const chars = [...word];
  for (let i = 0; i < chars.length; i++) {
    let ch = chars[i];
    if (DEVA_DIGITS[ch]) {
      out += DEVA_DIGITS[ch];
      continue;
    }
    if (ch === "\u0902" || ch === "\u0901") {
      out += "n";
      continue;
    }
    if (ch === "\u0903") {
      out += "h";
      continue;
    }
    if (DEVA_VOWELS[ch]) {
      out += DEVA_VOWELS[ch];
      continue;
    }

    let base = ch;
    if (chars[i + 1] === "\u093C" && DEVA_CONSONANTS[ch + "\u093C"]) {
      base = ch + "\u093C";
      i++;
    }

    if (DEVA_CONSONANTS[base]) {
      const next = chars[i + 1];
      if (base === "ज" && next === "\u094D" && chars[i + 2] === "ञ") {
        out += "gy";
        i += 2;
      } else {
        out += DEVA_CONSONANTS[base];
      }

      const after = chars[i + 1];
      if (after === "\u094D") {
        // Virama suppresses inherent vowel
        i++;
      } else if (after && DEVA_MATRAS[after]) {
        out += DEVA_MATRAS[after];
        i++;
      } else {
        const isLastChar = i === chars.length - 1;
        const onlyTrailingNasal =
          i === chars.length - 2 &&
          (chars[i + 1] === "\u0902" || chars[i + 1] === "\u0901");
        if (!isLastChar && !onlyTrailingNasal) {
          out += "a";
        }
      }
      continue;
    }

    out += ch;
  }
  return out;
}

function escapeSsmlText(text) {
  return text
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export function prepareTextForNeerja(text) {
  let normalized = String(text || "")
    .replace(/₹\s*(\d[\d,]*)/g, "$1 rupees")
    .replace(/₹/g, "rupees ")
    .replace(/[।॥]/g, ". ")
    .replace(/\u200d|\u200c/g, "");

  if (/[\u0900-\u097F]/.test(normalized)) {
    normalized = normalized.replace(/[\u0900-\u097F]+/g, (segment) =>
      transliterateDevanagariWord(segment),
    );
  }

  return escapeSsmlText(normalized.replace(/\s+/g, " ").trim());
}

/**
 * Generate high-fidelity neural speech using Microsoft Edge Neural TTS (`en-IN-NeerjaNeural` only).
 *
 * @param {Object} options
 * @param {string} options.text - Text to convert to speech.
 * @param {string} [options.language="en"] - Target language ('en', 'hi', 'mr').
 * @returns {Promise<{ success: boolean, audioUrl?: string, audioId?: string, voiceId?: string, voiceName?: string, language?: string, provider?: string, cached?: boolean, error?: string, code?: string }>}
 */
export async function generateSpeech({ text, language = "en" }) {
  if (!text || typeof text !== "string" || !text.trim()) {
    return {
      success: false,
      error: "Text is required to generate speech.",
      code: "INVALID_TEXT",
    };
  }

  const trimmedText = text.trim();
  const langKey = detectLanguage(trimmedText, language);
  const voiceConfig = NEURAL_VOICES[langKey] || NEURAL_VOICES.en;
  const ttsInput = prepareTextForNeerja(trimmedText);
  const cacheKey = getCacheKey(`neerja:${langKey}`, ttsInput);

  const cached = audioCache.get(cacheKey);
  if (cached && Date.now() - cached.timestamp < CACHE_TTL_MS) {
    return {
      success: true,
      audioUrl: `/api/assistant/tts/stream?id=${cacheKey}`,
      audioId: cacheKey,
      cached: true,
      voiceId: voiceConfig.voiceId,
      voiceName: voiceConfig.name,
      provider: "edge-neural",
      language: langKey,
    };
  }

  const cachedFile = path.join(CACHE_DIR, `${cacheKey}.mp3`);
  try {
    if (fs.existsSync(cachedFile)) {
      const diskBuf = fs.readFileSync(cachedFile);
      if (diskBuf && diskBuf.length > 0) {
        audioCache.set(cacheKey, {
          buffer: diskBuf,
          voiceId: voiceConfig.voiceId,
          voiceName: voiceConfig.name,
          provider: "edge-neural",
          language: langKey,
          timestamp: Date.now(),
        });
        return {
          success: true,
          audioUrl: `/api/assistant/tts/stream?id=${cacheKey}`,
          audioId: cacheKey,
          cached: true,
          voiceId: voiceConfig.voiceId,
          voiceName: voiceConfig.name,
          provider: "edge-neural",
          language: langKey,
        };
      }
    }
  } catch (e) {}

  let tts;
  try {
    tts = new MsEdgeTTS();
    await tts.setMetadata(
      ALISHA_VOICE_CONFIG.id,
      OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3,
    );
    const { audioStream } = tts.toStream(ttsInput);

    const chunks = [];
    await new Promise((resolve, reject) => {
      audioStream.on("data", (chunk) => chunks.push(chunk));
      audioStream.on("end", resolve);
      audioStream.on("error", reject);
    });

    const buffer = Buffer.concat(chunks);
    if (!buffer || buffer.length === 0) {
      throw new Error("NeerjaNeural generated an empty audio buffer.");
    }

    if (audioCache.size >= MAX_CACHE_ENTRIES) {
      cleanExpiredCache();
      if (audioCache.size >= MAX_CACHE_ENTRIES) {
        const firstKey = audioCache.keys().next().value;
        if (firstKey) audioCache.delete(firstKey);
      }
    }

    audioCache.set(cacheKey, {
      buffer,
      voiceId: ALISHA_VOICE_CONFIG.id,
      voiceName: voiceConfig.name,
      provider: "edge-neural",
      language: langKey,
      timestamp: Date.now(),
    });

    try {
      fs.writeFileSync(cachedFile, buffer);
    } catch (e) {}
    const redis = getRedisClient();
    if (redis) {
      void redis
        .set(`tts:${cacheKey}`, buffer.toString("base64"), "PX", CACHE_TTL_MS)
        .catch(() => {});
    }

    return {
      success: true,
      audioUrl: `/api/assistant/tts/stream?id=${cacheKey}`,
      audioId: cacheKey,
      cached: false,
      voiceId: ALISHA_VOICE_CONFIG.id,
      voiceName: voiceConfig.name,
      provider: "edge-neural",
      language: langKey,
    };
  } catch (err) {
    console.error("❌ NeerjaNeural TTS error:", err);
    return {
      success: false,
      error: err.message || "Failed to generate speech.",
      code: "TTS_GENERATION_FAILED",
      voiceId: ALISHA_VOICE_CONFIG.id,
      voiceName: voiceConfig.name,
    };
  } finally {
    try {
      tts?.close();
    } catch {}
  }
}

/**
 * Retrieve cached audio buffer by hash id (checks in-memory cache then disk cache).
 *
 * @param {string} audioId
 * @returns {Buffer | null}
 */
export function getAudioBuffer(audioId) {
  if (
    !audioId ||
    typeof audioId !== "string" ||
    !/^[a-f0-9]{64}$/i.test(audioId)
  )
    return null;
  const entry = audioCache.get(audioId);
  if (entry && entry.buffer) return entry.buffer;

  const filePath = path.join(CACHE_DIR, `${audioId}.mp3`);
  try {
    if (fs.existsSync(filePath)) {
      const diskBuf = fs.readFileSync(filePath);
      if (diskBuf && diskBuf.length > 0) {
        audioCache.set(audioId, {
          buffer: diskBuf,
          timestamp: Date.now(),
        });
        return diskBuf;
      }
    }
  } catch (e) {}
  return null;
}

/** Async lookup that also checks Redis so TTS clips work across horizontally scaled replicas. */
export async function getAudioBufferAsync(audioId) {
  const local = getAudioBuffer(audioId);
  if (local) return local;
  if (!audioId || typeof audioId !== "string" || !/^[a-f0-9]{64}$/i.test(audioId))
    return null;
  const redis = getRedisClient();
  if (!redis) return null;
  try {
    const b64 = await redis.get(`tts:${audioId}`);
    if (!b64) return null;
    const buf = Buffer.from(b64, "base64");
    audioCache.set(audioId, { buffer: buf, timestamp: Date.now() });
    return buf;
  } catch {
    return null;
  }
}
