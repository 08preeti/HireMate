import http from "k6/http";
import { check, fail, sleep } from "k6";

const BASE_URL = __ENV.BASE_URL || "http://localhost:5000";

export const options = {
  stages: [
    { duration: "10s", target: 2 },
    { duration: "20s", target: 5 },
    { duration: "30s", target: 10 },
    { duration: "10s", target: 0 },
  ],
  thresholds: {
    http_req_failed: ["rate<0.01"],
    "http_req_duration{name:message}": ["p(95)<2000"],
    checks: ["rate>0.99"],
  },
};

// Read-only questions, so the test never creates or changes jobs.
const MESSAGES = [
  { message: "hello", language: "en" },
  { message: "show my jobs", language: "en" },
  { message: "navin jobs dakhva", language: "mr" },
  { message: "meri application confirm hua ki nahi", language: "hi" },
  { message: "meri scaffolder ki application confirm hua ki nahi", language: "hi" },
  { message: "muze waterproofing worker ke job ke liye kitne ratings mile", language: "hi" },
  { message: "what can you do?", language: "en" },
  { message: "नमस्ते", language: "hi" },
  { message: "नमस्कार", language: "mr" },
];

export function setup() {
  const tokenEnv = (__ENV.AUTH_TOKEN || "").trim();
  if (tokenEnv && !tokenEnv.startsWith("<")) {
    return { token: tokenEnv };
  }

  if (__ENV.EMAIL && __ENV.PASSWORD) {
    const res = http.post(
      `${BASE_URL}/api/employer/login`,
      JSON.stringify({ email: __ENV.EMAIL, password: __ENV.PASSWORD }),
      { headers: { "Content-Type": "application/json" } },
    );
    if (res.status !== 200) fail(`Login failed (${res.status}): ${res.body}`);
    return { token: res.json("token") };
  }

  if (__ENV.PHONE && __ENV.OTP) {
    const res = http.post(
      `${BASE_URL}/api/workers/verify-otp`,
      JSON.stringify({ phone: __ENV.PHONE, otp: __ENV.OTP }),
      { headers: { "Content-Type": "application/json" } },
    );
    if (res.status !== 200) fail(`Worker OTP login failed (${res.status}): ${res.body}`);
    return { token: res.json("token") };
  }

  fail(
    "Missing auth: pass -e EMAIL=... -e PASSWORD=... (employer), -e PHONE=... -e OTP=... (worker), or a real -e AUTH_TOKEN=...",
  );
}

export default function ({ token }) {
  const item = MESSAGES[__ITER % MESSAGES.length];
  const res = http.post(
    `${BASE_URL}/api/assistant/message`,
    JSON.stringify({ message: item.message, context: { preferredLanguage: item.language } }),
    {
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      tags: { name: "message" },
    },
  );

  check(res, {
    "JARVIS returns 200": (r) => r.status === 200,
    "JARVIS sends a reply": (r) => {
      if (r.status !== 200) return false;
      const reply = r.json("reply");
      return (
        typeof reply === "string" &&
        reply.trim().length > 0 &&
        !reply.includes("You have no job offer waiting for your confirmation")
      );
    },
  });

  sleep(1);
}
