import AssistantConversation from "../models/AssistantConversation.js";
import { generateAssistantResponse } from "../services/llmProvider.js";
import { generatePersonalizedGreeting } from "../services/greetingService.js";
import { generateDailyBriefing } from "../services/briefingService.js";
import { getWeatherAndAirQuality } from "../services/weatherService.js";
import { executeTool } from "../services/toolRegistry.js";
import {
  generateSpeech,
  getAudioBuffer,
  fetchAudioStream,
} from "../services/ttsService.js";
import { recordJarvisEvent } from "../services/adminPortalJarvisService.js";

export async function sendMessage(req, res, next) {
  const startedAt = Date.now();
  let observedLanguage = req.body?.context?.preferredLanguage || "en";
  let observedRole = req.auth?.role;
  try {
    const { message, context = {} } = req.body;
    if (!message || typeof message !== "string") {
      return res
        .status(400)
        .json({ message: "A valid message string is required." });
    }

    const auth = req.auth;
    const userDoc = req.user;
    observedRole = auth?.role;
    observedLanguage =
      context.preferredLanguage || context.language || observedLanguage;

    let conv = await (AssistantConversation as any).findOne({
      userId: auth.id,
      userRole: auth.role,
    });
    if (!conv) {
      conv = new AssistantConversation({
        userId: auth.id,
        userRole: auth.role,
      });
    }

    const fullContext = {
      ...context,
      pendingContext: conv.pendingContext || {},
      recentHistory: (conv.history || []).slice(-6),
    };

    const response = await generateAssistantResponse({
      message,
      context: fullContext,
      auth,
      userDoc,
    });

    conv.addMessage({ role: "user", content: message, timestamp: new Date() });
    conv.addMessage({
      role: "assistant",
      content: response.reply,
      action: response.action,
      timestamp: new Date(),
    });

    const preferredLanguage =
      response.nextPendingContext?.preferredLanguage ||
      conv.pendingContext?.preferredLanguage ||
      context.preferredLanguage;

    if (response.nextPendingContext !== undefined) {
      conv.pendingContext = { ...response.nextPendingContext };
    } else if (response.action?.requiresConfirmation) {
      conv.pendingContext = {
        ...(conv.pendingContext || {}),
        awaitingConfirmation: response.action,
      };
    } else if (
      response.action?.type === "search_jobs" &&
      response.action?.data?.jobs?.length
    ) {
      conv.pendingContext = {
        ...(conv.pendingContext || {}),
        lastJobs: response.action.data.jobs,
        awaitingConfirmation: undefined,
      };
    } else if (conv.pendingContext && Object.keys(conv.pendingContext).length) {
      const preserved = { ...conv.pendingContext };
      delete preserved.awaitingConfirmation;
      conv.pendingContext = preserved;
    } else {
      conv.pendingContext = {};
    }

    if (preferredLanguage) {
      conv.pendingContext.preferredLanguage = preferredLanguage;
    }

    conv.markModified("pendingContext");

    observedLanguage =
      preferredLanguage || conv.preferredLanguage || observedLanguage;

    await conv
      .save()
      .catch((err) =>
        console.warn("Failed to persist assistant conversation:", err.message),
      );

    // Privacy-safe telemetry: metadata only, never the message or reply text.
    recordJarvisEvent({
      language: observedLanguage,
      userRole: observedRole,
      inputMode: context.inputMode || req.body?.inputMode,
      intent: response.action?.type || response.executedTool || "conversation",
      success: !response.error,
      responseTimeMs: Date.now() - startedAt,
      errorCode: response.error ? "assistant_error" : "",
    });

    return res.json(response);
  } catch (err) {
    recordJarvisEvent({
      language: observedLanguage,
      userRole: observedRole,
      inputMode: req.body?.context?.inputMode || req.body?.inputMode,
      intent: "error",
      success: false,
      responseTimeMs: Date.now() - startedAt,
      errorCode: String(err?.code || err?.name || "server_error").slice(0, 80),
    });
    return next(err);
  }
}

export async function getGreeting(req, res, next) {
  try {
    const { latitude, longitude, timezoneOffset } = req.query;
    const greeting = await generatePersonalizedGreeting(req.auth, req.user, {
      latitude: latitude ? Number(latitude) : undefined,
      longitude: longitude ? Number(longitude) : undefined,
      timezoneOffset: timezoneOffset ? Number(timezoneOffset) : undefined,
    });
    return res.json(greeting);
  } catch (err) {
    return next(err);
  }
}

