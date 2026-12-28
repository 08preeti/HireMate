import { env } from "../config/env.js";
import { executeTool } from "./toolRegistry.js";
import { ASSISTANT_TOOLS } from "../constants/assistantTools.js";
import { ROLES } from "../constants/roles.js";
import { jobPostStep } from "./jobPostDraft.js";
import { handleIndicConversationalQuery, INDIC_SYSTEM_PROMPT } from "./indicConversationalEngine.js";
import { normalizeConversationalInput } from "./nluNormalizer.js";
import {
  KNOWN_LOCATIONS,
  extractLocationFilter,
  resolveOrdinalIndex,
  hasPronounReference,
  parseSalaryQuery,
  formatJobSearchReply,
  formatHighestSalaryReply,
  formatJobDetailsReply,
  formatAreaDemandReply,
  formatTradeDemandReply,
  formatSalaryRangeForLocationReply,
  formatBestOptionReply,
  formatSingleApplicationReply,
  formatApplicantDetailsReply,
} from "./jarvisContextHelpers.js";


const TRADE_PATTERNS = [
  { match: /(scaffolder|scaffold|मचान|स्कैफोल्डर)/i, category: "Scaffolder" },
  { match: /(waterproof|water\s*proof|वाटरप्रूफ)/i, category: "Waterproofing" },
  { match: /(paint|color|रंगाई|रंगकाम|पेंटर|रंगारी)/i, category: "Painter" },
  { match: /(mason|brick|mistri|राजमिस्त्री|गवंडी|बांधकाम)/i, category: "Mason" },
  { match: /(carpent|wood|बढ़ई|सुतार|फर्निचर)/i, category: "Carpenter" },
  { match: /(plumb|pipe|नल|प्लंबर|नळ)/i, category: "Plumber" },
  { match: /(electri|wiring|wireman|बिजली|इलेक्ट्रीशियन|वायरिंग)/i, category: "Electrician" },
  { match: /(clean|sweep|झाड़ू|सफाई|स्वच्छता)/i, category: "Cleaner" },
  { match: /(weld|वेल्डर|वेल्डिंग)/i, category: "Welder" },
  { match: /(driver|driving|ड्राइवर)/i, category: "Driver" },
  { match: /(cook|chef|रसोइया|स्वयंपाकी)/i, category: "Cook" },
  { match: /(garden|mali|माली)/i, category: "Gardener" },
  { match: /(tile|tiling|marble|granite|टाइल)/i, category: "Tile Fitter" },
  { match: /(door|window|खिड़की|दरवाजा|दरवाज़ा)/i, category: null },
  { match: /(mechanic|technician|मैकेनिक|\b(?<!door\s)(?<!window\s)(?<!tile\s)(?<!pipe\s)fitter\b|फिटर)/i, category: "Mechanic" },
  { match: /(barbender|sariya|centering|shuttering|सेंटरिंग)/i, category: "Barbender" },
  { match: /(security|guard|watchman|चौकीदार|गार्ड)/i, category: "Security Guard" },
  { match: /(help|labor|labour|मजदूर|मजूर|हमाल|हेल्पर)/i, category: "Helper" },
];

const HINT_STOP_WORDS = new Set([
  "i", "me", "my", "mine", "you", "your", "we", "our", "the", "a", "an", "is", "am", "are",
  "was", "were", "be", "been", "being", "have", "has", "had", "do", "does", "did", "will",
  "would", "can", "could", "should", "for", "of", "in", "on", "at", "to", "from", "with",
  "about", "any", "all", "new", "latest", "recent", "near", "nearby", "please", "pls",
  "show", "check", "find", "search", "get", "tell", "give", "list", "open", "see", "view",
  "job", "jobs", "work", "works", "kaam", "kam", "naukri", "opening", "openings", "vacancy",
  "vacancies", "application", "applications", "applied", "apply", "offer", "offers", "status",
  "confirm", "confirmed", "accept", "accepted", "approve", "approved", "select", "selected",
  "decline", "declined", "reject", "rejected", "cancel", "cancelled", "withdraw", "withdrawn",
  "rating", "ratings", "review", "reviews", "star", "stars", "feedback", "score",
  "mera", "meri", "mere", "muze", "mujhe", "hum", "hume", "hamein", "aap", "tum",
  "mala", "majha", "majhi", "majhe", "maze", "maza", "mazi", "mazya", "majhya", "tumhi",
  "ki", "ke", "ka", "ko", "se", "me", "mein", "par", "pe", "liye", "la", "cha", "chi", "che",
  "chya", "sathi", "hua", "hui", "hue", "zala", "zhala", "zali", "zhali", "zale", "zhale",
  "kya", "kay", "kaay", "nahi", "nahin", "na", "nako", "hai", "hain", "ahe", "aahe", "hoga", "hogi",
  "kitne", "kitna", "kitni", "kiti", "mile", "mila", "mili", "milale", "milali", "milega",
  "bhetel", "bhetla", "bhetli", "milel", "dakhva", "dakhav", "dakhwa", "dikhao", "dekho",
  "batao", "bataiye", "bataye", "sang", "sanga", "karo", "kardo", "kar", "do", "chahiye",
  "hava", "hawa", "havay", "pahije", "navin", "naya", "nayi", "naye", "nave", "arj", "arja",
  "aavedan", "or", "not", "whether", "got", "received", "many", "much", "how", "what", "which",
  "active", "completed", "pending", "history", "details", "detail", "info", "information",
  "paas", "pas", "pass", "nazdeek", "najdik", "jawad", "javal", "javalchya", "jawal",
  "closest", "around", "here", "yaha", "yahan", "idhar", "ithe", "koi", "bhi", "kuch",
  "sab", "saare", "sare", "sabhi", "aur", "ya", "ek", "karna", "karne", "karaycha",
  "karayche", "karaychi", "lagel", "milega", "milegi", "available", "dikha", "bata",
  "paise", "wala", "wali", "wale", "liya", "hai", "hain",
  "replay", "reply", "response", "jawab", "kab", "tak", "ayega", "aayega",
  "aaya", "aaye", "owner", "employer", "thekedar", "malik", "process",
  "agge", "aage", "agla", "step", "steps", "next", "baad", "keliye",
  "du", "doon", "dunga", "time", "der", "kitni", "confirm",
  "samay", "lagega", "diya", "aaya", "mila", "pehle", "pehli", "pahli",
  "doosri", "dusri", "teesri", "wali", "wale", "uska", "uski", "uske", "usko",
  "iska", "iski", "iske", "isko", "latest", "submitted", "submit", "contact",
  "update", "hui", "area", "demand", "sirf", "only", "abhi", "ab", "dono",
  "sabse", "zyada", "jyada", "salary", "wage", "rupaye", "compare", "location",
  "best", "option", "achha", "accha", "wahan", "vahan", "isse", "agar", "toh",
  "to", "kiski", "kiska", "kaun", "kaunse", "kaunsi", "kaunsa", "kahan", "bhi",
  "applicant", "applicants", "candidate", "candidates", "posted", "inactive",
  "total", "first", "second", "third", "one", "that", "this", "it", "high",
  "more", "most", "higher", "highest", "low", "lowest", "less", "part", "full",
  "today", "aaj", "kal", "there", "here", "other", "another", "aisa", "aisi",
  "available", "complete", "mein", "please", "tell", "say", "check", "dega",
  "responded", "replied", "how", "long", "take", "which", "where", "when",
  "kaise", "karu", "karun", "maine", "kis", "rha", "raha", "mze", "complete",
  "aur", "check", "h",
  "ch", "che", "cha", "chi", "chya", "sanga", "kase", "kasa", "kashi",
  "karayche", "karaycha", "karaychi", "saglyat", "jast", "konta", "konte",
  "konti", "ahe", "aahe", "mala", "aayega", "ayega", "rahega", "hoga",
]);

const KNOWN_LOC_LOWER = new Set(KNOWN_LOCATIONS.map((l) => l.toLowerCase()));

function matchJobFromList(jobs, hint) {
  if (!Array.isArray(jobs) || !jobs.length || !hint) return null;
  const cleanHint = String(hint).toLowerCase().trim();
  const tokens = cleanHint.split(/[\s,]+/).filter((t) => t.length > 1);
  let best = null;
  let bestScore = 0;
  for (const job of jobs) {
    const hay = `${job.title || job.jobTitle || ""} ${job.category || ""} ${job.location || ""}`.toLowerCase();
    let score = hay.includes(cleanHint) ? 100 : 0;
    for (const tok of tokens) {
      if (hay.includes(tok)) score += 1;
    }
    if (score > bestScore) {
      bestScore = score;
      best = job;
    }
  }
  return bestScore > 0 ? best : null;
}

function extractTradesMentioned(text) {
  const lower = String(text || "").toLowerCase();
  const found = [];
  for (const t of TRADE_PATTERNS) {
    if (t.category && t.match.test(lower)) {
      if (!found.includes(t.category)) found.push(t.category);
    }
  }
  if (/door\s*(?:&|and)?\s*window\s*fitter/i.test(lower) && !found.includes("Door & Window Fitter")) {
    found.push("Door & Window Fitter");
  }
  return found;
}

function extractJobHint(text) {
  const norm = normalizeConversationalInput(text || "");
  const lower = norm.toLowerCase();
  if (/door\s*(?:&|and)?\s*window\s*(?:fitter)?/i.test(lower)) {
    return "door window fitter";
  }
  const tokens = lower
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter(
      (w) =>
        w.length > 1 &&
        !HINT_STOP_WORDS.has(w) &&
        !KNOWN_LOC_LOWER.has(w) &&
        !/^\d+$/.test(w),
    );
  if (tokens.length) {
    return tokens.slice(0, 4).join(" ");
  }
  for (const t of TRADE_PATTERNS) {
    if (t.category && t.match.test(lower)) return t.category.toLowerCase();
  }
  return undefined;
}

function detectLanguage(text, preferredLang = "en") {
  if (
    /आहे|नाही|नको|कसे|दाखवा|करा|काम|सकाळ|दुपार|माझे|माझा|माझी|हवे|पाहिजे|गवंडी|सुतार|रंगारी|नवीन|कशी|चालेल|हो|झाला|झाली|किती|मिळाले|मिळाली|सांगा|मदत|तुमचे|आमचे|\b(ahe|aahe|kasa|kase|kashi|bhetel|bhetla|bhetli|milel|dada|bhau|kahi|kuthe|kothe|rojandari|chalel|nakki|majha|majhi|majhe|maze|maza|mazi|mazya|majhya|mala|hava|hawa|havay|pahije|nako|karaycha|karayche|karaychi|dakhva|dakhav|dakhwa|navin|arja|arj|sang|sanga|shodha|zala|zhala|zali|zhali|zale|zhale|milale|milali|milala|kiti|kuthlya|tumhala|amhala|amhi|kaay|kay|koni|kothun|purna|madat|pudhe|pudhil|kadhi|kel|saglyat|jast|konta|kontya|konti|konte|yeil|milel|bhagat)\b/i.test(text)
  ) {
    return "mr";
  }

  if (
    /है|हैं|नहीं|कैसे|कैसी|दिखाओ|करो|मुझे|मेरा|मेरी|मेरे|चाहिए|मौसम|नमस्ते|काम|बताओ|कितने|कितना|मिला|मिले|मिली|हुआ|हुई|कहाँ|कब|क्या|कौन|\b(hai|hain|nahi|nahin|kaise|kaisi|kesi|kasi|kese|kesa|dikhao|karo|kardo|chahiye|majoori|dihadi|thekedaar|thekedar|bhaiya|kushal|shukriya|muze|mujhe|hume|hamein|mera|meri|mere|kitna|kitne|kitni|mile|mila|mili|hua|hui|hue|batao|bataye|bataiye|btaiye|kaha|kahan|kab|kyun|kyu|kaun|kaunse|kaunsi|kaunsa|kya|karna|kare|hoon|hu|hoga|hogi|milega|milegi|paas|naukri|kaam|paisa|paise|konsa|konsi|ke\s+liye|keliye|ki\s+nahi|ka\s+kya|aage|agge|agla|ayega|aayega|tak|jawab|thik|theek|haal|chaal|kar\s+du|kar\s+doon|baad|zyada|jyada|samay|lagega|sirf|pehle|pehli|doosri|dusri|uska|uski|usko|iska|iski|isko|wahan|vahan|dono|kiski|sabse|rupaye|wali|wale|diya|liya|kiya|wala|puch|raha|rahi|rahe|mausam|barish|baarish)\b/i.test(text)
  ) {
    return "hi";
  }

  if (/\b(show|find|search|weather|job|jobs|my|applications|who|what|where|how|help|cancel|stop|yes|no|rating|ratings|review|profile|status|confirm|confirmed)\b/i.test(text) && !preferredLang) {
    return "en";
  }
  return preferredLang || "en";
}

function isQuestionOrStatusCheck(lower) {
  return (
    /(hua\s*ki\s*nahi|hui\s*ki\s*nahi|hua\s*kya|hui\s*kya|zala\s*ka|zhala\s*ka|zali\s*ka|zhali\s*ka|hai\s*kya|ahe\s*ka|aahe\s*ka|kya\s*hua|kay\s*zhala|kay\s*zala|or\s*not|whether|status|kitne|kitna|kitni|kiti|kaun\s*sa|konsi|show|check|list|dakhva|dakhav|dakhwa|dikhao|batao|bataiye|bataye|sang|sanga|\b(is|was|has|have|did)\s+(my|the|any)\b|confirm\s+hua|confirm\s+hui|confirm\s+zala|confirm\s+zhala|accept\s+hua|accept\s+hui|accept\s+zala|accept\s+zhala|approve\s+hua|select\s+hua|select\s+hui)/i.test(lower)
  );
}

function describeAppStatus(status, lang) {
  const table = {
    pending: {
      en: "pending employer review",
      hi: "नियोक्ता की समीक्षा (pending) में है",
      mr: "नियोक्त्याच्या पुनरावलोकनाखाली (pending) आहे",
    },
    accepted: {
      en: "accepted by the employer — waiting for your confirmation",
      hi: "नियोक्ता द्वारा स्वीकार (accepted) की गई है — आपकी पुष्टि का इंतज़ार है",
      mr: "नियोक्त्याने स्वीकारली (accepted) आहे — तुमच्या पुष्टीची प्रतीक्षा आहे",
    },
    confirmed: {
      en: "confirmed",
      hi: "कन्फर्म हो चुकी है",
      mr: "कन्फर्म झाली आहे",
    },
    on_the_way: {
      en: "confirmed (on the way)",
      hi: "कन्फर्म है (आप रास्ते में हैं)",
      mr: "कन्फर्म आहे (तुम्ही मार्गावर आहात)",
    },
    arrived: {
      en: "confirmed (arrived at site)",
      hi: "कन्फर्म है (साइट पर पहुँच चुके हैं)",
      mr: "कन्फर्म आहे (साइटवर पोहोचला आहात)",
    },
    completed: {
      en: "completed",
      hi: "पूरी हो चुकी है (completed)",
      mr: "पूर्ण झाली आहे (completed)",
    },
    declined: {
      en: "declined by the employer",
      hi: "नियोक्ता द्वारा अस्वीकार (declined) की गई है",
      mr: "नियोक्त्याने नाकारली (declined) आहे",
    },
    rejected: {
      en: "declined by you",
      hi: "आपने ऑफर अस्वीकार किया है",
      mr: "तुम्ही ऑफर नाकारली आहे",
    },
    withdrawn: {
      en: "withdrawn",
      hi: "वापस ली गई (withdrawn) है",
      mr: "मागे घेतली (withdrawn) आहे",
    },
    cancelled: {
      en: "cancelled",
      hi: "रद्द (cancelled) हो चुकी है",
      mr: "रद्द (cancelled) झाली आहे",
    },
  };
  return table[status]?.[lang] || table[status]?.en || status;
}

