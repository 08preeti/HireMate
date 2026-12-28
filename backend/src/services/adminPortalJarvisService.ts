import JarvisEvent from "../models/JarvisEvent.js";
import AssistantConversation from "../models/AssistantConversation.js";
import { addDays, startOfDay } from "../utils/adminPortalUtils.js";

const LANGUAGE_LABEL = { en: "English", hi: "Hindi", mr: "Marathi" };

/**
 * Privacy-safe telemetry hook. Only operational metadata is stored — never the
 * user's message, the assistant reply, prompts or audio.
 */
export async function recordJarvisEvent({
  language = "en",
  userRole = "worker",
  inputMode = "text",
  intent = "conversation",
  success = true,
  responseTimeMs = 0,
  errorCode = "",
} = {}) {
  try {
    await (JarvisEvent as any).create({
      language: LANGUAGE_LABEL[language] || "Other",
      userType: userRole === "employer" ? "employer" : "worker",
      inputMode: inputMode === "voice" ? "voice" : "text",
      intent: String(intent || "conversation").slice(0, 80),
      success: success !== false,
      responseTimeMs: Math.max(0, Math.round(Number(responseTimeMs) || 0)),
      errorCode: String(errorCode || "").slice(0, 80),
      occurredAt: new Date(),
    });
  } catch (err) {
    console.error("JARVIS telemetry write failed:", err.message);
  }
}

export async function getJarvisOverview(rawDays = 30) {
  const days = Math.min(180, Math.max(7, Number(rawDays) || 30));
  const end = new Date();
  const start = addDays(startOfDay(end), -(days - 1));
  const match = { occurredAt: { $gte: start, $lte: end } };

  const [
    total,
    daily,
    languages,
    userTypes,
    inputModes,
    intents,
    failures,
    performance,
    failedTotal,
    conversationsInRange,
    historicalMessages,
  ] = await Promise.all([
    JarvisEvent.countDocuments(match),
    JarvisEvent.aggregate([
      { $match: match },
      {
        $group: {
          _id: {
            $dateToString: { format: "%Y-%m-%d", date: "$occurredAt", timezone: "Asia/Kolkata" },
          },
          count: { $sum: 1 },
        },
      },
      { $sort: { _id: 1 } },
    ]),
    JarvisEvent.aggregate([
      { $match: match },
      { $group: { _id: "$language", count: { $sum: 1 } } },
      { $sort: { count: -1 } },
    ]),
    JarvisEvent.aggregate([
      { $match: match },
      { $group: { _id: "$userType", count: { $sum: 1 } } },
    ]),
    JarvisEvent.aggregate([
      { $match: match },
      { $group: { _id: "$inputMode", count: { $sum: 1 } } },
    ]),
    JarvisEvent.aggregate([
      { $match: match },
      {
        $group: {
          _id: "$intent",
          count: { $sum: 1 },
          success: { $sum: { $cond: ["$success", 1, 0] } },
        },
      },
      { $sort: { count: -1 } },
      { $limit: 8 },
    ]),
    (JarvisEvent as any).find({ ...match, success: false })
      .sort({ occurredAt: -1 })
      .limit(10)
      .select("intent language userType inputMode errorCode occurredAt responseTimeMs")
      .lean(),
    JarvisEvent.aggregate([
      { $match: match },
      {
        $group: {
          _id: null,
          avg: { $avg: "$responseTimeMs" },
          min: { $min: "$responseTimeMs" },
          max: { $max: "$responseTimeMs" },
        },
      },
    ]),
    JarvisEvent.countDocuments({ ...match, success: false }),
    AssistantConversation.countDocuments({ createdAt: { $gte: start, $lte: end } }),
    AssistantConversation.aggregate([
      { $match: { createdAt: { $gte: start, $lte: end } } },
      { $unwind: "$history" },
      {
        $match: {
          "history.role": "assistant",
          "history.timestamp": { $gte: start, $lte: end },
        },
      },
      { $count: "total" },
    ]),
  ]);

  const performanceRow = performance[0];
  const dayMap = new Map(daily.map((item) => [item._id, item.count]));

  return {
    rangeDays: days,
    privacy: {
      aggregateOnly: true,
      conversationContentExposed: false,
      note: "JARVIS monitoring stores aggregate operational metadata only. Transcripts, prompts and audio are never stored or exposed in this portal.",
    },
    summary: {
      totalInteractions: total,
      failedRequests: failedTotal,
      successRate: total ? Math.round(((total - failedTotal) / total) * 1000) / 10 : 0,
      avgResponseMs: Math.round(performanceRow?.avg ?? 0),
      minResponseMs: performanceRow?.min ?? 0,
      maxResponseMs: performanceRow?.max ?? 0,
    },
    daily: Array.from({ length: days }, (_, index) => {
      const date = addDays(startOfDay(end), index - (days - 1));
      const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
      return { date: key, interactions: dayMap.get(key) ?? 0 };
    }),
    languages: languages.map((item) => ({ name: item._id, value: item.count })),
    userTypes: userTypes.map((item) => ({ name: item._id, value: item.count })),
    inputModes: inputModes.map((item) => ({ name: item._id, value: item.count })),
    intents: intents.map((item) => ({
      name: item._id,
      value: item.count,
      successRate: item.count ? Math.round((item.success / item.count) * 1000) / 10 : 0,
    })),
    recentFailures: failures.map((failure) => ({
      intent: failure.intent,
      language: failure.language,
      userType: failure.userType,
      inputMode: failure.inputMode,
      errorCode: failure.errorCode || "",
      occurredAt: failure.occurredAt,
      responseTimeMs: failure.responseTimeMs,
    })),
    historical: {
      conversations: conversationsInRange,
      assistantMessages: historicalMessages[0]?.total ?? 0,
    },
    telemetryCoverage: {
      eventsRecorded: total,
      note:
        total === 0
          ? "No JARVIS telemetry events have been recorded in this range yet. New assistant interactions are recorded automatically; historical conversation counts are shown separately."
          : "Telemetry covers every JARVIS interaction recorded since monitoring was enabled.",
    },
    demoData: false,
  };
}
