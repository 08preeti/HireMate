import { Router } from "express";
import { authenticate } from "../middleware/authenticate.js";
import {
  requireJarvisEnabled,
  requireVoiceEnabled,
} from "../middleware/featureGuards.js";
import {
  sendMessage,
  getGreeting,
  getBriefing,
  getWeather,
  executeAction,
  getPreferences,
  updatePreferences,
  clearHistory,
  textToSpeech,
  streamAudio,
} from "../controllers/assistantController.js";

import { ticket as wakeTicket } from "../controllers/wakeWordController.js";

import { perUserLimiter } from "../middleware/rateLimiter.js";

const aiLimit = perUserLimiter({
  max: 30,
  message: "Too many AI requests. Please wait a moment.",
});
const router = Router();

// Admin Settings → JARVIS: off blocks every assistant endpoint, voice off blocks the speech ones.
router.use(requireJarvisEnabled);

// Covers both POST /tts and GET /tts/stream, before authentication.
router.use("/tts", requireVoiceEnabled);

router.get("/tts/stream", streamAudio);

router.use(authenticate);

router.get("/wake-ticket", requireVoiceEnabled, wakeTicket);

router.post("/message", aiLimit, sendMessage);
router.get("/greeting", getGreeting);
router.get("/briefing", getBriefing);
router.get("/weather", getWeather);
router.post("/execute-action", executeAction);
router.post("/action", executeAction);
router.get("/preferences", getPreferences);
router.patch("/preferences", updatePreferences);
router.post("/clear-history", clearHistory);
router.post("/tts", textToSpeech);

export default router;
