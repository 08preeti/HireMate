import { getActiveJobCategories } from "./platformSettings.js";

// Collects the trade and daily wage before a job is offered for confirmation, so neither is guessed.

const CANCEL = /(^|\s)(cancel|stop|no|nahi|nahin|nako|rehne do|chhod do|exit|रद्द|नको|नाही|नहीं)($|\s)/i;

const ASK = {
  category: {
    en: "What kind of worker do you need? (e.g. Painter, Electrician, Plumber, Driver or Helper)",
    hi: "आपको किस काम के लिए कामगार चाहिए? (जैसे: पेंटर, इलेक्ट्रीशियन, प्लंबर, ड्राइवर या हेल्पर)",
    mr: "आपल्याला कोणत्या कामासाठी कामगार हवा आहे? (उदा: पेंटर, इलेक्ट्रीशियन, प्लंबर, ड्रायव्हर किंवा हेल्पर)",
  },
  wage: {
    en: "What daily wage will you pay for the {category}? (e.g. 900)",
    hi: "{category} के लिए रोज़ की मज़दूरी कितनी होगी? (जैसे: 900)",
    mr: "{category} साठी रोजची मजुरी किती असेल? (उदा: 900)",
  },
  cancelled: {
    en: "Okay, I have cancelled the job post. Nothing was published.",
    hi: "ठीक है, जॉब पोस्ट रद्द कर दी है। कुछ भी प्रकाशित नहीं हुआ।",
    mr: "ठीक आहे, जॉब पोस्ट रद्द केली आहे. काहीही प्रकाशित झालेले नाही.",
  },
};

async function findCategory(lower, tradePatterns) {
  let names = [];
  try {
    names = (await getActiveJobCategories()).map((c) => c.name).filter((n) => n !== "Other");
  } catch {
    // Without the Admin list, the built-in trade words below still work.
  }
  const words = ` ${lower.replace(/[.,!?]/g, " ")} `;
  const exact = names
    .filter((n) => words.includes(` ${n.toLowerCase()} `) || words.includes(` ${n.toLowerCase()}s `))
    .sort((a, b) => b.length - a.length)[0];
  if (exact) return exact;
  const trade = tradePatterns.find((t) => t.match.test(lower.replace(/help\s+me/g, "")))?.category;
  return trade && (names.find((n) => n.toLowerCase().includes(trade.toLowerCase())) ?? trade);
}

function findWage(lower, awaitingWage) {
  const match =
    lower.match(/(?:₹|rs\.?|inr|रुपये)\s*(\d{3,5})/) ||
    lower.match(/(\d{3,5})\s*(?:₹|rs\b|रुपये|rupaye|rupees|\/|per day|a day|रोज)/) ||
    lower.match(/(?:\bat|\bwage|\bpay)\s+(\d{3,5})/) ||
    (awaitingWage && lower.match(/\b(\d{3,5})\b/));
  return match ? Number(match[1]) : undefined;
}

function findLocation(lower) {
  const match =
    lower.match(/(?:\bin|\bat|\bnear|\blocation)\s+([a-z\s]{3,20})/) ||
    lower.match(/([a-z]{3,20})\s+(?:mein|में|येथे)/);
  const place = match?.[1].trim();
  return place && !/(rupaye|chahiye|daily|wage|per day)/.test(place) ? place : undefined;
}

/**
 * Returns null when the message is not part of a job post, a question to send back,
 * or { params } once there is enough to ask for confirmation.
 */
export async function jobPostStep({ lower, lang, draft, isPostRequest, userDoc, tradePatterns }) {
  if (!draft && !isPostRequest) return null;
  if (draft && CANCEL.test(lower)) {
    return { reply: ASK.cancelled[draft.lang], nextPendingContext: {} };
  }

  const category = await findCategory(lower, tradePatterns);
  const wage = findWage(lower, draft?.asked === "wage");
  // An unrelated message while a draft is open drops the draft and is handled normally.
  if (!isPostRequest && !category && !wage) return null;

  const count = lower.match(/(\d{1,2})\s*(?:workers?|people|मजूर|कामगार|लोग|painters?|masons?|electricians?|plumbers?|carpenters?|drivers?|helpers?)/);
  const known = isPostRequest ? {} : draft;
  const next = {
    lang: isPostRequest ? lang : draft.lang,
    category: category ?? known.category,
    dailyWage: wage ?? known.dailyWage,
    vacancies: count ? Number(count[1]) : known.vacancies ?? 1,
    location: findLocation(lower) ?? known.location,
  };

  const missing = !next.category ? "category" : !next.dailyWage ? "wage" : null;
  if (missing) {
    return {
      reply: ASK[missing][next.lang].replace("{category}", next.category),
      nextPendingContext: { jobDraft: { ...next, asked: missing }, preferredLanguage: next.lang },
    };
  }

  return {
    lang: next.lang,
    params: {
      jobTitle: `${next.category} required`,
      category: next.category,
      dailyWage: next.dailyWage,
      vacancies: next.vacancies,
      location: next.location ?? userDoc?.location ?? "Nashik",
      shift: "Standard Day Shift (9 AM - 6 PM)",
    },
  };
}
