/**
 * JARVIS Centralized Voice Identity & Configuration
 *
 * Single, unified voice identity: Alisha (en-IN-NeerjaNeural)
 * Powered exclusively by Microsoft Edge Neural TTS (`en-IN-NeerjaNeural`)
 * across English, Hindi, and Marathi — 100% Free & Unlimited.
 */

export interface JarvisVoiceIdentity {
  readonly id: string;
  readonly name: string;
  readonly provider: "edge-neural";
  readonly gender: "female";
  readonly age: "young";
  readonly nativeLanguage: string;
  readonly nativeAccent: string;
  readonly tone: string;
  readonly useCase: string;
  readonly description: string;
}

export const JARVIS_VOICE_CONFIG: JarvisVoiceIdentity = {
  id: "en-IN-NeerjaNeural",
  name: "Alisha",
  provider: "edge-neural",
  gender: "female",
  age: "young",
  nativeLanguage: "English (Indian) / Hindi / Marathi",
  nativeAccent: "Indian",
  tone: "soft, engaging, conversational",
  useCase: "conversational assistant",
  description:
    "Unified Indian female neural voice (NeerjaNeural) delivering conversational speech across English, Hindi, and Marathi with 100% free, unlimited neural synthesis.",
} as const;

export type SupportedLanguageCode = "en" | "hi" | "mr";

export interface LanguageVoiceCapability {
  readonly code: SupportedLanguageCode;
  readonly label: string;
  readonly nativeSupported: boolean;
  readonly voiceModel: string;
  readonly note: string;
}

/**
 * Language capabilities using ONLY `en-IN-NeerjaNeural` across all 3 languages.
 */
export const ALISHA_LANGUAGE_CAPABILITIES: Record<SupportedLanguageCode, LanguageVoiceCapability> = {
  en: {
    code: "en",
    label: "English",
    nativeSupported: true,
    voiceModel: "en-IN-NeerjaNeural",
    note: "NeerjaNeural English (Indian accent, natural & conversational).",
  },
  hi: {
    code: "hi",
    label: "Hindi",
    nativeSupported: true,
    voiceModel: "en-IN-NeerjaNeural",
    note: "NeerjaNeural Hindi (Indian neural voice, clear & fluent).",
  },
  mr: {
    code: "mr",
    label: "Marathi",
    nativeSupported: true,
    voiceModel: "en-IN-NeerjaNeural",
    note: "NeerjaNeural Marathi (Indian neural voice, clear & conversational).",
  },
};

// Backward-compatible alias
export const AISHA_LANGUAGE_CAPABILITIES = ALISHA_LANGUAGE_CAPABILITIES;

/**
 * Detect language code from text content or locale string
 */
export function detectVoiceLanguage(text: string, currentLocale?: string): SupportedLanguageCode {
  // Devanagari script detection: Unicode range \u0900-\u097F
  const devanagariCount = (text.match(/[\u0900-\u097F]/g) || []).length;
  if (devanagariCount > 2) {
    if (currentLocale === "mr") return "mr";
    if (currentLocale === "hi") return "hi";
    if (/(?:^|\s|[.,!?])(आहे|नाही|करा|करावं|मला|तुम्ही|आपण|होय|नमस्कार|धन्यवाद|मध्ये|का|कसे|कशी)(?:$|\s|[.,!?])/.test(text)) {
      return "mr";
    }
    return "hi";
  }

  return currentLocale === "hi" || currentLocale === "mr" ? currentLocale : "en";
}