export async function getBriefing(req, res, next) {
  try {
    const { latitude, longitude } = req.query;
    const briefing = await generateDailyBriefing(req.auth, {
      latitude: latitude ? Number(latitude) : undefined,
      longitude: longitude ? Number(longitude) : undefined,
    });
    return res.json(briefing);
  } catch (err) {
    return next(err);
  }
}

export async function getWeather(req, res, next) {
  try {
    const { latitude, longitude, cityName } = req.query;
    const weather = await getWeatherAndAirQuality({
      latitude: latitude ? Number(latitude) : undefined,
      longitude: longitude ? Number(longitude) : undefined,
      cityName,
    });
    return res.json(weather);
  } catch (err) {
    return next(err);
  }
}

export async function executeAction(req, res, next) {
  try {
    const { action, toolName, params, payload, details } = req.body;
    const targetTool = toolName || action;
    const targetParams = params || payload || details || {};

    if (!targetTool) {
      return res.status(400).json({ message: "Action / toolName is required" });
    }

    const result = await executeTool(targetTool, targetParams, req.auth, {
      isConfirmed: true,
    });
    const conv = await (AssistantConversation as any).findOne({
      userId: req.auth.id,
      userRole: req.auth.role,
    });
    if (conv && conv.pendingContext) {
      const updatedCtx = { ...conv.pendingContext };
      delete updatedCtx.awaitingConfirmation;
      if (targetTool === "decide_application" && targetParams.applicationId) {
        if (updatedCtx.selectedApplicant?.applicationId === targetParams.applicationId) {
          updatedCtx.selectedApplicant = {
            ...updatedCtx.selectedApplicant,
            status: targetParams.decision || result?.status || updatedCtx.selectedApplicant.status,
          };
        }
        if (Array.isArray(updatedCtx.lastApplicants)) {
          updatedCtx.lastApplicants = updatedCtx.lastApplicants.map((a) =>
            a.applicationId === targetParams.applicationId
              ? { ...a, status: targetParams.decision || result?.status || a.status }
              : a,
          );
        }
      }
      conv.pendingContext = updatedCtx;
      conv.markModified("pendingContext");
      await conv.save();
    }
    return res.json({ success: true, result });
  } catch (err) {
    return next(err);
  }
}

export async function getPreferences(req, res, next) {
  try {
    const conv = await (AssistantConversation as any).findOne({
      userId: req.auth.id,
      userRole: req.auth.role,
    }).lean();
    return res.json({
      voiceSettings: conv?.voiceSettings || {
        enabled: true,
        autoSpeakGreeting: false,
        voiceName: "",
        speechRate: 1.0,
      },
      preferredLanguage: conv?.preferredLanguage || "en",
      preferredName: conv?.preferredName || "",
    });
  } catch (err) {
    return next(err);
  }
}

export async function updatePreferences(req, res, next) {
  try {
    const { voiceSettings, preferredLanguage, preferredName } = req.body;
    let conv = await (AssistantConversation as any).findOne({
      userId: req.auth.id,
      userRole: req.auth.role,
    });
    if (!conv) {
      conv = new AssistantConversation({
        userId: req.auth.id,
        userRole: req.auth.role,
      });
    }

    if (voiceSettings) {
      conv.voiceSettings = {
        ...conv.voiceSettings.toObject(),
        ...voiceSettings,
      };
    }
    if (preferredLanguage) {
      conv.preferredLanguage = preferredLanguage;
    }
    if (preferredName !== undefined) {
      conv.preferredName = preferredName;
    }

    await conv.save();
    return res.json({
      success: true,
      voiceSettings: conv.voiceSettings,
      preferredLanguage: conv.preferredLanguage,
      preferredName: conv.preferredName,
    });
  } catch (err) {
    return next(err);
  }
}

export async function clearHistory(req, res, next) {
  try {
    await (AssistantConversation as any).findOneAndUpdate(
      { userId: req.auth.id, userRole: req.auth.role },
      { $set: { history: [], pendingContext: {} } },
    );
    return res.json({
      success: true,
      message: "Conversation history cleared.",
    });
  } catch (err) {
    return next(err);
  }
}