function formatApplicationsReply({ toolResult, toolParams, lang, intentHint }) {
  const apps = toolResult.applications || [];
  const matched = toolResult.matchedApplications || [];
  const hint = toolParams.jobHint;

  if (intentHint === "completed") {
    const completed = apps.filter((a) => a.isCompleted || a.status === "completed");
    if (!completed.length) {
      if (lang === "hi") return "आपका अभी तक कोई काम पूरा (completed) नहीं हुआ है।";
      if (lang === "mr") return "तुमचे अजून कोणतेही काम पूर्ण (completed) झालेले नाही.";
      return "You don't have any completed jobs recorded yet.";
    }
    const names = completed.slice(0, 4).map((a) => a.jobTitle).join(", ");
    if (lang === "hi") return `आपने अब तक ${completed.length} काम पूरे किए हैं: ${names}।`;
    if (lang === "mr") return `तुम्ही आतापर्यंत ${completed.length} कामे पूर्ण केली आहेत: ${names}.`;
    return `You have completed ${completed.length} job(s) so far: ${names}.`;
  }

  if (intentHint === "active_work") {
    const active = apps.filter((a) => ["confirmed", "on_the_way", "arrived"].includes(a.status));
    if (!active.length) {
      if (lang === "hi") return "अभी आपका कोई सक्रिय (confirmed/ongoing) काम चालू नहीं है।";
      if (lang === "mr") return "सध्या तुमचे कोणतेही सक्रिय (confirmed) काम सुरू नाही.";
      return "You don't have any active confirmed work right now.";
    }
    const names = active.slice(0, 3).map((a) => `${a.jobTitle} (${a.status})`).join(", ");
    if (lang === "hi") return `आपके पास ${active.length} सक्रिय काम हैं: ${names}।`;
    if (lang === "mr") return `तुमच्याकडे ${active.length} सक्रिय कामे आहेत: ${names}.`;
    return `You have ${active.length} active work item(s): ${names}.`;
  }

  if (intentHint === "offers") {
    const offers = apps.filter((a) => a.status === "accepted");
    if (!offers.length) {
      if (lang === "hi") return "अभी आपके पास पुष्टि के लिए कोई नया जॉब ऑफर नहीं है।";
      if (lang === "mr") return "सध्या तुमच्याकडे पुष्टीसाठी कोणतीही नवीन जॉब ऑफर नाही.";
      return "You don't have any pending job offers waiting for your confirmation right now.";
    }
    const names = offers.slice(0, 3).map((o) => o.jobTitle).join(", ");
    if (lang === "hi") return `आपके पास ${offers.length} जॉब ऑफर कन्फर्म करने के लिए तैयार हैं: ${names}। आप इन्हें स्वीकार या अस्वीकार कर सकते हैं।`;
    if (lang === "mr") return `तुमच्याकडे ${offers.length} जॉब ऑफर कन्फर्म करण्यासाठी उपलब्ध आहेत: ${names}. तुम्ही त्या स्वीकारू किंवा नाकारू शकता.`;
    return `You have ${offers.length} job offer(s) waiting for your confirmation: ${names}.`;
  }

  if (hint) {
    if (!matched.length) {
      if (!apps.length) {
        if (lang === "hi") return `मुझे '${hint}' के लिए आपका कोई आवेदन नहीं मिला, और अभी आपके पास कोई सक्रिय आवेदन नहीं है।`;
        if (lang === "mr") return `मला '${hint}' साठी तुमचा कोणताही अर्ज सापडला नाही आणि सध्या तुमचे कोणतेही अर्ज नाहीत.`;
        return `I couldn't find an application for '${hint}', and you currently have no submitted applications.`;
      }
      const existing = apps.slice(0, 3).map((a) => `${a.jobTitle} (${a.status})`).join(", ");
      if (lang === "hi") return `मुझे '${hint}' काम के लिए आपका कोई आवेदन नहीं मिला। आपके मौजूदा आवेदन हैं: ${existing}।`;
      if (lang === "mr") return `मला '${hint}' कामासाठी तुमचा कोणताही अर्ज सापडला नाही. तुमचे सध्याचे अर्ज आहेत: ${existing}.`;
      return `I couldn't find an application for '${hint}'. Your current applications are: ${existing}.`;
    }

    const top = matched[0];
    const statusText = describeAppStatus(top.status, lang);
    const isConfirmedState = ["confirmed", "on_the_way", "arrived", "completed"].includes(top.status);
    if (top.status === "accepted") {
      if (lang === "hi") return `नियोक्ता ने '${top.jobTitle}' के लिए आपका आवेदन स्वीकार कर लिया है और जॉब ऑफर भेजा है! यह अभी आपकी पुष्टि (confirmation) के लिए रुका है।`;
      if (lang === "mr") return `नियोक्त्याने '${top.jobTitle}' साठी तुमचा अर्ज स्वीकारला आहे आणि ऑफर पाठवली आहे! ती सध्या तुमच्या पुष्टीची वाट पाहत आहे.`;
      return `The employer has accepted your application for '${top.jobTitle}' and sent a job offer! It is waiting for your confirmation.`;
    }
    if (isConfirmedState) {
      if (lang === "hi") return `हाँ, '${top.jobTitle}' के लिए आपका आवेदन ${statusText}।`;
      if (lang === "mr") return `होय, '${top.jobTitle}' साठी तुमचा अर्ज ${statusText}.`;
      return `Yes, your application for '${top.jobTitle}' is ${statusText}.`;
    }
    if (lang === "hi") return `नहीं, '${top.jobTitle}' के लिए आपका आवेदन अभी कन्फर्म नहीं हुआ है — यह अभी ${statusText}।`;
    if (lang === "mr") return `नाही, '${top.jobTitle}' साठी तुमचा अर्ज अजून कन्फर्म झालेला नाही — तो सध्या ${statusText}.`;
    return `No, your application for '${top.jobTitle}' is not confirmed yet — it is currently ${statusText}.`;
  }

  if (!apps.length) {
    if (lang === "hi") return "आपने अभी तक किसी काम के लिए आवेदन नहीं किया है। क्या मैं आपके लिए पास के काम खोजूँ?";
    if (lang === "mr") return "तुम्ही अजून कोणत्याही कामासाठी अर्ज केलेला नाही. मी तुमच्यासाठी जवळची कामे शोधू का?";
    return "You haven't applied to any jobs yet. Would you like me to search for jobs near you?";
  }

  const confirmedCount = apps.filter((a) => ["confirmed", "on_the_way", "arrived"].includes(a.status)).length;
  const offerCount = apps.filter((a) => a.status === "accepted").length;
  const pendingCount = apps.filter((a) => a.status === "pending").length;
  const summaryList = apps
    .slice(0, 4)
    .map((a) => `${a.jobTitle} (${a.status})`)
    .join(", ");

  if (lang === "hi") {
    return `आपके पास कुल ${apps.length} आवेदन हैं (${confirmedCount} कन्फर्म, ${offerCount} ऑफर प्रतीक्षारत, ${pendingCount} पेंडिंग): ${summaryList}।`;
  }
  if (lang === "mr") {
    return `तुमचे एकूण ${apps.length} अर्ज आहेत (${confirmedCount} कन्फर्म, ${offerCount} ऑफर प्रतीक्षेत, ${pendingCount} प्रलंबित): ${summaryList}.`;
  }
  return `You have ${apps.length} application(s) (${confirmedCount} confirmed, ${offerCount} offer waiting, ${pendingCount} pending): ${summaryList}.`;
}

function formatRatingsReply({ toolResult, toolParams, lang }) {
  const { overallRating = 0, totalReviews = 0, ratedJobs = [], matchedApplications = [] } = toolResult;
  const hint = toolParams.jobHint;

  if (hint) {
    if (matchedApplications.length > 0) {
      const ratedMatches = matchedApplications.filter((a) => a.rating > 0);
      if (ratedMatches.length > 0) {
        const top = ratedMatches[0];
        const reviewNote = top.review
          ? lang === "hi"
            ? ` टिप्पणी: "${top.review}"।`
            : lang === "mr"
              ? ` अभिप्राय: "${top.review}".`
              : ` Review: "${top.review}".`
          : "";
        if (ratedMatches.length === 1) {
          if (lang === "hi") return `आपको '${top.jobTitle}' काम के लिए ${top.rating}★ (5 में से) रेटिंग मिली है।${reviewNote}`;
          if (lang === "mr") return `तुम्हाला '${top.jobTitle}' कामासाठी ${top.rating}★ (5 पैकी) रेटिंग मिळाली आहे.${reviewNote}`;
          return `You received ${top.rating}★ out of 5 for '${top.jobTitle}'.${reviewNote}`;
        }
        const avg = (ratedMatches.reduce((s, a) => s + a.rating, 0) / ratedMatches.length).toFixed(1);
        if (lang === "hi") return `'${hint}' से जुड़े ${ratedMatches.length} कामों में आपकी औसत रेटिंग ${avg}★ है (नवीनतम '${top.jobTitle}': ${top.rating}★)।`;
        if (lang === "mr") return `'${hint}' शी संबंधित ${ratedMatches.length} कामांमध्ये तुमची सरासरी रेटिंग ${avg}★ आहे (ताजी '${top.jobTitle}': ${top.rating}★).`;
        return `Across ${ratedMatches.length} '${hint}' jobs, your average rating is ${avg}★ (latest '${top.jobTitle}': ${top.rating}★).`;
      }

      const first = matchedApplications[0];
      const statusText = describeAppStatus(first.status, lang);
      if (lang === "hi") {
        return `'${first.jobTitle}' काम (स्थिति: ${statusText}) पर अभी तक कोई रेटिंग नहीं मिली है। आपकी कुल प्रोफ़ाइल रेटिंग ${overallRating}★ (${totalReviews} रिव्यू) है।`;
      }
      if (lang === "mr") {
        return `'${first.jobTitle}' कामावर (स्थिती: ${statusText}) अजून कोणतीही रेटिंग मिळालेली नाही. तुमची एकूण प्रोफाइल रेटिंग ${overallRating}★ (${totalReviews} रिव्ह्यू) आहे.`;
      }
      return `There is no rating yet for '${first.jobTitle}' (status: ${statusText}). Your overall profile rating is ${overallRating}★ across ${totalReviews} review(s).`;
    }

    if (totalReviews > 0) {
      if (lang === "hi") return `मुझे '${hint}' काम का कोई रेटेड रिकॉर्ड नहीं मिला, लेकिन आपकी कुल रेटिंग ${overallRating}★ (${totalReviews} रिव्यू) है।`;
      if (lang === "mr") return `मला '${hint}' कामाचा रेटिंग रेकॉर्ड सापडला नाही, पण तुमची एकूण रेटिंग ${overallRating}★ (${totalReviews} रिव्ह्यू) आहे.`;
      return `I couldn't find a rated job matching '${hint}', though your overall rating is ${overallRating}★ across ${totalReviews} review(s).`;
    }
    if (lang === "hi") return `मुझे '${hint}' काम का कोई रेटेड रिकॉर्ड नहीं मिला, और अभी तक आपकी प्रोफ़ाइल पर कोई रेटिंग दर्ज नहीं हुई है।`;
    if (lang === "mr") return `मला '${hint}' कामाचा कोणताही रेटिंग रेकॉर्ड सापडला नाही आणि सध्या तुमच्या प्रोफाइलवर कोणतीही रेटिंग नाही.`;
    return `I couldn't find any ratings for '${hint}', and you don't have any ratings recorded yet.`;
  }

  if (totalReviews === 0) {
    if (lang === "hi") return "अभी तक आपको किसी काम पर रेटिंग नहीं मिली है। काम पूरा होने के बाद नियोक्ता आपको रेटिंग दे सकते हैं।";
    if (lang === "mr") return "तुम्हाला अजून कोणत्याही कामावर रेटिंग मिळालेली नाही. काम पूर्ण झाल्यावर नियोक्ता तुम्हाला रेटिंग देऊ शकतात.";
    return "You haven't received any ratings yet. Ratings are added after completed jobs are reviewed.";
  }

  const recentText = ratedJobs
    .slice(0, 3)
    .map((r) => `${r.jobTitle}: ${r.rating}★`)
    .join(", ");
  if (lang === "hi") return `आपकी कुल रेटिंग ${overallRating}★ है (${totalReviews} रिव्यू)। हाल की रेटिंग्स: ${recentText}।`;
  if (lang === "mr") return `तुमची एकूण रेटिंग ${overallRating}★ आहे (${totalReviews} रिव्ह्यू). अलीकडील रेटिंग्ज: ${recentText}.`;
  return `Your overall rating is ${overallRating}★ across ${totalReviews} review(s). Recent ratings: ${recentText}.`;
}

function formatProfileReply({ toolResult, lower, lang, role }) {
  const p = toolResult.profile;
  if (!p) {
    return lang === "hi"
      ? "माफ़ कीजिए, प्रोफ़ाइल जानकारी उपलब्ध नहीं है।"
      : lang === "mr"
        ? "माफ करा, प्रोफाइल माहिती उपलब्ध नाही."
        : "Sorry, profile details are not available right now.";
  }

  if (/(verif|aadhaar|aadhar|kyc|सत्याप|पडताळणी)/i.test(lower)) {
    const isVerified = !!p.verified || p.verificationStatus === "approved";
    if (lang === "hi") {
      return isVerified
        ? `हाँ ${p.name}, आपका खाता सत्यापित (verified) है।`
        : `आपका खाता अभी सत्यापन स्थिति '${p.verificationStatus || "pending"}' में है।`;
    }
    if (lang === "mr") {
      return isVerified
        ? `होय ${p.name}, तुमचे खाते सत्यापित (verified) आहे.`
        : `तुमच्या खात्याची पडताळणी स्थिती सध्या '${p.verificationStatus || "pending"}' आहे.`;
    }
    return isVerified
      ? `Yes ${p.name}, your account is verified.`
      : `Your account verification status is currently '${p.verificationStatus || "pending"}'.`;
  }

  if (role === ROLES.WORKER) {
    const skillsStr = Array.isArray(p.skills)
      ? p.skills.join(", ") || "Not set"
      : p.skills || "Not set";
    const expStr = p.experienceYears ? `${p.experienceYears} years` : p.experience || "Not set";
    if (lang === "hi") {
      return `${p.name} — आपकी प्रोफ़ाइल: हुनर (${skillsStr}), स्थान (${p.location}), अनुभव (${expStr}), रेटिंग (${p.rating || 0}★, ${p.totalReviews || 0} रिव्यू), सत्यापन (${p.verified ? "सत्यापित" : p.verificationStatus || "पेंडिंग"})।`;
    }
    if (lang === "mr") {
      return `${p.name} — तुमची प्रोफाइल: कौशल्ये (${skillsStr}), ठिकाण (${p.location}), अनुभव (${expStr}), रेटिंग (${p.rating || 0}★, ${p.totalReviews || 0} रिव्ह्यू), पडताळणी (${p.verified ? "सत्यापित" : p.verificationStatus || "प्रलंबित"}).`;
    }
    return `Here is your profile, ${p.name}: Skills (${skillsStr}), Location (${p.location}), Experience (${expStr}), Rating (${p.rating || 0}★ from ${p.totalReviews || 0} reviews), Verification (${p.verified ? "Verified" : p.verificationStatus || "pending"}).`;
  }

  if (lang === "hi") {
    return `${p.name} (${p.companyName || "नियोक्ता"}) — स्थान: ${p.location || "सेट नहीं"}, सत्यापन: ${p.verified ? "सत्यापित" : p.verificationStatus || "पेंडिंग"}।`;
  }
  if (lang === "mr") {
    return `${p.name} (${p.companyName || "नियोक्ता"}) — ठिकाण: ${p.location || "सेट नाही"}, पडताळणी: ${p.verified ? "सत्यापित" : p.verificationStatus || "प्रलंबित"}.`;
  }
  return `Here is your employer profile, ${p.name}${p.companyName ? ` (${p.companyName})` : ""}: Location (${p.location || "Not set"}), Verification (${p.verified ? "Verified" : p.verificationStatus || "pending"}).`;
}

