import test from "node:test";
import assert from "node:assert/strict";
import {
  generateSpeech,
  getAudioBuffer,
  NEURAL_VOICES,
  ALISHA_VOICE_CONFIG,
  detectLanguage,
  prepareTextForNeerja,
} from "../src/services/ttsService.js";

test("ttsService: validates empty or non-string input text", async () => {
  const r1 = await generateSpeech({ text: "" });
  assert.equal(r1.success, false);
  assert.equal(r1.code, "INVALID_TEXT");

  const r2 = await generateSpeech({ text: "   " });
  assert.equal(r2.success, false);
  assert.equal(r2.code, "INVALID_TEXT");
});

test("ttsService: accurately detects English, Hindi, and Marathi languages", () => {
  assert.equal(detectLanguage("Hello! How can I help you?"), "en");
  assert.equal(detectLanguage("नमस्ते! आप कैसे हैं?"), "hi");
  assert.equal(detectLanguage("नमस्कार! मला नोकरी हवी आहे."), "mr");
});

test("ttsService: uses ONLY en-IN-NeerjaNeural voice across all languages", () => {
  assert.equal(ALISHA_VOICE_CONFIG.id, "en-IN-NeerjaNeural");
  assert.equal(ALISHA_VOICE_CONFIG.name, "Alisha");
  assert.equal(ALISHA_VOICE_CONFIG.provider, "edge-neural");
  assert.equal(NEURAL_VOICES.en.voiceId, "en-IN-NeerjaNeural");
  assert.equal(NEURAL_VOICES.hi.voiceId, "en-IN-NeerjaNeural");
  assert.equal(NEURAL_VOICES.mr.voiceId, "en-IN-NeerjaNeural");
});

test("ttsService: prepareTextForNeerja converts Devanagari and currency for NeerjaNeural", () => {
  const hiPrepared = prepareTextForNeerja("नमस्ते! मुझे ₹900 का काम चाहिए।");
  assert.ok(
    !/[\u0900-\u097F]/.test(hiPrepared),
    `Unexpected Devanagari remaining: ${hiPrepared}`,
  );
  assert.ok(hiPrepared.includes("900 rupees"));

  const mrPrepared = prepareTextForNeerja("नमस्कार! मला काम हवे आहे.");
  assert.ok(
    !/[\u0900-\u097F]/.test(mrPrepared),
    `Unexpected Devanagari remaining: ${mrPrepared}`,
  );
  assert.ok(mrPrepared.length > 5);
});

test("ttsService: generates speech with NeerjaNeural for English, Hindi, and Marathi", async () => {
  for (const [lang, sample] of [
    ["en", "Welcome to HireMate."],
    ["hi", "नमस्ते! मैं आपकी क्या मदद कर सकता हूँ?"],
    ["mr", "नमस्कार! मी तुम्हाला कशी मदत करू?"],
  ]) {
    const res = await generateSpeech({ text: sample, language: lang });
    assert.equal(res.success, true, `Failed for lang=${lang}: ${res.error}`);
    assert.equal(res.voiceId, "en-IN-NeerjaNeural");
    assert.equal(res.provider, "edge-neural");
    assert.ok(res.audioId);
    assert.ok(res.audioUrl.includes("/api/assistant/tts/stream?id="));

    const buffer = getAudioBuffer(res.audioId);
    assert.ok(
      buffer && buffer.length > 1000,
      `Empty/small buffer for lang=${lang}`,
    );
  }
});

test("ttsService: escapes XML special characters so titles like 'Door & Window Fitter' synthesize cleanly", async () => {
  const prepared = prepareTextForNeerja("Door & Window Fitter <urgent>");
  assert.equal(prepared, "Door &amp; Window Fitter &lt;urgent&gt;");

  const res = await generateSpeech({
    text: "मुझे आपके लिए काम मिले हैं: Door & Window Fitter (₹470) - Dwarka, Nashik।",
    language: "hi",
  });
  assert.equal(res.success, true, `Failed with '&' in text: ${res.error}`);
  const buffer = getAudioBuffer(res.audioId);
  assert.ok(buffer && buffer.length > 1000);
});
