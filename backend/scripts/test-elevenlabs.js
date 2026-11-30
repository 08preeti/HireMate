// Usage (from /backend):  node scripts/test-elevenlabs.js
import "dotenv/config";
import fs from "fs";

const key = process.env.ELEVENLABS_API_KEY;
const voice = process.env.ELEVENLABS_VOICE_ID || "ftDdhfYtmfGP0tFlBYA1";
console.log("API key loaded:", key ? `yes (${key.length} chars, ends ${key.slice(-4)})` : "NO - check backend/.env");
if (!key) process.exit(1);

const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voice}?output_format=mp3_44100_128`, {
  method: "POST",
  headers: { "xi-api-key": key.trim(), "Content-Type": "application/json" },
  body: JSON.stringify({ text: "Hello, I am Alisha.", model_id: process.env.ELEVENLABS_MODEL_ID || "eleven_multilingual_v2" }),
});
if (!res.ok) {
  console.log("FAILED", res.status, await res.text());
  process.exit(1);
}
fs.writeFileSync("alisha-test.mp3", Buffer.from(await res.arrayBuffer()));
console.log("OK - saved alisha-test.mp3. Play it: that is the real Alisha.");