export async function processWithIntelligentAgent({
  message,
  context = {},
  auth,
  userDoc,
  executeToolFn = executeTool,
}: any) {
  const role = auth?.role || "worker";
  const rawText = message.trim();

  const cleanText = rawText.replace(/^[.,!?;:'"“”\s]+|[.,!?;:'"“”\s]+$/g, "").trim();
  const normalizedText = normalizeConversationalInput(cleanText || rawText);
  const lower = normalizedText.toLowerCase();
  const text = cleanText || rawText;

  const pendingContext = context.pendingContext || {};
  const preferredLang = context.preferredLanguage || pendingContext.preferredLanguage;
  let lang = detectLanguage(normalizedText, preferredLang);
  const nextPrefLang = pendingContext.preferredLanguage;

  const withContext = (patch: any = {}, { keepConfirmation = false } = {}) => {
    const merged = {
      ...pendingContext,
      ...patch,
      preferredLanguage: patch.preferredLanguage ?? nextPrefLang,
    };
    if (!keepConfirmation) delete merged.awaitingConfirmation;
    delete merged.awaitingField;
    delete merged.awaitingAction;
    return merged;
  };

  if (/^(marathi|in marathi|speak in marathi|marathi me(?:in)?\s*(?:bolo|batao|samjhao|sanga)|marathit\s*(?:bola|sanga)|मराठी|मराठीत बोला|मराठीत सांगा)$/i.test(lower.trim())) {
    if (/(batao|sanga|samjhao|explain|सांगा)/i.test(lower) && pendingContext.lastPlatformHelpTopic) {
      const helpRes = await executeToolFn("get_platform_help", { topic: pendingContext.lastPlatformHelpTopic, lang: "mr" }, auth);
      return {
        reply: helpRes.guidance,
        executedTool: "get_platform_help",
        action: { type: "get_platform_help", data: helpRes },
        nextPendingContext: { ...pendingContext, preferredLanguage: "mr", lastPlatformHelpTopic: pendingContext.lastPlatformHelpTopic },
      };
    }
    return {
      reply: "नक्की, आतापासून मी तुमच्याशी मराठीत बोलेन. मी आपल्याला कशी मदत करू?",
      nextPendingContext: { ...pendingContext, preferredLanguage: "mr" },
      suggestedQueries: ["माझ्या जवळचे काम दाखवा", "आजचे हवामान", "माझे अर्ज", "दैनिक सारांश"],
    };
  }
  if (/^(hindi|in hindi|speak in hindi|hindi me(?:in)?\s*(?:bolo|batao|samjhao)|mujhse hindi me baat karo|मुझसे हिंदी में बात करो|हिंदी)$/i.test(lower.trim())) {
    if (/(batao|samjhao|explain)/i.test(lower) && pendingContext.lastPlatformHelpTopic) {
      const helpRes = await executeToolFn("get_platform_help", { topic: pendingContext.lastPlatformHelpTopic, lang: "hi" }, auth);
      return {
        reply: helpRes.guidance,
        executedTool: "get_platform_help",
        action: { type: "get_platform_help", data: helpRes },
        nextPendingContext: { ...pendingContext, preferredLanguage: "hi", lastPlatformHelpTopic: pendingContext.lastPlatformHelpTopic },
      };
    }
    return {
      reply: "ज़रूर, अब मैं आपसे हिंदी में बात करूँगा। बताइए, मैं आपकी क्या मदद कर सकता हूँ?",
      nextPendingContext: { ...pendingContext, preferredLanguage: "hi" },
      suggestedQueries: ["पास में काम दिखाओ", "आज का मौसम", "मेरे आवेदन", "डेली ब्रीफिंग"],
    };
  }
  if (/^(english|in english|speak in english|talk in english|english me(?:in)?\s*(?:bolo|batao|explain))$/i.test(lower.trim())) {
    if (/(batao|explain)/i.test(lower) && pendingContext.lastPlatformHelpTopic) {
      const helpRes = await executeToolFn("get_platform_help", { topic: pendingContext.lastPlatformHelpTopic, lang: "en" }, auth);
      return {
        reply: helpRes.guidance,
        executedTool: "get_platform_help",
        action: { type: "get_platform_help", data: helpRes },
        nextPendingContext: { ...pendingContext, preferredLanguage: "en", lastPlatformHelpTopic: pendingContext.lastPlatformHelpTopic },
      };
    }
    return {
      reply: "Sure! I will speak with you in English from now on. How can I help you?",
      nextPendingContext: { ...pendingContext, preferredLanguage: "en" },
      suggestedQueries: ["Show jobs near me", "What is the weather today?", "Check my applications", "Give me my daily briefing"],
    };
  }

  let toolName = null;
  let toolParams: any = {};
  let isConfirmedExecution = false;
  let intentHint = null;

  const isEscapeIntent =
    /^(cancel|stop|rehne do|chhod do|nahi|no|exit|back|रद्द|थांब|नाही|don't|dont|don't proceed|dont proceed|skip|mat karo)$/i.test(lower.trim()) ||
    /(my applications|applied jobs|application status|आवेदन|माझे अर्ज|accept hui kya|confirm hua)/i.test(lower) ||
    /(rating|ratings|review|reviews|रेटिंग)/i.test(lower) ||
    /^(find|search|show|get|look for).*(job|kaam|kam|work|naukri)/i.test(lower) ||
    /^(weather|forecast|rain|air quality|aqi|temperature|मौसम|हवामान)/i.test(lower) ||
    /^(briefing|summary|overview|updates|morning update|ब्रीफिंग)/i.test(lower);

  let jobPost = null;
  if (role === ROLES.EMPLOYER && !pendingContext.awaitingConfirmation) {
    const isPostRequest =
      !/(my\s+jobs|my\s+postings|active\s+jobs|inactive\s+jobs|posted\s+jobs|postings|total\s+jobs|applicants?|candidates?|applications?|pending|accepted|declined|rejected|details?|profile|accept|reject|status)/i.test(lower) &&
      (/(post|create|hire|need|require|worker chahiye|कामगार हवेत).*(job|worker|painter|mason|carpenter|plumber|electrician|driver|helper)/i.test(lower) ||
        /(painter|mason|carpenter|plumber|electrician|driver|cleaner|worker|मजूर|कामगार).*(chahiye|need|require|pahije|हवेत|पाहिजे|ki jarurat|post|hire)/i.test(lower) ||
        /(post\s*job|job\s*post|नया काम|नवीन काम)/i.test(lower));
    jobPost = await jobPostStep({
      lower, lang, isPostRequest, userDoc,
      draft: pendingContext.jobDraft,
      tradePatterns: TRADE_PATTERNS,
    });
    if (jobPost?.reply) return jobPost;
  }

  if (jobPost) {
    toolName = "create_job_post";
    toolParams = jobPost.params;
    lang = jobPost.lang;
  }

  else if (role === ROLES.WORKER && pendingContext.awaitingField && !isEscapeIntent) {
    const field = pendingContext.awaitingField;
    let newValue = null;

    if (field === "experienceYears") {
      const numMatch = lower.match(/\d+/) || lower.match(/\b(one|two|three|four|five|six|seven|eight|nine|ten|ek|do|teen|char|paanch)\b/i);
      const wordMap = { one: 1, ek: 1, two: 2, do: 2, three: 3, teen: 3, four: 4, char: 4, five: 5, paanch: 5 };
      if (numMatch) {
        newValue = Number(numMatch[0]) || wordMap[numMatch[0].toLowerCase()] || 2;
        toolName = "update_profile";
        toolParams = { field, newValue };
      } else {
        return {
          reply: lang === "hi"
            ? "कृपया बताएं कि आपके पास कितने साल का अनुभव है? (जैसे: 2 साल या 3 साल)।"
            : "Please tell me the number of years of experience you have, for example: '2 years' or '3 years'.",
          nextPendingContext: { awaitingField: "experienceYears", awaitingAction: "update_profile" },
          suggestedQueries: ["1 year", "2 years", "3 years", "5 years"],
        };
      }
    } else if (field === "skills") {
      for (const t of TRADE_PATTERNS) {
        if (t.match.test(lower)) {
          newValue = t.category;
          break;
        }
      }

      if (!newValue && text.length >= 3 && text.length <= 30 && !/(application|status|weather|briefing|job)/i.test(lower)) {
        newValue = text.replace(/[.,!?;:]/g, "").trim();
      }

      if (newValue) {
        toolName = "update_profile";
        toolParams = { field, newValue };
      } else {
        return {
          reply: lang === "hi"
            ? "कृपया बताएं कि आप कौन सा हुनर जोड़ना चाहते हैं? (जैसे: इलेक्ट्रीशियन, पेंटर, प्लंबर, कारपेंटर, या राजमिस्त्री)।"
            : "Please tell me which skill or trade you would like to set (e.g. Electrician, Painter, Plumber, Mason, Carpenter).",
          nextPendingContext: { awaitingField: "skills", awaitingAction: "update_profile" },
          suggestedQueries: ["Electrician", "Painter", "Plumber", "Mason", "Carpenter"],
        };
      }
    } else if (field === "name") {
      const cleanedName = text.replace(/^(my name is|make it|set to|mera naam|naam)?\s*/i, "").replace(/[.,!?;:]/g, "").trim();
      if (cleanedName.length >= 2) {
        toolName = "update_profile";
        toolParams = { field, newValue: cleanedName };
      } else {
        return {
          reply: lang === "hi"
            ? "कृपया अपना पूरा नाम बताएं जो आप प्रोफ़ाइल में रखना चाहते हैं।"
            : "Please tell me the full name you would like to set in your profile.",
          nextPendingContext: { awaitingField: "name", awaitingAction: "update_profile" },
        };
      }
    } else if (field === "location") {
      const cleanedLoc = text.replace(/^(location|city|in|to|set to|mera shahar)?\s*/i, "").replace(/[.,!?;:]/g, "").trim();
      if (cleanedLoc.length >= 3) {
        toolName = "update_profile";
        toolParams = { field, newValue: cleanedLoc };
      } else {
        return {
          reply: "Which city or location would you like to set in your profile? (e.g. Nashik, Pune, Mumbai).",
          nextPendingContext: { awaitingField: "location", awaitingAction: "update_profile" },
          suggestedQueries: ["Nashik", "Pune", "Mumbai"],
        };
      }
    }
  }


  else if (
    pendingContext.awaitingConfirmation &&
    (
      /(^|\s)(cancel|stop|don't|dont|rehne do|chhod do|nahi|nahin|na|nako|no|nope|nah|रद्द|नाही|नको|नहीं|मत करो|छोड़ दो|back|exit|skip)($|\s)/i.test(lower) ||
      (/^(?:reject|decline)$/i.test(lower.trim()) && pendingContext.awaitingConfirmation.details?.decision !== "declined")
    )
  ) {
    const pendingAction = pendingContext.awaitingConfirmation;
    const actionTitle = pendingAction.action === "create_job_post" && lang !== "en"
      ? (lang === "mr" ? "जॉब पोस्ट" : "जॉब पोस्ट करना")
      : pendingAction.title || pendingAction.summary || "action";
    return {
      reply: lang === "hi"
        ? `ठीक है, यह कार्रवाई (${actionTitle}) रद्द कर दी गई है। कोई बदलाव नहीं किया गया।`
        : lang === "mr"
        ? `ठीक आहे, ही कृती (${actionTitle}) रद्द करण्यात आली आहे. कोणताही बदल केलेला नाही.`
        : `Understood. The action (${actionTitle}) has been cancelled and no changes were made.`,
      action: { type: "cancel_confirmation" },
      nextPendingContext: { preferredLanguage: pendingContext.preferredLanguage },
      suggestedQueries: role === ROLES.WORKER
        ? (lang === "mr" ? ["माझ्या जवळचे काम दाखवा", "माझे अर्ज", "दैनिक सारांश"] : lang === "hi" ? ["पास में काम दिखाओ", "मेरे आवेदन", "डेली ब्रीफिंग"] : ["Show jobs near me", "My applications", "Daily briefing"])
        : (lang === "mr" ? ["नवीन काम टाका", "माझी कामे", "दैनिक सारांश"] : lang === "hi" ? ["नया काम पोस्ट करें", "मेरे काम", "डेली ब्रीफिंग"] : ["Show my active jobs", "Post a job", "Daily briefing"]),
    };
  }


  else if (
    pendingContext.awaitingConfirmation &&
    /^(?:kya\s+|should\s+i\s+|can\s+i\s+|do\s+i\s+|मी\s+)?(?:confirm|apply|submit|proceed|kar\s*(?:du|doon|u)|करू)\b.*$/i.test(lower) &&
    /(?:^kya\b|^should\b|^can\b|^do\b|kar\s*du\b|kar\s*doon\b|करू\s*का|\?)/i.test(lower)
  ) {
    const pendingAction = pendingContext.awaitingConfirmation;
    return {
      reply: lang === "mr"
        ? `होय, पुढे जाण्यासाठी कृपया खालील 'Confirm' बटण दाबा किंवा 'हो कन्फर्म करा' असे सांगा.`
        : lang === "hi"
        ? `हाँ, आगे बढ़ने के लिए कृपया नीचे दिए गए 'Confirm' बटन पर क्लिक करें, या 'हाँ कन्फर्म कर दो' बोलें।`
        : `Yes, please tap the 'Confirm' button below to proceed, or say 'Yes confirm'.`,
      nextPendingContext: {
        awaitingConfirmation: pendingAction,
        preferredLanguage: pendingContext.preferredLanguage,
      },
      suggestedQueries:
        lang === "mr"
          ? ["हो कन्फर्म करा", "रद्द करा"]
          : lang === "hi"
            ? ["हाँ कन्फर्म कर दो", "रद्द करो"]
            : ["Yes confirm", "Cancel"],
    };
  }

  else if (
    /^(yes|yeah|yep|haan|ha|sure|ok|okay|kar do|kardo|dikhao|dekho|check karo|bilkul|yes please|ha dikhao|haan dikhao|confirm|proceed|ho|ho chalel|chalel|thik ahe|thik aahe|theek hai|sahi hai|barobar|nakki)$/i.test(lower) ||
    (pendingContext.awaitingConfirmation &&
      /^(?:haan|ha|yes|ok|okay|please|pls|ho)?[,\s]*(?:confirm|proceed|submit|apply|bhej|accept|hire|reject|decline)\s*(?:kar\s*do|kardo|karo|kara|kar|do|it|him|her|please)?$/i.test(lower))
  ) {
    if (pendingContext.awaitingConfirmation) {
      const pending = pendingContext.awaitingConfirmation;
      toolName = pending.action;
      toolParams = pending.details?.payload || pending.details || {};
      isConfirmedExecution = true;
    } else {

      const recent = context.recentHistory || [];
      const lastAssistant = [...recent].reverse().find((m) => m.role === "assistant");
      const lastContent = (lastAssistant?.content || "").toLowerCase();

      if (role === ROLES.WORKER) {
        const isGenericHelp =
          /i am here to assist you|how can i assist you|मैं आपकी मदद के लिए तैयार हूँ|मैं आपकी क्या मदद कर सकता हूँ|मी आपल्या मदतीसाठी सज्ज आहे|मी आपल्याला कशी मदत करू/i.test(
            lastContent,
          );
        if (!isGenericHelp && (lastContent.includes("application") || lastContent.includes("status"))) {
          toolName = "get_my_applications";
        } else if (!isGenericHelp && (lastContent.includes("job") || lastContent.includes("काम") || lastContent.includes("बोलेन"))) {
          toolName = "search_jobs";
        } else {
          return {
            reply: lang === "mr"
              ? "छान! मी आपल्याला कशी मदत करू? आपण 'जवळचे काम दाखवा' किंवा 'आजचे हवामान' विचारू शकता."
              : lang === "hi"
              ? "बढ़िया! बताइए मैं आपकी क्या मदद करूँ? आप 'काम दिखाओ' या 'आज का मौसम' पूछ सकते हैं।"
              : "Great! How can I assist you? You can ask to 'Show jobs near me' or 'Check my applications'.",
            nextPendingContext: { preferredLanguage: pendingContext.preferredLanguage },
            suggestedQueries: lang === "mr"
              ? ["माझ्या जवळचे काम दाखवा", "आजचे हवामान", "माझे अर्ज", "दैनिक सारांश"]
              : lang === "hi"
              ? ["पास में काम दिखाओ", "आज का मौसम", "मेरे आवेदन", "डेली ब्रीफिंग"]
              : ["Show jobs near me", "What is the weather today?", "Check my applications", "Give me my daily briefing"],
          };
        }
      } else if (role === ROLES.EMPLOYER) {
        if (lastContent.includes("application") || lastContent.includes("candidate")) {
          toolName = "get_job_applicants";
        } else {
          toolName = "get_my_jobs";
        }
      }
    }
  }


  else if (/(rating|ratings|review|reviews|stars?|feedback|score|रेटिंग|रिव्यू|स्टार|गुण)/i.test(lower)) {
    toolName = "get_my_ratings";
    toolParams = { jobHint: extractJobHint(text) };
  }

  else if (
    role === ROLES.WORKER &&
    (
      /(?:agge|aage|agla|next|further|pudhil|pudhe|application|apply|arj|aavedan)\s*(?:ka|ki|ke|cha|chi|che|ch|chya)?\s*(?:process|step|steps|procedure|payrya)/i.test(lower) ||
      /(?:process|steps?|procedure)\s*(?:kya\s*(?:hai|hoga|hota)|batao|bataiye|sanga|samjhao|explain|kay\s*ahe|ahe|aahe|hai)/i.test(lower)
    )
  ) {
    toolName = "get_platform_help";
    toolParams = { topic: "next_process", lang };
  }

  else if (
    role === ROLES.WORKER &&
    /(?:agar\s+(?:response|reply|jawab)\s+nahi|if\s+(?:no|there\s+is\s+no)\s+(?:response|reply)|response\s+nahi\s+aaya)/i.test(lower)
  ) {
    const targetApp = pendingContext.selectedApplication || pendingContext.lastApplications?.[0] || null;
    if (targetApp) {
      return {
        reply: formatSingleApplicationReply({ app: targetApp, intent: "no_response_next_step", lang }),
        nextPendingContext: withContext({ selectedApplication: targetApp, topic: "applications" }),
      };
    }
    toolName = "get_platform_help";
    toolParams = { topic: "reply_timeline", lang };
  }

  else if (
    role === ROLES.WORKER &&
    (
      /(?:(?:reply|response|jawab|revert)\s*(?:kab|kab\s*tak|kitna|kitni|how\s*long|when|aayega|milega|aata|dega)|(?:kab\s*tak|kitna\s+(?:samay|time)|kitni\s+der|how\s*long|when\s*will).*(?:reply|response|jawab|owner|employer|application|lagega|take)|^(?:kitna\s+(?:samay|time)\s+lagega|how\s+long\s+will\s+it\s+take|kab\s+tak\s+(?:response|reply)\s+(?:aayega|milega))|owner\s+(?:se|ka|ki|ke)?.*(?:response|reply)\s*(?:kab|kab\s*tak))/i.test(lower) ||
      ((pendingContext.topic === "applications" || !!pendingContext.selectedApplication) &&
        /^(?:kab\s*tak|kitna\s+(?:samay|time)|kitni\s+der|kadhi)\s*(?:aayega|milega|lagega|yeil|milel|hoga)?$/i.test(lower.trim()))
    )
  ) {
    const hint = extractJobHint(text);
    const hasAppCtx =
      !!hint ||
      !!pendingContext.selectedApplication ||
      pendingContext.topic === "applications";
    if (!hasAppCtx) {
      toolName = "get_platform_help";
      toolParams = { topic: "reply_timeline", lang };
    } else {
      const appRes = await executeToolFn("get_my_applications", { jobHint: hint }, auth);
      const apps = appRes?.applications || [];
      const matched = appRes?.matchedApplications || [];
      let targetApp = matched[0] || null;
      if (!targetApp && pendingContext.selectedApplication) {
        targetApp = apps.find((a) => a.id === pendingContext.selectedApplication.id) || pendingContext.selectedApplication;
      }
      if (!targetApp && apps.length === 1) targetApp = apps[0];
      if (!targetApp) {
        const pendingApps = apps.filter((a) => a.status === "pending");
        if (pendingApps.length === 1) targetApp = pendingApps[0];
      }
      if (targetApp) {
        return {
          reply: formatSingleApplicationReply({ app: targetApp, intent: "response_time", lang }),
          action: { type: "get_my_applications", route: "/my-applications", data: appRes },
          executedTool: "get_my_applications",
          nextPendingContext: withContext({
            selectedApplication: targetApp,
            lastApplications: apps,
            topic: "applications",
          }),
        };
      }
      toolName = "get_platform_help";
      toolParams = { topic: "reply_timeline", lang };
    }
  }

  else if (
    role === ROLES.WORKER &&
    (/(?:(?:owner|employer|malik|thekedar).*(?:reply|replied|response|responded|jawab|contact|update|diya|mila|aaya)|(?:has\s+the\s+employer|did\s+the\s+employer).*(?:reply|replied|respond|responded|contact)|kya\s+application\s+update\s+hui|employer\s+ne\s+mujhe\s+contact|(?:application|applications)\s+(?:ka|ke|ki)\s+(?:response|reply))/i.test(lower)) &&
    !/(kab\s*tak|when\s+will|how\s+long)/i.test(lower)
  ) {
    const hint = extractJobHint(text);
    const appRes = await executeToolFn("get_my_applications", { jobHint: hint }, auth);
    const apps = appRes?.applications || [];
    const matched = appRes?.matchedApplications || [];
    let targetApp = matched[0] || null;
    if (!targetApp && pendingContext.selectedApplication) {
      targetApp = apps.find((a) => a.id === pendingContext.selectedApplication.id) || pendingContext.selectedApplication;
    }
    if (!targetApp && apps.length === 1) targetApp = apps[0];
    if (!targetApp) {
      const pendingApps = apps.filter((a) => a.status === "pending");
      if (pendingApps.length === 1) targetApp = pendingApps[0];
    }
    if (!apps.length) {
      return {
        reply: lang === "hi"
          ? "आपने अभी तक किसी काम के लिए आवेदन नहीं किया है, इसलिए कोई नियोक्ता प्रतिक्रिया उपलब्ध नहीं है।"
          : "You haven't submitted any applications yet, so there is no employer response to check.",
        executedTool: "get_my_applications",
        nextPendingContext: withContext({ lastApplications: [], topic: "applications" }),
      };
    }
    if (!targetApp && apps.length > 1) {
      const titles = apps.slice(0, 3).map((a) => a.jobTitle).join(", ");
      return {
        reply: lang === "hi"
          ? `आप किस आवेदन पर नियोक्ता का जवाब देखना चाहते हैं? आपके आवेदन हैं: ${titles}।`
          : `Which application would you like to check the employer response for? Your applications: ${titles}.`,
        executedTool: "get_my_applications",
        nextPendingContext: withContext({ lastApplications: apps, topic: "applications" }),
        suggestedQueries: apps.slice(0, 3).map((a) => a.jobTitle),
      };
    }
    return {
      reply: formatSingleApplicationReply({ app: targetApp, intent: "employer_response", lang }),
      action: { type: "get_my_applications", route: "/my-applications", data: appRes },
      executedTool: "get_my_applications",
      nextPendingContext: withContext({
        selectedApplication: targetApp,
        lastApplications: apps,
        topic: "applications",
      }),
    };
  }

  else if (
    role === ROLES.WORKER &&
    /(?:kab\s+(?:submit|apply)\s+ki|when\s+did\s+i\s+apply|applied\s+date|submission\s+date)/i.test(lower)
  ) {
    const hint = extractJobHint(text);
    const appRes = await executeToolFn("get_my_applications", { jobHint: hint }, auth);
    const apps = appRes?.applications || [];
    const targetApp =
      appRes?.matchedApplications?.[0] ||
      (pendingContext.selectedApplication && apps.find((a) => a.id === pendingContext.selectedApplication.id)) ||
      (apps.length === 1 ? apps[0] : null);
    if (targetApp) {
      return {
        reply: formatSingleApplicationReply({ app: targetApp, intent: "submitted_date", lang }),
        action: { type: "get_my_applications", route: "/my-applications", data: appRes },
        executedTool: "get_my_applications",
        nextPendingContext: withContext({ selectedApplication: targetApp, lastApplications: apps, topic: "applications" }),
      };
    }
    if (apps.length > 1) {
      const titles = apps.slice(0, 3).map((a) => `${a.jobTitle} (${a.appliedAt ? new Date(a.appliedAt).toISOString().split("T")[0] : a.status})`).join("; ");
      return {
        reply: lang === "hi"
          ? `आपके आवेदन सबमिट तिथियाँ: ${titles}।`
          : `Here are your submitted applications: ${titles}.`,
        executedTool: "get_my_applications",
        nextPendingContext: withContext({ lastApplications: apps, topic: "applications" }),
      };
    }
  }

  else if (
    role === ROLES.WORKER &&
    /(?:kis\s+kis\s+(?:job|kaam).*apply|maine.*apply\s+kiya|what\s+jobs?\s+have\s+i\s+applied)/i.test(lower)
  ) {
    toolName = "get_my_applications";
  }

  else if (
    role === ROLES.WORKER &&
    (
      /(?:how\s+(?:can|to|do)\s+i\s+apply|(?:apply|application|arj)\s+(?:kaise|kase|kasa|kashi)\s+(?:kar|karaych|kare))/i.test(lower) ||
      (/(apply|आवेदन|अर्ज\s*कर|form\s*bhar)/i.test(lower) &&
        !isQuestionOrStatusCheck(lower) &&
        !/(cancel|withdraw|reject|decline|already|रद्द|वापस|मागे)/i.test(lower)) ||
      (pendingContext.topic !== "applications" &&
        pendingContext.lastJobs?.length &&
        /(पहला|दूसरा|तीसरा|first|second|third|1st|2nd|3rd)/i.test(lower))
    )
  ) {
    const isHowToApply = /(?:how\s+(?:can|to|do)\s+i\s+apply|(?:apply|application|arj)\s+(?:kaise|kase|kasa|kashi)\s+(?:kar|karaych|kare))/i.test(lower);
    const jobs = pendingContext.lastJobs || [];
    const hasOrdinal = /(पहला|दूसरा|तीसरा|first|second|third|1st|2nd|3rd)/i.test(lower);
    const hint = extractJobHint(text);
    const hasPronoun = hasPronounReference(lower);

    if (hasOrdinal && jobs.length) {
      let chosenJob = jobs[0];
      if (/(second|2nd|दूसरा)/i.test(lower) && jobs.length > 1) {
        chosenJob = jobs[1];
      } else if (/(third|3rd|तीसरा)/i.test(lower) && jobs.length > 2) {
        chosenJob = jobs[2];
      }
      toolName = "apply_for_job";
      toolParams = { jobId: chosenJob.id || chosenJob._id };
    } else if (hasPronoun && !hint && pendingContext.selectedJob) {
      toolName = "apply_for_job";
      toolParams = { jobId: pendingContext.selectedJob.id || pendingContext.selectedJob._id };
      intentHint = isHowToApply ? "how_to_apply" : null;
    } else if (hint) {
      let matchedJob = matchJobFromList(jobs, hint);
      if (!matchedJob) {
        try {
          const searchRes = await executeToolFn("search_jobs", { query: hint }, auth);
          matchedJob = matchJobFromList(searchRes?.jobs || [], hint) || searchRes?.jobs?.[0] || null;
        } catch {
          matchedJob = null;
        }
      }
      if (matchedJob) {
        toolName = "apply_for_job";
        toolParams = { jobId: matchedJob.id || matchedJob._id };
        intentHint = isHowToApply ? "how_to_apply" : null;
      } else {
        return {
          reply:
            lang === "hi"
              ? `मुझे '${hint}' के लिए अभी कोई सक्रिय काम नहीं मिला। क्या मैं आपके लिए सभी सक्रिय काम दिखाऊँ?`
              : lang === "mr"
                ? `मला '${hint}' साठी सध्या कोणतेही सक्रिय काम सापडले नाही. मी तुमच्यासाठी सर्व सक्रिय कामे दाखवू का?`
                : `I couldn't find an active '${hint}' job right now. Would you like me to show all available jobs?`,
          nextPendingContext: withContext({}),
          suggestedQueries:
            lang === "hi"
              ? ["काम दिखाओ", "पास में काम दिखाओ"]
              : lang === "mr"
                ? ["कामे दाखवा", "माझ्या जवळचे काम दाखवा"]
                : ["Show jobs near me", "Show all jobs"],
        };
      }
    } else if (isHowToApply && !hasPronoun && pendingContext.topic !== "jobs") {
      toolName = "get_platform_help";
      toolParams = { topic: "apply", lang };
    } else if (pendingContext.selectedJob) {
      toolName = "apply_for_job";
      toolParams = { jobId: pendingContext.selectedJob.id || pendingContext.selectedJob._id };
      intentHint = isHowToApply ? "how_to_apply" : null;
    } else if (jobs.length === 1) {
      toolName = "apply_for_job";
      toolParams = { jobId: jobs[0].id || jobs[0]._id };
      intentHint = isHowToApply ? "how_to_apply" : null;
    } else if (isHowToApply) {
      toolName = "get_platform_help";
      toolParams = { topic: "apply", lang };
    } else {
      let activeJobs = jobs;
      if (!activeJobs.length) {
        try {
          const searchRes = await executeToolFn("search_jobs", {}, auth);
          activeJobs = searchRes?.jobs || [];
        } catch {
          activeJobs = [];
        }
      }
      if (!activeJobs.length) {
        return {
          reply:
            lang === "hi"
              ? "फिलहाल आवेदन करने के लिए कोई सक्रिय काम उपलब्ध नहीं है।"
              : lang === "mr"
                ? "सध्या अर्ज करण्यासाठी कोणतेही सक्रिय काम उपलब्ध नाही."
                : "There are no active jobs available to apply for right now.",
        };
      }
      const list = activeJobs
        .slice(0, 3)
        .map((j, i) => `${i + 1}) ${j.title}${j.dailyWage ? ` (₹${j.dailyWage})` : ""}`)
        .join(", ");
      return {
        reply:
          lang === "hi"
            ? `आप किस काम के लिए आवेदन करना चाहते हैं? उपलब्ध काम: ${list}। काम का नाम या 'पहला' / 'दूसरा' बोलें।`
            : lang === "mr"
              ? `तुम्हाला कोणत्या कामासाठी अर्ज करायचा आहे? उपलब्ध कामे: ${list}. कामाचे नाव किंवा 'पहिला' / 'दुसरा' सांगा.`
              : `Which job would you like to apply for? Available jobs: ${list}. Say the job name or 'first' / 'second'.`,
        action: { type: "search_jobs", data: { count: activeJobs.length, jobs: activeJobs } },
        nextPendingContext: {
          lastJobs: activeJobs,
          preferredLanguage: pendingContext.preferredLanguage,
        },
        suggestedQueries: activeJobs.slice(0, 3).map((j) => `Apply for ${j.title}`),
      };
    }
  }


  else if (
    role === ROLES.WORKER &&
    /(accept|except|confirm|approve|agree|decline|reject|refuse|cancel|withdraw|स्वीकार|नाकार|मंजूर|रद्द|वापस|मागे)/i.test(lower) &&
    /(job|offer|work|application|काम|नौकरी|ऑफर|अर्ज|आवेदन)/i.test(lower) &&
    !isQuestionOrStatusCheck(lower)
  ) {
    const declining = /(decline|reject|refuse|cancel|withdraw|नाकार|रद्द|वापस|मागे)/i.test(lower);
    toolName = "respond_to_offer";
    toolParams = {
      response: declining ? "decline" : "accept",
      jobHint: extractJobHint(text),
    };
  }


  else if (
    role === ROLES.WORKER &&
    (
      /(?:(?:dono|both|compare|comparison)\b.*(?:salary|wage|paise|paisa|pay|कम|ज्यादा)|(?:salary|paise|wage).*(?:dono|kiski\s+zyada|zyada\s+kiski|compare))/i.test(lower) &&
      (pendingContext.topic === "demand" || pendingContext.comparedTrades?.length >= 2 || extractTradesMentioned(text).length >= 2)
    )
  ) {
    const mentioned = extractTradesMentioned(text);
    const trades = mentioned.length >= 2 ? mentioned : (pendingContext.comparedTrades || []).slice(-2);
    toolName = "get_job_demand";
    toolParams = { mode: "trade", trades };
    intentHint = "trade_compare";
  }

  else if (
    role === ROLES.WORKER &&
    (
      /(?:demand|मांग|\b(?:kaam|trade)\s+ki\s+demand\b|which\s+trade.*demand|trade.*higher\s+demand|kis\s+kaam\s+ki\s+zyada\s+demand)/i.test(lower) ||
      /(?:saglyat\s+jast\s+(?:kaam|job|jobs)|konta\s+kaam\s+jast|kontya\s+kamala\s+demand|sabse\s+zyada\s+(?:kaam|job)\s+kaunsa)/i.test(lower) ||
      (pendingContext.topic === "demand" &&
        /(?:ka\s+bhi|also|what\s+about|aur\s+)/i.test(lower) &&
        extractTradesMentioned(text).length > 0)
    )
  ) {
    const mentioned = extractTradesMentioned(text);
    const loc = extractLocationFilter(text);
    const prevTrades = Array.isArray(pendingContext.comparedTrades) ? pendingContext.comparedTrades : [];
    const mergedTrades = [...prevTrades];
    for (const tr of mentioned) {
      if (!mergedTrades.includes(tr)) mergedTrades.push(tr);
    }
    toolName = "get_job_demand";
    toolParams = {
      mode: "trade",
      location: loc,
      trades: mentioned.length ? mentioned : undefined,
      _trackedTrades: mergedTrades,
    };
    intentHint = "trade_demand";
  }

  else if (
    role === ROLES.WORKER &&
    /(?:(?:kis|kaunse|kaunsi|kaunsa|which|kuthlya)\s*(?:area|ilake|ilaka|location|jagah|bhagat|thikan).*(?:zyada|jast|more|higher|most|jobs?|kaam|salary|mil)|kahan\s+zyada\s+(?:kaam|jobs?)|kuthe\s+jast\s+(?:kaam|jobs?)|area.*(?:kaam|jobs?)\s+zyada|which\s+area\s+has\s+more\s+jobs|area\s*wise.*demand)/i.test(lower)
  ) {
    const loc = extractLocationFilter(text);
    toolName = "get_job_demand";
    toolParams = { mode: "area", location: loc };
    intentHint = "area_demand";
  }

  else if (
    role === ROLES.WORKER &&
    !/(apply|job|jobs)/i.test(lower) &&
    (
      /(?:my\s+applications?|applied\s+jobs?|application\s+status|applications?|आवेदन|माझे\s+अर्ज|अर्ज|accept\s+hui|accept\s+hua|confirm\s+hua|confirm\s+hui|confirm\s+zala|confirm\s+zhala|approve\s+hua|select\s+hua|maze\s+applications|majhe\s+applications|maze\s+arj|majhe\s+arj|majha\s+arj|arj|arja|mere\s+applications|meri\s+application|mera\s+application|aavedan|kis\s+kis\s+job.*apply|applied\s+to)/i.test(lower) ||
      (/(confirm|accept|approve|select|reject|decline|status|pending).*(hua|hui|hue|zala|zhala|zali|zhali|kya|ki\s+nahi|or\s+not|ka\s+kya)/i.test(lower) &&
        /(job|offer|work|application|kaam|naukri|scaffolder|painter|mason|plumber|electrician|waterproof|carpenter|helper|welder|driver|fitter|gardener)/i.test(lower)) ||
      (resolveOrdinalIndex(lower) !== null &&
        (/\b(?:status|pending|accepted|confirmed|application|applications|arj)\b/i.test(lower) ||
          (pendingContext.topic === "applications" && /(?:wali|wale|wala)/i.test(lower)))) ||
      (hasPronounReference(lower) && /\bstatus\b/i.test(lower))
    )
  ) {
    const ordinal = resolveOrdinalIndex(lower);
    const hasPronoun = hasPronounReference(lower);
    const hint = extractJobHint(text);
    const explicitPluralFilter =
      /\b(pending)\s+applications?\b|\bapplications?\s+pending\b/i.test(lower)
        ? "pending"
        : /\b(accepted|approved)\s+applications?\b/i.test(lower)
          ? "accepted"
          : /\b(rejected|declined)\s+applications?\b/i.test(lower)
            ? "rejected"
            : undefined;

    if (!hint && (ordinal !== null || (hasPronoun && /\bstatus\b/i.test(lower))) && !explicitPluralFilter) {
      const appRes = await executeToolFn("get_my_applications", {}, auth);
      const apps = appRes?.applications || [];
      if (!apps.length) {
        return {
          reply: lang === "hi"
            ? "आपने अभी तक किसी काम के लिए आवेदन नहीं किया है।"
            : "You haven't submitted any job applications yet.",
          executedTool: "get_my_applications",
          nextPendingContext: withContext({ lastApplications: [], topic: "applications" }),
        };
      }
      if (ordinal !== null) {
        const idx = ordinal === "latest" ? 0 : ordinal;
        const target = apps[idx];
        if (!target) {
          return {
            reply: lang === "hi"
              ? `आपके पास केवल ${apps.length} आवेदन हैं।`
              : `You only have ${apps.length} application(s).`,
            executedTool: "get_my_applications",
            nextPendingContext: withContext({ lastApplications: apps, topic: "applications" }),
          };
        }
        return {
          reply: formatSingleApplicationReply({ app: target, intent: "status", lang }),
          action: { type: "get_my_applications", route: "/my-applications", data: appRes },
          executedTool: "get_my_applications",
          nextPendingContext: withContext({
            selectedApplication: target,
            lastApplications: apps,
            topic: "applications",
          }),
        };
      }
      if (pendingContext.selectedApplication) {
        const target = apps.find((a) => a.id === pendingContext.selectedApplication.id) || pendingContext.selectedApplication;
        return {
          reply: formatSingleApplicationReply({ app: target, intent: "status", lang }),
          action: { type: "get_my_applications", route: "/my-applications", data: appRes },
          executedTool: "get_my_applications",
          nextPendingContext: withContext({
            selectedApplication: target,
            lastApplications: apps,
            topic: "applications",
          }),
        };
      }
      if (apps.length === 1) {
        return {
          reply: formatSingleApplicationReply({ app: apps[0], intent: "status", lang }),
          action: { type: "get_my_applications", route: "/my-applications", data: appRes },
          executedTool: "get_my_applications",
          nextPendingContext: withContext({
            selectedApplication: apps[0],
            lastApplications: apps,
            topic: "applications",
          }),
        };
      }
      const listTitles = apps.slice(0, 4).map((a) => a.jobTitle).join(", ");
      return {
        reply: lang === "hi"
          ? `कौनसी एप्लिकेशन का स्टेटस चेक करना है? आपके आवेदन हैं: ${listTitles}।`
          : lang === "mr"
            ? `कोणत्या अर्जाची स्थिती तपासायची आहे? तुमचे अर्ज आहेत: ${listTitles}.`
            : `Which application's status would you like to check? Your applications: ${listTitles}.`,
        executedTool: "get_my_applications",
        nextPendingContext: withContext({ lastApplications: apps, topic: "applications" }),
        suggestedQueries: apps.slice(0, 3).map((a) => `${a.jobTitle} status`),
      };
    }

    toolName = "get_my_applications";
    toolParams = {
      jobHint: hint,
      status: explicitPluralFilter,
    };
  }

  else if (
    role === ROLES.WORKER &&
    (
      /(?:my\s+applications?|applied\s+jobs?|application\s+status|applications?|आवेदन|माझे\s+अर्ज|अर्ज|accept\s+hui|accept\s+hua|confirm\s+hua|confirm\s+hui|confirm\s+zala|confirm\s+zhala|approve\s+hua|select\s+hua|maze\s+applications|majhe\s+applications|maze\s+arj|majhe\s+arj|majha\s+arj|arj|arja|mere\s+applications|meri\s+application|mera\s+application|aavedan)/i.test(lower)
    )
  ) {
    const explicitStatus = /\bpending\b/i.test(lower) && /\bapplications?\b/i.test(lower)
      ? "pending"
      : /\baccepted\b/i.test(lower) && /\bapplications?\b/i.test(lower)
        ? "accepted"
        : /\b(rejected|declined)\b/i.test(lower) && /\bapplications?\b/i.test(lower)
          ? "rejected"
          : undefined;
    toolName = "get_my_applications";
    toolParams = { jobHint: extractJobHint(text), status: explicitStatus };
  }


  else if (
    role === ROLES.WORKER &&
    /(job\s*offers?|received\s+offers?|koi\s+offer|any\s+offer|mere\s+offers?|majhe\s+offers?|ऑफर)/i.test(lower) &&
    !/(open|take me|go to|kholo)/i.test(lower)
  ) {
    toolName = "get_my_applications";
    intentHint = "offers";
  }


  else if (
    role === ROLES.WORKER &&
    /(completed\s+(jobs?|work)|kitne\s+kaam\s+complete|complete\s+kiye|work\s+history|purna\s+kaam|पूर्ण\s+काम)/i.test(lower) &&
    !/(open|take me|go to|kholo)/i.test(lower)
  ) {
    toolName = "get_my_applications";
    intentHint = "completed";
  }


  else if (
    role === ROLES.WORKER &&
    /(active\s+(work|jobs?)|aaj\s+ka\s+kaam|chalu\s+kaam|ongoing\s+(work|jobs?)|आजचा\s+काम)/i.test(lower) &&
    !/(open|take me|go to|kholo|sirf\s+active\s+jobs|dikhao|show\s+active\s+jobs)/i.test(lower)
  ) {
    toolName = "get_my_applications";
    intentHint = "active_work";
  }


  else if (/weather|forecast|rain|air quality|aqi|temperature|mausam|barish|baarish|barsat|मौसम|बारिश|हवामान|पाऊस/i.test(lower)) {
    toolName = "get_weather_and_air_quality";
    toolParams = {
      latitude: context.latitude,
      longitude: context.longitude,
      cityName: context.city,
    };
  }


  else if (/briefing|summary|overview|updates|morning update|आज का अपडेट|ब्रीफिंग|आजचा सारांश/i.test(lower)) {
    toolName = "get_daily_briefing";
    toolParams = {
      latitude: context.latitude,
      longitude: context.longitude,
    };
  }


  else if (
    (
      /(take me to|navigate to|open|go to|chalo|kholo)\s+(my\s+)?(application|applications|jobs?|dashboard|profile|post\s*job|offers?|notifications?|history)/i.test(lower) ||
      /(dashboard|profile|post\s*job|job\s*offers|work\s*history)\s+(kholo|dikhao|page|chalo)/i.test(lower) ||
      /^(show|dikhao)\s+my\s+(applications|jobs|profile|offers)$/i.test(lower.trim())
    ) &&
    !/(pending|accepted|rejected|declined|active|inactive|part[\s-]*time)/i.test(lower)
  ) {
    if (/(application|applications|अर्ज|आवेदन)/i.test(lower)) {
      if (role === ROLES.WORKER) {
        toolName = "get_my_applications";
      } else {
        toolName = "get_job_applicants";
      }
    } else if (/(post\s*job|job\s*post|नया काम|नवीन काम)/i.test(lower) && role === ROLES.EMPLOYER) {
      return {
        reply: lang === "hi"
          ? "बिल्कुल! मैं आपके लिए नया जॉब पोस्ट पेज खोल रहा हूँ।"
          : lang === "mr"
          ? "नक्कीच! मी आपल्यासाठी नवीन नोकरी पोस्ट करण्याचे पान उघडत आहे."
          : "Opening the job post page for you now. Tell me the role, vacancies, wage, and location, or fill the form directly.",
        action: { type: "navigate", route: "/post-job" },
      };
    } else if (role === ROLES.EMPLOYER && /my\s+jobs/i.test(lower)) {
      toolName = "get_my_jobs";
    } else if (/(job|jobs|kaam|काम|नोकऱ्या)/i.test(lower) && !/(post|my\s*jobs)/i.test(lower)) {
      toolName = "search_jobs";
    } else if (/(profile|प्रोफाइल)/i.test(lower)) {
      toolName = "get_my_profile";
    } else if (/(offer|offers|ऑफर)/i.test(lower) && role === ROLES.WORKER) {
      return {
        reply: "Opening your received job offers.",
        action: { type: "navigate", route: "/job-offers" },
      };
    } else if (/(notification|notifications|सूचना)/i.test(lower)) {
      const targetRoute = role === ROLES.WORKER ? "/worker-notifications" : "/employer-notifications";
      return {
        reply: "Opening your notifications page.",
        action: { type: "navigate", route: targetRoute },
      };
    } else if (/(history|completed|इतिहास)/i.test(lower)) {
      const targetRoute = role === ROLES.WORKER ? "/work-history" : "/employer-completed-work";
      return {
        reply: "Opening your work history.",
        action: { type: "navigate", route: targetRoute },
      };
    } else if (/(dashboard|डैशबोर्ड)/i.test(lower)) {
      const targetRoute = role === ROLES.WORKER ? "/worker-dashboard" : "/employer-dashboard";
      return {
        reply: "Taking you back to your main dashboard.",
        action: { type: "navigate", route: targetRoute },
      };
    }
  }


  else if (/navigate|navigation|route|directions|map|location of site|रास्ता|नेविगेशन|पत्ता/i.test(lower) && role === ROLES.WORKER) {
    toolName = "navigate_to_job";
    toolParams = {
      applicationId: context.activeApplicationId || context.applicationId,
    };
  }


  else if (
    role === ROLES.WORKER &&
    !/(area|demand|dono)/i.test(lower) &&
    (
      /(?:sabse\s*(?:zyada|jyada|bada|badhiya)|highest|maximum|max)\s*(?:salary|wage|paise|pay|income)/i.test(lower) ||
      /(?:salary|wage|paise|kis\s*mein).*(?:sabse\s*(?:zyada|jyada)|highest|maximum|kiski)/i.test(lower) ||
      /high\s+salary\s+jobs?/i.test(lower)
    )
  ) {
    const isExplicitSearch = /high\s+salary\s+jobs?/i.test(lower) && !pendingContext.lastJobs?.length;
    if (!isExplicitSearch && pendingContext.lastJobs?.length) {
      const ranked = [...pendingContext.lastJobs].sort(
        (a, b) => Number(b.dailyWage ?? b.salary ?? 0) - Number(a.dailyWage ?? a.salary ?? 0),
      );
      const top = ranked[0];
      return {
        reply: formatHighestSalaryReply({ jobs: pendingContext.lastJobs, lang }),
        action: { type: "search_jobs", data: { count: pendingContext.lastJobs.length, jobs: pendingContext.lastJobs } },
        executedTool: "search_jobs",
        nextPendingContext: withContext({
          lastJobs: pendingContext.lastJobs,
          selectedJob: top,
          topic: "jobs",
        }),
      };
    }
    const res = await executeToolFn("search_jobs", { ...(pendingContext.searchFilters || {}), sort: "salary_desc" }, auth);
    const jobs = res?.jobs || [];
    const top = [...jobs].sort(
      (a, b) => Number(b.dailyWage ?? b.salary ?? 0) - Number(a.dailyWage ?? a.salary ?? 0),
    )[0] || null;
    return {
      reply: formatHighestSalaryReply({ jobs, lang }),
      action: { type: "search_jobs", data: res },
      executedTool: "search_jobs",
      nextPendingContext: withContext({
        lastJobs: jobs,
        selectedJob: top,
        topic: "jobs",
      }),
    };
  }

  else if (
    role === ROLES.WORKER &&
    pendingContext.lastJobs?.length &&
    /(?:(?:sabse|sarvat|kaunsa|kaunse|kaun|konta|which)\b.*\b(?:achha|accha|badhiya|best|changla|uttam)\b|\b(?:achha|accha|badhiya|best|changla)\b.*\b(?:rahega|hoga|hai|ahe|kaunsa|konta|option|job|kaam)\b)/i.test(lower)
  ) {
    const ranked = [...pendingContext.lastJobs].sort(
      (a, b) => Number(b.dailyWage ?? b.salary ?? 0) - Number(a.dailyWage ?? a.salary ?? 0),
    );
    return {
      reply: formatBestOptionReply({ jobs: pendingContext.lastJobs, lang }),
      nextPendingContext: withContext({
        lastJobs: pendingContext.lastJobs,
        selectedJob: ranked[0] || pendingContext.selectedJob,
        topic: "jobs",
      }),
    };
  }

  else if (
    role === ROLES.WORKER &&
    (/(?:wahan|vahan|there).*(?:salary|wage|paise|kitni|milti|milta)|salary\s+kitni\s+milti/i.test(lower)) &&
    (pendingContext.lastLocation || pendingContext.lastJobs?.length)
  ) {
    let jobs = pendingContext.lastJobs || [];
    const loc = pendingContext.lastLocation;
    if (!jobs.length && loc) {
      const res = await executeToolFn("search_jobs", { location: loc }, auth);
      jobs = res?.jobs || [];
    }
    return {
      reply: formatSalaryRangeForLocationReply({ jobs, location: loc, lang }),
      nextPendingContext: withContext({ lastJobs: jobs, lastLocation: loc, topic: "jobs" }),
    };
  }

  else if (
    role === ROLES.WORKER &&
    /\b(?:location|jagah|kahan|where|pata|address)\b/i.test(lower) &&
    (hasPronounReference(lower) || /\b(?:uski|iski|this\s+job|that\s+job)\b/i.test(lower)) &&
    !/update|change|set/i.test(lower)
  ) {
    const target = pendingContext.selectedJob || (pendingContext.lastJobs?.length === 1 ? pendingContext.lastJobs[0] : null);
    if (target) {
      const loc = target.location || target.city || "Location not specified";
      return {
        reply: lang === "hi"
          ? `'${target.title}' की लोकेशन ${loc} है।`
          : lang === "mr"
            ? `'${target.title}' चे ठिकाण ${loc} आहे.`
            : `The location for '${target.title}' is ${loc}.`,
        nextPendingContext: withContext({
          selectedJob: target,
          lastJobs: pendingContext.lastJobs,
          topic: "jobs",
        }),
      };
    }
    if (pendingContext.lastJobs?.length > 1) {
      const titles = pendingContext.lastJobs.slice(0, 3).map((j) => j.title).join(", ");
      return {
        reply: lang === "hi"
          ? `आप किस काम की लोकेशन जानना चाहते हैं? उपलब्ध काम: ${titles}।`
          : `Which job's location would you like to know? Options: ${titles}.`,
        nextPendingContext: withContext({ lastJobs: pendingContext.lastJobs, topic: "jobs" }),
      };
    }
  }

  else if (
    role === ROLES.WORKER &&
    /(?:complete\s+details?|full\s+details?|job\s+(?:ki\s+)?details?|details?\s+batao|view\s+job\s+details)/i.test(lower) &&
    !/profile|applicant/i.test(lower)
  ) {
    const hint = extractJobHint(text);
    const ordinal = resolveOrdinalIndex(lower);
    const hasPronoun = hasPronounReference(lower);
    const jobs = pendingContext.lastJobs || [];
    let target = hint ? matchJobFromList(jobs, hint) : null;
    if (!target && !hint && ordinal !== null && jobs.length) {
      const idx = ordinal === "latest" ? 0 : ordinal;
      target = jobs[idx] || null;
    }
    if (!target && !hint) {
      target = pendingContext.selectedJob || (jobs.length === 1 ? jobs[0] : null);
    }
    if (!target && hint) {
      const res = await executeToolFn("search_jobs", { query: hint }, auth);
      target = res?.jobs?.[0] || null;
    }
    if (target) {
      return {
        reply: formatJobDetailsReply({ job: target, lang }),
        nextPendingContext: withContext({
          selectedJob: target,
          lastJobs: jobs.length ? jobs : [target],
          topic: "jobs",
        }),
      };
    }
    if (jobs.length > 1) {
      const titles = jobs.slice(0, 3).map((j) => j.title).join(", ");
      return {
        reply: lang === "hi"
          ? `आप किस काम की पूरी जानकारी चाहते हैं? (${titles})`
          : `Which job would you like full details for? (${titles})`,
        nextPendingContext: withContext({ lastJobs: jobs, topic: "jobs" }),
      };
    }
  }

  else if (
    role === ROLES.WORKER &&
    /(?:aur\s+koi\s+(?:aisa|aisi|job|kaam)|other\s+jobs|any\s+other\s+(?:job|jobs)|another\s+job|more\s+jobs)/i.test(lower)
  ) {
    const prevFilters = pendingContext.searchFilters || {};
    const prevIds = (pendingContext.lastJobs || []).map((j) => j.id).filter(Boolean);
    const loc = extractLocationFilter(text) || (/\bnearby\b/i.test(lower) ? (context.city || userDoc?.location || prevFilters.location) : prevFilters.location);
    toolName = "search_jobs";
    toolParams = {
      ...prevFilters,
      location: loc,
      excludeIds: prevIds.length ? prevIds : undefined,
    };
  }

  else if (
    role === ROLES.WORKER &&
    !/(cancel|withdraw|reject|decline|रद्द|वापस|मागे)/i.test(lower) &&
    (
      /^(jobs?|new jobs?|latest jobs?|recent jobs?|available jobs?|all jobs?|navin jobs?|nave kaam)$/i.test(lower.trim()) ||
      /(dakhva|dakhav|dakhwa|hava|hawa|havay|pahije|bhetel|shodha|ahe ka|aahe ka|lagel).*(job|jobs|kaam|kam|work|naukri|opening)/i.test(lower) ||
      /(job|jobs|kaam|kam|work|naukri|opening).*(dakhva|dakhav|dakhwa|hava|hawa|havay|pahije|bhetel|shodha|ahe ka|aahe ka|lagel)/i.test(lower) ||
      /(find|search|show|get|look for|chahiye|dikhao|dekho|batao|openings|vacancies|new|latest|recent|available|naya|nayi|naye|navin|hai kya|hoga kya).*(job|jobs|kaam|kam|work|naukri|opening|vacancy)/i.test(lower) ||
      /(job|jobs|kaam|kam|work|naukri|opening|vacancy).*(chahiye|dikh|batao|milega|aata hai|find|search|near|nearby|list|new|latest|open|hai kya|hoga|salary|wage|kaha|details|hain)/i.test(lower) ||
      /(electrician|wireman|painter|mason|carpenter|plumber|cleaner|driver|cook|gardener|helper|welder|mechanic|scaffolder|waterproof|fitter).*(kaam|job|jobs|chahiye|work|opening|hai kya|hain|pahije|hava|dakhva)/i.test(lower) ||
      /^(electrician|wireman|painter|mason|carpenter|plumber|cleaner|driver|cook|gardener|helper|welder|mechanic|scaffolder|waterproofing)\s*(jobs?|work)?$/i.test(lower.trim()) ||
      /(?:part[\s-]*time|parttime)\s+jobs?/i.test(lower) ||
      /(?:\d{3,5}\s*(?:₹|rs\.?|rupaye|paise|रुपये)\s*(?:wale|tak)|(?:isse|zyada|more)\s+salary\s+wale)/i.test(lower) ||
      ((pendingContext.topic === "jobs" || !!pendingContext.searchFilters?.minWage) &&
        !!extractLocationFilter(text) &&
        /(?:sirf|only|ab\s+|now\s+)/i.test(lower)) ||
      /काम|नौकरी|रोजगार|काम दाखवा|नवीन काम|नवीन जॉब|कामाची गरज|काम हवे|काम पाहिजे/i.test(lower)
    )
  ) {
    toolName = "search_jobs";
    const isFilterFollowUp =
      (/(?:sirf|only|ab\s+|now\s+|isse\s+zyada|is\s+se\s+zyada)/i.test(lower)) &&
      pendingContext.searchFilters;
    const baseFilters = isFilterFollowUp ? { ...pendingContext.searchFilters } : {};

    const trades = extractTradesMentioned(text);
    const doorWindow = /door\s*(?:&|and)?\s*window\s*fitter/i.test(lower);
    const bareFitter = /\bfitter\b/i.test(lower) && !/pipe\s*fitter|door\s*(?:&|and)?\s*window\s*fitter/i.test(lower);
    if (doorWindow) {
      baseFilters.query = "door window fitter";
      delete baseFilters.category;
    } else if (bareFitter) {
      baseFilters.query = "fitter";
      delete baseFilters.category;
    } else if (trades.length === 1) {
      baseFilters.category = trades[0];
      delete baseFilters.query;
    } else if (trades.length > 1) {
      // Multiple trades mentioned (e.g. "plumber aur painter"): search across all using query tokens
      baseFilters.query = trades.join(" ");
      delete baseFilters.category;
    } else if (!isFilterFollowUp) {
      const hint = extractJobHint(text);
      if (hint && !/\bmere\s+area\b|\bmy\s+area\b/i.test(lower)) {
        baseFilters.query = hint;
      }
    }

    const explicitLoc = extractLocationFilter(text);
    if (explicitLoc) {
      baseFilters.location = explicitLoc;
    } else if (/\b(mere\s+area|my\s+area|near\s+me|nearby|paas\s+mein|paas\s+me|paas\s+ke)\b/i.test(lower)) {
      const areaFallback = context.city || (userDoc?.location && userDoc.location !== "Not set" ? userDoc.location : undefined);
      if (areaFallback) baseFilters.location = areaFallback;
    }

    const salaryParsed = parseSalaryQuery(lower, pendingContext.searchFilters || {}, pendingContext.selectedJob);
    if (salaryParsed) {
      if (salaryParsed.minWage !== undefined) baseFilters.minWage = salaryParsed.minWage;
      else delete baseFilters.minWage;
      if (salaryParsed.maxWage !== undefined) baseFilters.maxWage = salaryParsed.maxWage;
      else delete baseFilters.maxWage;
      if (salaryParsed.minWageStrict) baseFilters.minWageStrict = true;
      else delete baseFilters.minWageStrict;
    }

    if (/(?:part[\s-]*time|parttime)/i.test(lower)) {
      baseFilters.jobType = "part_time";
    }
    if (/(?:today|aaj|latest|newest)/i.test(lower)) {
      baseFilters.sort = "newest";
    }

    toolParams = baseFilters;
  }


  else if (
    role === ROLES.WORKER &&
    /(my applications|applied jobs|application status|आवेदन|माझे अर्ज|status|accept hui kya|select kiya hai|maze applications|majhe applications|maze arj|majhe arj|arja dakhva|applications dakhva|mere applications|mera application|aavedan dikhao|status dikhao)/i.test(lower)
  ) {
    toolName = "get_my_applications";
  }


  else if (
    role === ROLES.WORKER &&
    (/(update|change|edit|modify|badlo|badalna|set|make|kardo|kar do|rakho|rakh do|put).*(profile|skill|skills|trade|experience|location|city|name|naam)/i.test(lower) ||
      /(profile|skill|skills|trade|experience|location|city|name|naam).*(update|change|edit|modify|badlo|badal do|kar do|set|make|kardo)/i.test(lower) ||
      /(experience|तजुर्बा|अनुभव).*\b(\d+)\b/i.test(lower) ||
      /\b(\d+)\b.*(saal|year|years|साल).*(experience|तजुर्बा|अनुभव)/i.test(lower) ||
      /(want to change|meri profile|profile me|mera experience|my experience)/i.test(lower) ||
      /^(experience|skills?|trade|location|naam|name)$/i.test(lower))
  ) {

    let tradeMatch = null;
    for (const t of TRADE_PATTERNS) {
      if (t.match.test(lower)) {
        tradeMatch = t.category;
        break;
      }
    }

    const expNumMatch = lower.match(/(?:experience|तजुर्बा|अनुभव).*?(\d+)/i) ||
                        lower.match(/(\d+)\s*(?:saal|year|years|साल).*?(?:experience|तजुर्बा|अनुभव)/i) ||
                        lower.match(/(?:make|set|update|change|put)?\s*(?:my\s*)?(?:experience|तजुर्बा|अनुभव)\s*(?:is|to|as)?\s*(\d+)/i) ||
                        lower.match(/\b(\d+)\s*(?:saal|year|years|साल)/i);

    const locMatch = lower.match(/(?:location|city|जगह|शहर).*?(?:to|in|में|येथे)?\s*([a-zA-Z\s]{3,20})(?:\s*kar do|\s*kardo|$)/i);


    const nameDirectMatch =
      lower.match(/(?:change|update|make|set|badlo|badal do|rakho|rakh do)?\s*(?:my\s*)?(?:name|naam|नाम)\s*(?:to|is|as|=|में|येथे)?\s+([a-zA-Z\s]{2,25})(?:\s*kar do|\s*kardo|$)/i) ||
      lower.match(/(?:make|set|change|update)\s+(?:my\s+)?(?:name|naam|नाम)\s+(?:to\s+|as\s+)?([a-zA-Z\s]{2,25})/i);
    const hasSpecificName =
      nameDirectMatch &&
      !/^(the|my|mera|meri|to|is|as|update|change|profile|experience|skill|skills|job|location)$/i.test(nameDirectMatch[1].trim()) &&
      !/(experience|skill|skills|rupaye|job|profile|kardo|kar do|change|update)/i.test(nameDirectMatch[1].trim());


    const toTitleCase = (str) => str.replace(/\b\w/g, (char) => char.toUpperCase());
    const directNameValue = hasSpecificName ? toTitleCase(nameDirectMatch[1].trim()) : null;

    if (tradeMatch && /(skill|skills|trade|kaam|काम|हुनर)/i.test(lower)) {
      toolName = "update_profile";
      toolParams = { field: "skills", newValue: tradeMatch };
    } else if (expNumMatch) {
      toolName = "update_profile";
      toolParams = { field: "experienceYears", newValue: Number(expNumMatch[1]) };
    } else if (hasSpecificName) {
      toolName = "update_profile";
      toolParams = { field: "name", newValue: directNameValue };
    } else if (locMatch && !/(rupaye|rs|chahiye|experience|skill|name)/i.test(locMatch[1])) {
      toolName = "update_profile";
      toolParams = { field: "location", newValue: locMatch[1].trim() };
    } else if (/(name|naam|नाम)/i.test(lower)) {

      return {
        reply: lang === "hi"
          ? "ज़रूर! आप अपनी प्रोफ़ाइल में क्या पूरा नाम रखना चाहते हैं?"
          : lang === "mr"
          ? "नक्कीच! आपण आपल्या प्रोफाइलमध्ये कोणते पूर्ण नाव ठेवू इच्छिता?"
          : "Sure! What full name would you like to set in your profile?",
        nextPendingContext: { awaitingField: "name", awaitingAction: "update_profile" },
      };
    } else if (/(experience|अनुभव|तजुर्बा)/i.test(lower)) {

      return {
        reply: lang === "hi"
          ? "ज़रूर! आपके पास कितने साल का अनुभव है? (जैसे: 2 साल, 3 साल, या 5 साल)।"
          : lang === "mr"
          ? "नक्कीच! आपल्याकडे किती वर्षांचा अनुभव आहे? (उदा: २ वर्षे, ३ वर्षे, ५ वर्षे)."
          : "Sure! How many years of experience do you have? (e.g. 2 years, 3 years, or 5 years).",
        nextPendingContext: { awaitingField: "experienceYears", awaitingAction: "update_profile" },
        suggestedQueries: ["1 year", "2 years", "3 years", "5 years"],
      };
    } else if (/(skill|skills|trade|हुनर)/i.test(lower)) {

      return {
        reply: lang === "hi"
          ? "ज़रूर! आप अपनी प्रोफ़ाइल में कौन सा हुनर या ट्रेड जोड़ना चाहते हैं? (जैसे: इलेक्ट्रीशियन, पेंटर, प्लंबर, कारपेंटर, या राजमिस्त्री)।"
          : lang === "mr"
          ? "नक्कीच! आपण आपल्या प्रोफाइलमध्ये कोणते कौशल्य ठेवू इच्छिता? (उदा: इलेक्ट्रिशियन, पेंटर, प्लंबर, सुतार, गवंडी)."
          : "Sure! What trade or skill would you like to set in your profile? (e.g. Electrician, Painter, Plumber, Mason, Carpenter).",
        nextPendingContext: { awaitingField: "skills", awaitingAction: "update_profile" },
        suggestedQueries: ["Electrician", "Painter", "Plumber", "Mason", "Carpenter"],
      };
    } else if (/(location|city|शहर|जगह)/i.test(lower)) {
      return {
        reply: lang === "hi"
          ? "ज़रूर! आप अपनी प्रोफ़ाइल में कौन सा शहर या इलाका सेट करना चाहते हैं? (जैसे: नासिक, पुणे, या मुंबई)।"
          : "Sure! Which city or preferred location would you like to set in your profile? (e.g. Nashik, Pune, Mumbai).",
        nextPendingContext: { awaitingField: "location", awaitingAction: "update_profile" },
        suggestedQueries: ["Nashik", "Pune", "Mumbai"],
      };
    } else {

      return {
        reply: lang === "hi"
          ? "बिल्कुल! आप अपनी प्रोफ़ाइल में क्या बदलना चाहते हैं? (जैसे: अनुभव, हुनर, शहर या नाम)। आप कह सकते हैं: 'मेरा एक्सपीरियंस 3 साल कर दो' या 'मेरा स्किल इलेक्ट्रीशियन कर दो'।"
          : lang === "mr"
          ? "नक्कीच! आपण आपल्या प्रोफाइलमध्ये काय बदलू इच्छिता? (उदा: अनुभव, कौशल्ये, पत्ता किंवा नाव)."
          : "Certainly! What would you like to update in your profile? (e.g. Experience, Skills, Location, or Name). You can say 'Update my experience to 3 years' or 'Change my skill to Electrician'.",
        suggestedQueries: ["Mera experience 3 saal kar do", "Change skill to Electrician", "Meri location Pune kar do"],
      };
    }
  }


  else if (/(my profile|view profile|profile details|मेरी प्रोफाइल|माझी प्रोफाइल|verified\s+(hai|ahe|aahe|status)|am\s+i\s+verified|meri\s+skills?|majhe\s+skills?|mera\s+experience|majha\s+anubhav|profile\s+verified)/i.test(lower)) {
    toolName = "get_my_profile";
  }


  else if (role === ROLES.EMPLOYER && (/(kaun better hai|who is better|compare|comparison|kisko hire karu|which candidate|उमेदवारांची तुलना)/i.test(lower) || (lower.includes("better") && lower.includes("worker")))) {
    toolName = "compare_candidates";
    toolParams = {};

    const names = [];
    const words = text.split(/[\s,]+/);
    for (const w of words) {
      if (/^[A-Z][a-z]{2,}$/.test(w) && !["Jarvis", "HireMate", "Show", "Who", "Better"].includes(w)) {
        names.push(w);
      }
    }
    if (names.length >= 2) {
      toolParams.workerNames = names;
    }
  }


  else if (
    role === ROLES.EMPLOYER &&
    /\bstatus\b/i.test(lower) &&
    (hasPronounReference(lower) || /\b(?:ab|now|current|updated)\b/i.test(lower)) &&
    pendingContext.selectedApplicant?.applicationId
  ) {
    const appRes = await executeToolFn("get_job_applicants", { jobId: pendingContext.selectedApplicant.jobId }, auth);
    const list = appRes?.applicants || [];
    const refreshed = list.find((a) => a.applicationId === pendingContext.selectedApplicant.applicationId);
    if (refreshed) {
      return {
        reply: lang === "hi"
          ? `${refreshed.workerName} (${refreshed.jobTitle}) के आवेदन की वर्तमान स्थिति '${refreshed.status}' है।`
          : lang === "mr"
            ? `${refreshed.workerName} (${refreshed.jobTitle}) यांच्या अर्जाची सध्याची स्थिती '${refreshed.status}' आहे.`
            : `The current status of ${refreshed.workerName}'s application for ${refreshed.jobTitle} is '${refreshed.status}'.`,
        action: { type: "get_job_applicants", route: "/applications", data: appRes },
        executedTool: "get_job_applicants",
        nextPendingContext: withContext({
          lastApplicants: list,
          selectedApplicant: refreshed,
          topic: "employer_applicants",
        }),
      };
    }
  }

  else if (
    role === ROLES.EMPLOYER &&
    /(?:applicant|candidate).*(?:details?|profile)|(?:is|this|that)\s+applicant.*(?:details?|profile|batao|show)/i.test(lower)
  ) {
    const ordinal = resolveOrdinalIndex(lower);
    let applicants = pendingContext.lastApplicants || [];
    if (!applicants.length) {
      const appRes = await executeToolFn("get_job_applicants", { jobId: pendingContext.selectedEmployerJob?.id }, auth);
      applicants = appRes?.applicants || [];
    }
    let target = null;
    if (ordinal !== null && applicants.length) {
      const idx = ordinal === "latest" ? 0 : ordinal;
      target = applicants[idx] || null;
    } else if (pendingContext.selectedApplicant) {
      target = applicants.find((a) => a.applicationId === pendingContext.selectedApplicant.applicationId) || pendingContext.selectedApplicant;
    } else if (applicants.length === 1) {
      target = applicants[0];
    }
    if (target) {
      return {
        reply: formatApplicantDetailsReply({ applicant: target, lang }),
        nextPendingContext: withContext({
          lastApplicants: applicants,
          selectedApplicant: target,
          topic: "employer_applicants",
        }),
      };
    }
    if (applicants.length > 1) {
      const names = applicants.slice(0, 4).map((a, i) => `${i + 1}) ${a.workerName}`).join(", ");
      return {
        reply: lang === "hi"
          ? `आप किस आवेदक का विवरण देखना चाहते हैं? (${names})`
          : `Which applicant's details would you like to view? (${names})`,
        nextPendingContext: withContext({ lastApplicants: applicants, topic: "employer_applicants" }),
      };
    }
  }

  else if (
    role === ROLES.EMPLOYER &&
    /(accept|hire|select|reject|decline|चयन|स्वीकार|नाकार)/i.test(lower) &&
    (/(worker|candidate|applicant|ko|application|kardo|kar\s+do|karna|it|one|isko|usko|first|second|pehla|doosra)/i.test(lower) ||
      pendingContext.topic === "employer_applicants") &&
    !isQuestionOrStatusCheck(lower) &&
    !/\b(accepted|rejected|declined)\s+applicants?\b/i.test(lower)
  ) {
    const isAccept = /(accept|hire|select|स्वीकार|चयन)/i.test(lower);
    const decision = isAccept ? "accepted" : "declined";
    const ordinal = resolveOrdinalIndex(lower);
    const applicants = pendingContext.lastApplicants || [];

    const nameMatch =
      text.match(/\b([A-Z][a-z]+)\s+(?:ko|for|as|to)\b/) ||
      text.match(/\b(?:accept|hire|reject|decline)\s+([A-Z][a-z]+)\b/);
    const workerName =
      nameMatch &&
      !/^(the|first|second|third|this|that|one|is|us|in|un|isko|usko|inko|unko|ye|wo|karna|karo|kardo|kar|hai|hain|it|him|her|them|applicant|candidate|worker|application|please)$/i.test(
        nameMatch[1],
      )
        ? nameMatch[1]
        : undefined;

    let applicationId = context.activeApplicationId || undefined;
    let targetApplicant = null;

    if (ordinal !== null && applicants.length) {
      const idx = ordinal === "latest" ? 0 : ordinal;
      targetApplicant = applicants[idx] || null;
      applicationId = targetApplicant?.applicationId;
    } else if (!workerName) {
      if (pendingContext.selectedApplicant) {
        targetApplicant = pendingContext.selectedApplicant;
        applicationId = targetApplicant.applicationId;
      } else if (applicants.length === 1) {
        targetApplicant = applicants[0];
        applicationId = targetApplicant.applicationId;
      } else if (applicants.length > 1) {
        const names = applicants.slice(0, 4).map((a, i) => `${i + 1}) ${a.workerName} (${a.jobTitle})`).join(", ");
        return {
          reply: lang === "hi"
            ? `आप किस आवेदक को ${isAccept ? "स्वीकार (accept)" : "अस्वीकार (decline)"} करना चाहते हैं? सूची: ${names}। कृपया नाम या 'पहला' / 'दूसरा' बताएं।`
            : `Which applicant would you like to ${isAccept ? "accept" : "decline"}? Options: ${names}. Please say the name or 'first' / 'second'.`,
          nextPendingContext: withContext({ lastApplicants: applicants, topic: "employer_applicants" }),
        };
      }
    }

    if (!applicationId && !workerName) {
      return {
        reply: lang === "hi"
          ? "कृपया पहले आवेदकों की सूची देखें या आवेदक का नाम बताएं जिसे आप अपडेट करना चाहते हैं।"
          : "Please list the applicants first or specify the applicant's name.",
      };
    }

    toolName = "decide_application";
    toolParams = {
      decision,
      workerName,
      applicationId,
    };
    if (targetApplicant) {
      toolParams._selectedApplicant = targetApplicant;
    }
  }


  else if (
    role === ROLES.EMPLOYER &&
    /(?:my\s+jobs|my\s+postings|active\s+jobs|inactive\s+jobs|posted\s+jobs|total\s+jobs|mere\s+jobs|majhe\s+jobs|kitni\s+jobs|total\s+jobs\s+kitne|माझ्या\s+नोकऱ्या|पोस्ट\s+केलेल्या\s+नोकऱ्या)/i.test(lower)
  ) {
    toolName = "get_my_jobs";
    const status = /\binactive\b/i.test(lower)
      ? "inactive"
      : /\bactive\b/i.test(lower)
        ? "active"
        : "all";
    toolParams = { status };
  }


  else if (
    role === ROLES.EMPLOYER &&
    /(?:candidates?|applicants?|who\s+applied|applications?|kitne\s+log|kitne\s+workers|उमेदवार|अर्जदार)/i.test(lower)
  ) {
    const employerJobs = pendingContext.lastEmployerJobs || [];
    const hint = extractJobHint(text);
    const hasPronoun = hasPronounReference(lower) || /\b(is\s+job|this\s+job|that\s+job|unki|inme)\b/i.test(lower);
    let targetJob = hint ? matchJobFromList(employerJobs, hint) : null;
    if (!targetJob && (hasPronoun || (pendingContext.topic === "employer_applicants" && !/\b(?:all|sabhi|saare)\b/i.test(lower)))) {
      targetJob = pendingContext.selectedEmployerJob || (employerJobs.length === 1 ? employerJobs[0] : null);
    }
    if (hasPronoun && !targetJob && !hint && employerJobs.length > 1) {
      const titles = employerJobs.slice(0, 4).map((j) => j.title).join(", ");
      return {
        reply: lang === "hi"
          ? `आप किस जॉब के आवेदक देखना चाहते हैं? आपकी जॉब्स: ${titles}।`
          : `Which job's applicants would you like to check? Your jobs: ${titles}.`,
        nextPendingContext: withContext({ lastEmployerJobs: employerJobs, topic: "employer_jobs" }),
      };
    }

    const reqStatus = /\bpending\b/i.test(lower)
      ? "pending"
      : /\baccepted\b/i.test(lower)
        ? "accepted"
        : /\b(?:rejected|declined)\b/i.test(lower)
          ? "declined"
          : undefined;

    toolName = "get_job_applicants";
    toolParams = {
      jobId: targetJob?.id,
      jobHint: !targetJob && hint ? hint : undefined,
      status: reqStatus,
      _resolvedJob: targetJob,
    };
  }


  else if (/(how (to|does|do)|help|rules|contact|support|payment|faq|safety|verification|aadhaar|aadhar|kyc|otp|मदद|कसे काम करते)/i.test(lower)) {
    toolName = "get_platform_help";
    toolParams = { topic: lower, lang };
  }


  if (toolName) {
    try {
      const toolResult = await executeToolFn(toolName, toolParams, auth, { isConfirmed: isConfirmedExecution });


      if (toolResult.requiresConfirmation) {
        const actionData = { ...toolResult };
        if (toolName === "create_job_post") {
          actionData.route = "/post-job";
          actionData.prefill = {
            trade: toolParams.category,
            category: toolParams.category,
            vacancies: toolParams.vacancies,
            dailyWage: toolParams.dailyWage,
            location: toolParams.location,
            title: toolParams.jobTitle,
          };
        }
        let reply = `I have prepared this action for you: ${toolResult.summary} Please confirm below to proceed.`;
        if (toolName === "create_job_post" && lang !== "en") {
          const { category, vacancies, dailyWage, location }: any = toolParams;
          actionData.summary = lang === "mr"
            ? `${category}: ${vacancies} कामगार, ₹${dailyWage} रोज, ठिकाण ${location}.`
            : `${category}: ${vacancies} कामगार, ₹${dailyWage} रोज़, जगह ${location}.`;
          reply = lang === "mr"
            ? `${actionData.summary} ही जॉब पोस्ट प्रकाशित करू का? कृपया खाली पुष्टी करा.`
            : `${actionData.summary} क्या यह जॉब पोस्ट प्रकाशित करूँ? कृपया नीचे पुष्टि करें।`;
        } else if (toolName === "apply_for_job") {
          const howPrefix =
            intentHint === "how_to_apply"
              ? lang === "hi"
                ? "आवेदन करने के लिए नीचे 'Confirm' पर क्लिक करें (इसके बाद नियोक्ता समीक्षा करेंगे और स्वीकार होने पर आपको ऑफर कन्फर्म करना होगा)। "
                : "To apply, review the details below and click 'Confirm' to submit (then wait for employer review). "
              : "";
          if (lang !== "en") {
            const { jobTitle, dailyWage, location } = toolResult.details || {};
            const wagePart = dailyWage !== undefined && dailyWage !== null ? ` (₹${dailyWage}/दिन)` : "";
            const mrWagePart = dailyWage !== undefined && dailyWage !== null ? ` (₹${dailyWage}/दिवस)` : "";
            reply = lang === "mr"
              ? `${howPrefix}मी हा अर्ज तयार केला आहे: ${jobTitle || "काम"}${mrWagePart}${location ? ` — ${location}` : ""}. पुढे जाण्यासाठी कृपया खाली 'Confirm' दाबा.`
              : `${howPrefix}मैंने यह आवेदन तैयार कर दिया है: ${jobTitle || "काम"}${wagePart}${location ? ` — ${location}` : ""}। आगे बढ़ने के लिए कृपया नीचे 'Confirm' पर क्लिक करें।`;
          } else if (howPrefix) {
            reply = `${howPrefix}${reply}`;
          }
        }
        const confirmNextCtx = withContext(
          {
            awaitingConfirmation: actionData,
            ...(toolParams._selectedApplicant ? { selectedApplicant: toolParams._selectedApplicant } : {}),
          },
          { keepConfirmation: true },
        );
        return {
          reply,
          action: actionData,
          executedTool: toolName,
          nextPendingContext: confirmNextCtx,
        };
      }


      let reply = "";
      let nextCtxPatch = {};
      let payloadData = toolResult;
      if (toolName === "search_jobs") {
        let finalResult = toolResult;
        if (toolParams.excludeIds?.length && (!toolResult?.jobs || toolResult.jobs.length === 0)) {
          const retryParams: any = { ...toolParams };
          delete retryParams.excludeIds;
          finalResult = await executeToolFn("search_jobs", retryParams, auth);
        }
        payloadData = finalResult;
        reply = formatJobSearchReply({ toolResult: finalResult, lang, filters: toolParams });
        const resultJobs = finalResult?.jobs || [];
        const cleanFilters: any = { ...toolParams };
        delete cleanFilters.excludeIds;
        nextCtxPatch = {
          lastJobs: resultJobs.length ? resultJobs : pendingContext.lastJobs || [],
          selectedJob: resultJobs.length === 1 ? resultJobs[0] : null,
          searchFilters: cleanFilters,
          lastLocation: toolParams.location || pendingContext.lastLocation,
          topic: "jobs",
        };
      } else if (toolName === "get_job_demand") {
        reply =
          toolResult.mode === "area"
            ? formatAreaDemandReply({ toolResult, lang })
            : formatTradeDemandReply({
                toolResult,
                isComparison: intentHint === "trade_compare",
                lang,
              });
        nextCtxPatch = {
          topic: "demand",
          lastDemand: toolResult,
          lastLocation: toolParams.location || pendingContext.lastLocation,
          comparedTrades: toolParams._trackedTrades || pendingContext.comparedTrades || toolParams.trades,
        };
      } else if (toolName === "get_weather_and_air_quality") {
        reply = lang === "hi"
          ? `वर्तमान में तापमान ${toolResult.temperature}°C है और मौसम ${toolResult.weatherDesc} है। ${toolResult.safetyAdvice}`
          : lang === "mr"
            ? `सध्या तापमान ${toolResult.temperature}°C असून हवामान ${toolResult.weatherDesc} आहे. ${toolResult.safetyAdvice}`
            : `It's currently ${toolResult.temperature}°C and ${toolResult.weatherDesc} in ${toolResult.city}. AQI is ${toolResult.aqi} (${toolResult.aqiLabel}). ${toolResult.safetyAdvice}`;
      } else if (toolName === "get_daily_briefing") {
        reply = toolResult.voiceBriefing;
      } else if (toolName === "get_my_applications") {
        reply = formatApplicationsReply({ toolResult, toolParams, lang, intentHint });
        const apps = toolResult.applications || [];
        const matched = toolResult.matchedApplications || [];
        nextCtxPatch = {
          lastApplications: apps,
          selectedApplication:
            matched[0] || (apps.length === 1 ? apps[0] : pendingContext.selectedApplication || null),
          topic: "applications",
        };
      } else if (toolName === "get_my_ratings") {
        reply = formatRatingsReply({ toolResult, toolParams, lang });
      } else if (toolName === "respond_to_offer") {
        reply = toolResult.message;
      } else if (toolName === "get_my_jobs") {
        const list = (toolResult.jobs || []).slice(0, 3).map((j) => `${j.title} (${j.status}, ${j.applicantsCount} applicants)`).join("; ");
        reply = lang === "hi"
          ? `आपकी ${toolResult.count} जॉब पोस्ट हैं${list ? `: ${list}` : ""}।`
          : lang === "mr"
            ? `आपल्या ${toolResult.count} जॉब पोस्ट आहेत${list ? `: ${list}` : ""}.`
            : `You currently have ${toolResult.count} job post(s) listed${list ? `: ${list}` : ""}.`;
        const eJobs = toolResult.jobs || [];
        nextCtxPatch = {
          lastEmployerJobs: eJobs,
          selectedEmployerJob: eJobs.length === 1 ? eJobs[0] : pendingContext.selectedEmployerJob || null,
          topic: "employer_jobs",
        };
      } else if (toolName === "get_job_applicants") {
        const apps = toolResult.applicants || [];
        const list = apps.slice(0, 4).map((a) => `${a.workerName} (${a.jobTitle}, ${a.status})`).join("; ");
        const jobLabel = toolParams._resolvedJob?.title || toolParams.jobHint || "";
        const scopeHi = jobLabel ? `'${jobLabel}' के लिए ` : "";
        const scopeEn = jobLabel ? `for '${jobLabel}'` : "across your postings";
        reply = lang === "hi"
          ? `${scopeHi}कुल ${toolResult.count} आवेदन हैं${list ? `: ${list}` : ""}।`
          : lang === "mr"
            ? `आपल्या जॉब पोस्टवर एकूण ${toolResult.count} अर्ज आहेत${list ? `: ${list}` : ""}.`
            : `You have ${toolResult.count} candidate application(s) ${scopeEn}${list ? `: ${list}` : ""}.`;
        nextCtxPatch = {
          lastApplicants: apps,
          selectedApplicant: apps.length === 1 ? apps[0] : pendingContext.selectedApplicant || null,
          selectedEmployerJob: toolParams._resolvedJob || pendingContext.selectedEmployerJob || null,
          topic: "employer_applicants",
        };
      } else if (toolName === "decide_application") {
        const statusWord = toolResult.status || toolParams.decision || "updated";
        reply =
          lang === "hi"
            ? `${toolResult.workerName || "आवेदक"} (${toolResult.jobTitle || "जॉब"}) का आवेदन सफलतापूर्वक '${statusWord}' कर दिया गया है।`
            : toolResult.message || `Application updated to '${statusWord}'.`;
        const updatedApplicants = (pendingContext.lastApplicants || []).map((a) =>
          a.applicationId === toolParams.applicationId ? { ...a, status: statusWord } : a,
        );
        const updatedSelected = pendingContext.selectedApplicant?.applicationId === toolParams.applicationId
          ? { ...pendingContext.selectedApplicant, status: statusWord }
          : pendingContext.selectedApplicant || { applicationId: toolParams.applicationId, status: statusWord };
        nextCtxPatch = {
          lastApplicants: updatedApplicants,
          selectedApplicant: updatedSelected,
          topic: "employer_applicants",
        };
      } else if (toolName === "get_my_profile") {
        reply = formatProfileReply({ toolResult, lower, lang, role });
      } else if (toolName === "navigate_to_job") {
        reply = `Navigation route ready for ${toolResult.destination?.title}. Starting directions.`;
      } else if (toolName === "compare_candidates") {
        reply = toolResult.opinion || toolResult.message;
      } else if (toolName === "update_profile") {
        reply = toolResult.message;
      } else if (toolName === "get_platform_help") {
        reply = toolResult.guidance;
        nextCtxPatch = {
          topic: "help",
          lastPlatformHelpTopic: toolParams.topic || "general",
        };
      } else if (toolName === "apply_for_job") {
        reply =
          lang === "hi"
            ? `आपका आवेदन सफलतापूर्वक सबमिट हो गया है! नियोक्ता की समीक्षा के बाद आपको नोटिफ़िकेशन मिलेगा।`
            : lang === "mr"
              ? `तुमचा अर्ज यशस्वीरित्या सबमिट झाला आहे! नियोक्त्याने तपासल्यानंतर तुम्हाला नोटिफिकेशन मिळेल.`
              : toolResult.message || "Application submitted successfully!";
      } else if (toolResult.message) {
        reply = toolResult.message;
      }

      const actionPayload: any = {
        type: toolName,
        data: payloadData,
      };
      if (toolName === "get_my_applications") {
        actionPayload.route = "/my-applications";
      } else if (toolName === "get_my_ratings") {
        actionPayload.route = role === ROLES.WORKER ? "/work-history" : "/employer-completed-work";
      } else if (toolName === "get_my_profile") {
        actionPayload.route = role === ROLES.WORKER ? "/worker-profile" : "/employer-profile";
      } else if (toolName === "get_my_jobs") {
        actionPayload.route = "/employer-jobs";
      } else if (toolName === "get_job_applicants") {
        actionPayload.route = "/applications";
      }

      return {
        reply,
        action: actionPayload,
        executedTool: toolName,
        nextPendingContext: withContext(nextCtxPatch),
      };
    } catch (err) {
      return {
        reply: lang === "hi"
          ? `यह अनुरोध पूरा करने में समस्या आई: ${err.message}`
          : lang === "mr"
            ? `ही विनंती पूर्ण करताना अडचण आली: ${err.message}`
            : `I encountered an issue executing that request: ${err.message}`,
        error: err.message,
        executedTool: toolName,
      };
    }
  }


  const userName = userDoc?.name || (role === ROLES.EMPLOYER ? "Contractor" : "Worker");

  if (/^(hi+\b|hello+\b|hey+\b|hlo+\b|namaste\b|नमस्ते|नमस्कार|हेलो|हाय)/i.test(lower)) {
    return {
      reply: lang === "hi"
        ? `नमस्ते ${userName}! मैं जार्विस हूँ, आपका HireMate एआई साथी। मैं आपकी क्या मदद कर सकता हूँ?`
        : lang === "mr"
        ? `नमस्कार ${userName}! मी जार्विस आहे, आपला HireMate एआय साथीदार. मी आपल्याला कशी मदत करू?`
        : `Hello ${userName}! I am JARVIS, your HireMate personal assistant. How can I assist you right now?`,
    };
  }

  if (/(how are you|kaise ho|kaisi ho|kesi ho|kasi ho|kese ho|kese hai|kese hain|kesa hai|kya haal|haal chaal|kasa ahes|kashi ahes|kase ahat|कसा आहेस|कशी आहेस|कसे आहात|कैसे हो|कैसी हो)/i.test(lower)) {
    return {
      reply: lang === "hi"
        ? `मैं बहुत बढ़िया हूँ, ${userName}! HireMate के सभी सिस्टम सक्रिय हैं और मैं आपके काम में मदद के लिए तैयार हूँ।`
        : lang === "mr"
        ? `मी एकदम छान आहे, ${userName}! HireMate च्या सर्व सेवा सुरू आहेत आणि मी आपल्याला मदत करण्यास सज्ज आहे.`
        : `I am doing fantastic, ${userName}! All HireMate systems are running smoothly and I am ready to assist you.`,
    };
  }

  if (/joke|chutkula|haswa|हंसो|मजाक|विनोद/i.test(lower)) {
    return {
      reply: lang === "hi"
        ? "एक बार एक इलेक्ट्रीशियन से पूछा: 'तुम्हारी शादी कैसी चल रही है?' उसने कहा: 'बढ़िया, बस कभी-कभी शॉर्ट सर्किट हो जाता है!'"
        : "Why do electricians make great detectives? Because they're always finding loose connections and solving high-voltage cases!",
    };
  }

  if (/what is hiremate|hiremate kya hai|hiremate kay ahe|hiremate बद्दल/i.test(lower)) {
    return {
      reply: lang === "hi"
        ? "HireMate भारत का विशेष दैनिक-वेतन कामगार और ठेकेदार मंच है, जो कामगारों को पास का काम खोजने और नियोक्ताओं को तुरंत कुशल कारीगर नियुक्त करने में मदद करता है।"
        : "HireMate is a platform designed for daily-wage workers and employers in India to easily connect, manage job requests, track work, and ensure fair, prompt daily settlements.",
    };
  }

  if (/who are you|what are you|what can you do|तुम कौन हो|तू कोण आहेस/i.test(lower)) {
    return {
      reply: lang === "hi"
        ? "मैं HireMate JARVIS हूँ — आपका व्यक्तिगत एआई साथी। मैं आपको काम खोजने, आवेदन करने, नए जॉब पोस्ट करने, मौसम और हवा की गुणवत्ता बताने तथा साइट तक नेविगेशन में मदद कर सकता हूँ।"
        : "I am HireMate JARVIS — your personal AI companion. I can help you search jobs, submit applications, post job requirements, check weather safety, track navigation, and manage daily tasks via voice or text.",
    };
  }

  if (/thank you|thanks|धन्यवाद|शुक्रिया/i.test(lower)) {
    return {
      reply: lang === "hi"
        ? "आपका स्वागत है! यदि आपको किसी और चीज़ की आवश्यकता हो, तो बस मुझे बताएं।"
        : lang === "mr"
        ? "आपले स्वागत आहे! आणखी काही मदत हवी असल्यास नक्की सांगा."
        : "You are very welcome! Let me know whenever you need anything else.",
    };
  }


  const indicChatResponse = handleIndicConversationalQuery({ text, lower, lang, userName, role });
  if (indicChatResponse) {
    return indicChatResponse;
  }


  if (lang === "hi") {
    return {
      isFallback: true,
      reply: role === ROLES.WORKER
        ? `मैं आपकी मदद के लिए तैयार हूँ, ${userName}। आप पूछ सकते हैं: "पास में काम दिखाओ", "मेरा आवेदन कन्फर्म हुआ क्या", "मेरी रेटिंग कितनी है", या "आज का मौसम"।`
        : `मैं आपकी मदद के लिए तैयार हूँ, ${userName}। आप पूछ सकते हैं: "मेरी एक्टिव जॉब्स दिखाओ", "आवेदक दिखाओ", "2 पेंटर का काम पोस्ट करो", या "आज का मौसम"।`,
      suggestedQueries: role === ROLES.WORKER
        ? ["पास में काम दिखाओ", "मेरा आवेदन कन्फर्म हुआ क्या", "मेरी रेटिंग कितनी है", "आज का मौसम"]
        : ["मेरी एक्टिव जॉब्स", "आवेदक दिखाओ", "नया काम पोस्ट करो", "आज का मौसम"],
    };
  }

  if (lang === "mr") {
    return {
      isFallback: true,
      reply: role === ROLES.WORKER
        ? `मी आपल्या मदतीसाठी सज्ज आहे, ${userName}. तुम्ही विचारू शकता: "नवीन काम दाखवा", "माझा अर्ज कन्फर्म झाला का", "मला किती रेटिंग मिळाली", किंवा "आजचे हवामान".`
        : `मी आपल्या मदतीसाठी सज्ज आहे, ${userName}. तुम्ही विचारू शकता: "माझी सक्रिय कामे दाखवा", "अर्जदार दाखवा", "नवीन काम पोस्ट करा", किंवा "आजचे हवामान".`,
      suggestedQueries: role === ROLES.WORKER
        ? ["नवीन काम दाखवा", "माझा अर्ज कन्फर्म झाला का", "मला किती रेटिंग मिळाली", "आजचे हवामान"]
        : ["माझी सक्रिय कामे", "अर्जदार दाखवा", "नवीन काम पोस्ट करा", "आजचे हवामान"],
    };
  }

  return {
    isFallback: true,
    reply: role === ROLES.WORKER
      ? `I am here to assist you, ${userName}. You can ask me "Show jobs near me", "Is my application confirmed?", "What are my ratings?", or "What is the weather today?".`
      : `I am here to assist you, ${userName}. You can say "Show my active jobs", "Review applicants", "Help me post a job for 2 painters", or "Check today's weather".`,
    suggestedQueries: role === ROLES.WORKER
      ? ["Show jobs near me", "Check my applications", "My ratings", "Today's weather"]
      : ["Show my active jobs", "Post a job", "Review applicants", "Today's weather"],
  };
}


export async function generateAssistantResponse({
  message,
  context,
  auth,
  userDoc,
  executeToolFn = executeTool,
}) {
  const agentResult = await processWithIntelligentAgent({
    message,
    context,
    auth,
    userDoc,
    executeToolFn,
  });

  if (!agentResult.isFallback) {
    return agentResult;
  }

  if (env.ai?.geminiApiKey) {
    try {
      const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${env.ai.geminiApiKey}`;
      const systemInstruction = `${INDIC_SYSTEM_PROMPT.trim()}\nNever invent or guess any user-specific application statuses, ratings, job listings, or payments. If asked for account data you don't have, guide the user clearly in their language.`;

      const res = await fetch(geminiUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: `${systemInstruction}\nUser message: ${message}` }] }],
          generationConfig: { maxOutputTokens: 250, temperature: 0.7 },
        }),
        signal: AbortSignal.timeout(4000),
      });

      if (res.ok) {
        const data: any = await res.json();
        const candidate = data.candidates?.[0]?.content?.parts?.[0]?.text;
        if (candidate) {
          return {
            reply: candidate.trim(),
            suggestedQueries: agentResult.suggestedQueries,
          };
        }
      }
    } catch (err) {
      console.warn("External LLM fallback triggered:", err.message);
    }
  }

  const { isFallback: _ignored, ...cleanResult } = agentResult;
  return cleanResult;
}