export async function textToSpeech(req, res, next) {
  try {
    const { text, language = "en", voiceId } = req.body;
    if (!text || typeof text !== "string" || !text.trim()) {
      return res
        .status(400)
        .json({ message: "Text is required to generate speech." });
    }

    const result = await generateSpeech(({
      text,
      language,
      voiceId,
    } as any));

    return res.json(result);
  } catch (err) {
    return next(err);
  }
}

export async function streamAudio(req, res, next) {
  try {
    const { id, url } = req.query;
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");

    if (id) {
      const buffer = getAudioBuffer(id);
      if (buffer) {
        res.setHeader("Content-Type", "audio/mpeg");
        res.setHeader("Content-Length", buffer.length);
        res.setHeader("Cache-Control", "public, max-age=86400");
        return res.send(buffer);
      }
      return res
        .status(404)
        .json({ message: "Audio clip not found or expired." });
    }

    if (url) {
      const remoteRes = await fetchAudioStream(url);
      if (!remoteRes.ok) {
        return res.status(remoteRes.status).send("Failed to stream audio");
      }

      res.setHeader(
        "Content-Type",
        remoteRes.headers.get("content-type") || "audio/mpeg",
      );
      res.setHeader("Cache-Control", "public, max-age=86400");
      const arrayBuffer = await remoteRes.arrayBuffer();
      return res.send(Buffer.from(arrayBuffer));
    }

    return res.status(400).json({ message: "Audio id or url is required." });
  } catch (err) {
    return next(err);
  }
}

export function createAssistantHandlers({
  getRegistry,
  getProvider,
  tokens,
  configured = () => true,
}) {
  const assertOwner = (req, p) => {
    if (p.sub !== req.auth.id || p.role !== req.auth.role) {
      const err: any = new Error("This confirmation belongs to a different account");
      err.status = 403;
      throw err;
    }
  };

  const readToken = (body) => {
    const raw = body?.token;
    if (typeof raw !== "string" || !raw || raw.length > 4000) {
      const err: any = new Error("Invalid confirmation");
      err.status = 400;
      throw err;
    }
    try {
      return tokens.verify(raw);
    } catch (e) {
      const err: any = new Error(
        e?.name === "TokenExpiredError"
          ? "This confirmation has expired. Please ask me again."
          : "Invalid confirmation",
      );
      err.status = 410;
      throw err;
    }
  };

  return {
    status(req, res) {
      res.json({ available: configured() });
    },

    async message(req, res) {
      try {
        const { validateAssistantMessage } =
          await import("../validators/assistantValidators.js");
        const { runAgent } =
          await import("../services/assistant/agentOrchestrator.js");
        if (!configured())
          return res.status(503).json({
            message: "The assistant is not available right now.",
            code: "AI_UNAVAILABLE",
          });
        const input = validateAssistantMessage(req.body);
        const out = await runAgent({
          provider: await getProvider(),
          registry: await getRegistry(),
          ctx: {
            auth: req.auth,
            user: req.user,
            displayName:
              req.auth.role === "employer"
                ? req.user?.companyName
                : req.user?.name,
          },
          history: input.history,
          message: input.message,
          context: input.context,
        });
        const pending = out.pendingActions.map(({ tool, args, card }) => {
          const { token, expiresAt } = tokens.sign({
            sub: req.auth.id,
            role: req.auth.role,
            tool,
            args,
            card,
          });
          return { token, expiresAt, ...card };
        });
        res.json({
          reply: out.reply,
          actions: out.clientActions,
          shown: out.shown,
          pending,
        });
      } catch (err) {
        res.status(err.status || 500).json({ message: err.message });
      }
    },

    async confirm(req, res) {
      try {
        const payload = readToken(req.body);
        assertOwner(req, payload);
        if (!tokens.consume(payload)) {
          return res
            .status(409)
            .json({ message: "This action was already handled" });
        }
        const reg = await getRegistry();
        const result = await reg.commit(
          { auth: req.auth, user: req.user },
          payload.tool,
          payload.args,
        );
        if (!result.ok)
          return res.status(409).json({ ok: false, message: result.error });
        res.json({
          ok: true,
          message: result.message,
          ...(result.affects && { affects: result.affects }),
        });
      } catch (err) {
        res.status(err.status || 500).json({ message: err.message });
      }
    },

    async cancel(req, res) {
      try {
        const payload = readToken(req.body);
        assertOwner(req, payload);
        tokens.consume(payload);
        res.json({ ok: true });
      } catch (err) {
        res.status(err.status || 500).json({ message: err.message });
      }
    },
  };
}
