import { env } from "../config/env.js";
import { executeTool } from "./toolRegistry.js";
import { ASSISTANT_TOOLS } from "../constants/assistantTools.js";
import { ROLES } from "../constants/roles.js";
import { jobPostStep } from "./jobPostDraft.js";
import { handleIndicConversationalQuery, INDIC_SYSTEM_PROMPT } from "./indicConversationalEngine.js";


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
]);

function matchJobFromList(jobs, hint) {
  if (!Array.isArray(jobs) || !jobs.length || !hint) return null;
  const cleanHint = String(hint).toLowerCase().trim();
  const tokens = cleanHint.split(/[\s,]+/).filter((t) => t.length > 1);
  let best = null;
  let bestScore = 0;
  for (const job of jobs) {
    const hay = `${job.title || ""} ${job.category || ""} ${job.location || ""}`.toLowerCase();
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

function extractJobHint(text) {
  const lower = String(text || "").toLowerCase();
  const tokens = lower
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter((w) => w.length > 1 && !HINT_STOP_WORDS.has(w));
  if (tokens.length) {
    return tokens.slice(0, 4).join(" ");
  }
  for (const t of TRADE_PATTERNS) {
    if (t.match.test(lower)) return t.category.toLowerCase();
  }
  return undefined;
}

function detectLanguage(text, preferredLang = "en") {
  if (
    /आहे|नाही|नको|कसे|दाखवा|करा|काम|सकाळ|दुपार|माझे|माझा|माझी|हवे|पाहिजे|गवंडी|सुतार|रंगारी|नवीन|कशी|चालेल|हो|झाला|झाली|किती|मिळाले|मिळाली|सांगा|मदत|तुमचे|आमचे|\b(ahe|aahe|kasa|kase|kashi|bhetel|bhetla|bhetli|milel|dada|bhau|kahi|kuthe|kothe|rojandari|chalel|nakki|majha|majhi|majhe|maze|maza|mazi|mazya|majhya|mala|hava|hawa|havay|pahije|nako|karaycha|karayche|karaychi|dakhva|dakhav|dakhwa|navin|arja|arj|sang|sanga|shodha|zala|zhala|zali|zhali|zale|zhale|milale|milali|milala|kiti|kuthlya|tumhala|amhala|amhi|kaay|kay|koni|kothun|purna|madat|pudhe|pudhil|kadhi|kel)\b/i.test(text)
  ) {
    return "mr";
  }

  if (
    /है|हैं|नहीं|कैसे|कैसी|दिखाओ|करो|मुझे|मेरा|मेरी|मेरे|चाहिए|मौसम|नमस्ते|काम|बताओ|कितने|कितना|मिला|मिले|मिली|हुआ|हुई|कहाँ|कब|क्या|कौन|\b(hai|hain|nahi|nahin|kaise|kaisi|kesi|kasi|kese|kesa|dikhao|karo|kardo|chahiye|majoori|dihadi|thekedaar|thekedar|bhaiya|kushal|shukriya|muze|mujhe|hume|hamein|mera|meri|mere|kitna|kitne|kitni|mile|mila|mili|hua|hui|hue|batao|bataye|bataiye|btaiye|kaha|kahan|kab|kyun|kyu|kaun|kya|karna|kare|hoon|hu|hoga|hogi|milega|milegi|paas|naukri|kaam|paisa|paise|konsa|konsi|ke\s+liye|keliye|ki\s+nahi|ka\s+kya|aage|agge|agla|ayega|aayega|tak|jawab|thik|theek|haal|chaal|kar\s+du|kar\s+doon|baad)\b/i.test(text)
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
}) {
  const role = auth?.role || "worker";
  const rawText = message.trim();

  const cleanText = rawText.replace(/^[.,!?;:'"“”\s]+|[.,!?;:'"“”\s]+$/g, "").trim();
  const lower = cleanText.toLowerCase();
  const text = cleanText || rawText;


  const pendingContext = context.pendingContext || {};
  const preferredLang = context.preferredLanguage || pendingContext.preferredLanguage;
  let lang = detectLanguage(text, preferredLang);

  if (/^(marathi|in marathi|speak in marathi|marathi me bolo|marathit bola|मराठी|मराठीत बोला)$/i.test(lower.trim())) {
    return {
      reply: "नक्की, आतापासून मी तुमच्याशी मराठीत बोलेन. मी आपल्याला कशी मदत करू?",
      nextPendingContext: { ...pendingContext, preferredLanguage: "mr" },
      suggestedQueries: ["माझ्या जवळचे काम दाखवा", "आजचे हवामान", "माझे अर्ज", "दैनिक सारांश"],
    };
  }
  if (/^(hindi|in hindi|speak in hindi|hindi me bolo|mujhse hindi me baat karo|मुझसे हिंदी में बात करो|हिंदी)$/i.test(lower.trim())) {
    return {
      reply: "ज़रूर, अब मैं आपसे हिंदी में बात करूँगा। बताइए, मैं आपकी क्या मदद कर सकता हूँ?",
      nextPendingContext: { ...pendingContext, preferredLanguage: "hi" },
      suggestedQueries: ["पास में काम दिखाओ", "आज का मौसम", "मेरे आवेदन", "डेली ब्रीफिंग"],
    };
  }
  if (/^(english|in english|speak in english|talk in english)$/i.test(lower.trim())) {
    return {
      reply: "Sure! I will speak with you in English from now on. How can I help you?",
      nextPendingContext: { ...pendingContext, preferredLanguage: "en" },
      suggestedQueries: ["Show jobs near me", "What is the weather today?", "Check my applications", "Give me my daily briefing"],
    };
  }

  let toolName = null;
  let toolParams = {};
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
      !/(my jobs|my postings|active jobs|posted jobs|postings)/i.test(lower) &&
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
      /(^|\s)(cancel|stop|reject|decline|don't|dont|rehne do|chhod do|nahi|nahin|na|nako|no|nope|nah|रद्द|नाही|नको|नहीं|मत करो|छोड़ दो|back|exit|skip)($|\s)/i.test(lower)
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
      /^(?:haan|ha|yes|ok|okay|please|pls|ho)?\s*(?:confirm|proceed|submit|apply|bhej)\s*(?:kar\s*do|kardo|karo|kara|kar|do|it|please)?$/i.test(lower))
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
      /(?:agge|aage|agla|next|further)\s*(?:ka\s*|cha\s*)?(?:process|step|steps|kya\s*(?:hoga|karna|hai|ahe|aahe))/i.test(lower) ||
      /(?:process|steps?)\s*(?:kya\s*(?:hai|hoga|hota)|batao|bataiye|samjhao|explain|kay\s*ahe)/i.test(lower) ||
      /(?:reply|replay|response|jawab|revert)\s*(?:kab|kab\s*tak|kitna|kitni|how\s*long|when|aayega|ayega|milega|aata)/i.test(lower) ||
      /(?:kab\s*tak|kitni\s*der|kitna\s*time|when\s*will|how\s*long).*(?:reply|replay|response|jawab|accept|confirm|owner|employer|thekedar|application|arj)/i.test(lower) ||
      /(?:owner|employer|thekedar|malik)\s*(?:se|ka|ki|ke)?.*(?:reply|replay|response|jawab)\s*(?:kab|kab\s*tak|ayega|aayega)/i.test(lower)
    )
  ) {
    const isTimeline = /(reply|replay|response|jawab|revert|kab\s*tak|kitni\s*der|kitna\s*time|when|how\s*long)/i.test(lower);
    toolName = "get_platform_help";
    toolParams = { topic: isTimeline ? "reply_timeline" : "next_process", lang };
  }

  else if (
    role === ROLES.WORKER &&
    !isQuestionOrStatusCheck(lower) &&
    !/(cancel|withdraw|reject|decline|already|रद्द|वापस|मागे)/i.test(lower) &&
    (
      /(apply|आवेदन|अर्ज\s*कर|form\s*bhar)/i.test(lower) ||
      (pendingContext.lastJobs?.length && /(पहला|दूसरा|तीसरा|first|second|third|1st|2nd|3rd)/i.test(lower))
    )
  ) {
    const jobs = pendingContext.lastJobs || [];
    const hasOrdinal = /(पहला|दूसरा|तीसरा|first|second|third|1st|2nd|3rd)/i.test(lower);
    const hint = extractJobHint(text);

    if (hasOrdinal && jobs.length) {
      let chosenJob = jobs[0];
      if (/(second|2nd|दूसरा)/i.test(lower) && jobs.length > 1) {
        chosenJob = jobs[1];
      } else if (/(third|3rd|तीसरा)/i.test(lower) && jobs.length > 2) {
        chosenJob = jobs[2];
      }
      toolName = "apply_for_job";
      toolParams = { jobId: chosenJob.id || chosenJob._id };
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
      } else {
        return {
          reply:
            lang === "hi"
              ? `मुझे '${hint}' के लिए अभी कोई सक्रिय काम नहीं मिला। क्या मैं आपके लिए सभी सक्रिय काम दिखाऊँ?`
              : lang === "mr"
                ? `मला '${hint}' साठी सध्या कोणतेही सक्रिय काम सापडले नाही. मी तुमच्यासाठी सर्व सक्रिय कामे दाखवू का?`
                : `I couldn't find an active '${hint}' job right now. Would you like me to show all available jobs?`,
          nextPendingContext: {
            ...pendingContext,
            preferredLanguage: pendingContext.preferredLanguage,
          },
          suggestedQueries:
            lang === "hi"
              ? ["काम दिखाओ", "पास में काम दिखाओ"]
              : lang === "mr"
                ? ["कामे दाखवा", "माझ्या जवळचे काम दाखवा"]
                : ["Show jobs near me", "Show all jobs"],
        };
      }
    } else if (jobs.length === 1) {
      toolName = "apply_for_job";
      toolParams = { jobId: jobs[0].id || jobs[0]._id };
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
      /(my\s+applications?|applied\s+jobs?|application\s+status|applications?|आवेदन|माझे\s+अर्ज|अर्ज|accept\s+hui|accept\s+hua|confirm\s+hua|confirm\s+hui|confirm\s+zala|confirm\s+zhala|approve\s+hua|select\s+hua|maze\s+applications|majhe\s+applications|maze\s+arj|majhe\s+arj|majha\s+arj|arj|arja|mere\s+applications|meri\s+application|mera\s+application|aavedan)/i.test(lower) ||
      (/(confirm|accept|approve|select|reject|decline|status|pending).*(hua|hui|hue|zala|zhala|zali|zhali|kya|ki\s+nahi|or\s+not|ka\s+kya)/i.test(lower) &&
        /(job|offer|work|application|kaam|naukri|scaffolder|painter|mason|plumber|electrician|waterproof|carpenter|helper|welder|driver)/i.test(lower))
    )
  ) {
    toolName = "get_my_applications";
    toolParams = { jobHint: extractJobHint(text) };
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
    !/(open|take me|go to|kholo)/i.test(lower)
  ) {
    toolName = "get_my_applications";
    intentHint = "active_work";
  }


  else if (/weather|forecast|rain|air quality|aqi|temperature|मौसम|बारिश|हवामान|पाऊस/i.test(lower)) {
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


  else if (/(take me to|navigate to|open|go to|chalo|kholo|dikhao|show)\s+(my\s+)?(application|applications|jobs?|dashboard|profile|post\s*job|offers?|notifications?|history)/i.test(lower) ||
           /(applications|dashboard|profile|post\s*job|job\s*offers|work\s*history)\s+(kholo|dikhao|page|chalo)/i.test(lower)) {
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
    !/(cancel|withdraw|reject|decline|रद्द|वापस|मागे)/i.test(lower) &&
    (
      /^(jobs?|new jobs?|latest jobs?|recent jobs?|available jobs?|all jobs?|navin jobs?|nave kaam)$/i.test(lower.trim()) ||
      /(dakhva|dakhav|dakhwa|hava|hawa|havay|pahije|bhetel|shodha|ahe ka|aahe ka|lagel).*(job|jobs|kaam|kam|work|naukri|opening)/i.test(lower) ||
      /(job|jobs|kaam|kam|work|naukri|opening).*(dakhva|dakhav|dakhwa|hava|hawa|havay|pahije|bhetel|shodha|ahe ka|aahe ka|lagel)/i.test(lower) ||
      /(find|search|show|get|look for|chahiye|dikhao|dekho|batao|openings|vacancies|new|latest|recent|available|naya|nayi|naye|navin|hai kya|hoga kya).*(job|jobs|kaam|kam|work|naukri|opening|vacancy)/i.test(lower) ||
      /(job|jobs|kaam|kam|work|naukri|opening|vacancy).*(chahiye|dikh|batao|milega|aata hai|find|search|near|nearby|list|new|latest|open|hai kya|hoga|salary|wage|kaha|details)/i.test(lower) ||
      /(electrician|wireman|painter|mason|carpenter|plumber|cleaner|driver|cook|gardener|helper|welder|mechanic|scaffolder|waterproof).*(kaam|job|chahiye|work|opening|hai kya|pahije|hava|dakhva)/i.test(lower) ||
      /^(electrician|wireman|painter|mason|carpenter|plumber|cleaner|driver|cook|gardener|helper|welder|mechanic|scaffolder|waterproofing)\s*(jobs?|work)?$/i.test(lower.trim()) ||
      /काम|नौकरी|रोजगार|काम दाखवा|नवीन काम|नवीन जॉब|कामाची गरज|काम हवे|काम पाहिजे/i.test(lower)
    )
  ) {
    toolName = "search_jobs";

    for (const t of TRADE_PATTERNS) {
      if (t.match.test(lower)) {
        if (t.category) toolParams.category = t.category;
        break;
      }
    }
    if (!toolParams.category) {
      const hint = extractJobHint(text);
      if (hint) toolParams.query = hint;
    }

    const wageMatch = lower.match(/(?:above|min|₹|rs\.?|रुपये)\s*(\d{3,5})/i) || lower.match(/(\d{3,5})\s*(?:₹|rs\.?|रुपये)/i);
    if (wageMatch) {
      toolParams.minWage = Number(wageMatch[1]);
    }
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


  else if (role === ROLES.EMPLOYER && /(accept|hire|select|reject|decline|चयन|स्वीकार|नाकार)/i.test(lower) && /(worker|candidate|ko|application|kardo|kar do)/i.test(lower) && !isQuestionOrStatusCheck(lower)) {
    toolName = "decide_application";
    const isAccept = /(accept|hire|select|स्वीकार|चयन)/i.test(lower);
    const decision = isAccept ? "accepted" : "declined";


    const nameMatch = text.match(/([A-Z][a-z]+)\s*(?:ko|for|as|\s*to)/) || text.match(/(?:accept|hire|reject)\s+([A-Z][a-z]+)/i);
    const workerName = nameMatch ? nameMatch[1] : undefined;

    toolParams = {
      decision,
      workerName,
      applicationId: context.activeApplicationId,
    };
  }


  else if (/(my jobs|my postings|active jobs|posted jobs|mere jobs|majhe jobs|kitni jobs|माझ्या नोकऱ्या|पोस्ट केलेल्या नोकऱ्या)/i.test(lower) && role === ROLES.EMPLOYER) {
    toolName = "get_my_jobs";
  }


  else if (/(candidates|applicants|who applied|applications|kitne log|kitne workers|उमेदवार|अर्जदार)/i.test(lower) && role === ROLES.EMPLOYER) {
    toolName = "get_job_applicants";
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
          const { category, vacancies, dailyWage, location } = toolParams;
          actionData.summary = lang === "mr"
            ? `${category}: ${vacancies} कामगार, ₹${dailyWage} रोज, ठिकाण ${location}.`
            : `${category}: ${vacancies} कामगार, ₹${dailyWage} रोज़, जगह ${location}.`;
          reply = lang === "mr"
            ? `${actionData.summary} ही जॉब पोस्ट प्रकाशित करू का? कृपया खाली पुष्टी करा.`
            : `${actionData.summary} क्या यह जॉब पोस्ट प्रकाशित करूँ? कृपया नीचे पुष्टि करें।`;
        } else if (toolName === "apply_for_job" && lang !== "en") {
          const { jobTitle, dailyWage, location } = toolResult.details || {};
          const wagePart = dailyWage !== undefined && dailyWage !== null ? ` (₹${dailyWage}/दिन)` : "";
          const mrWagePart = dailyWage !== undefined && dailyWage !== null ? ` (₹${dailyWage}/दिवस)` : "";
          reply = lang === "mr"
            ? `मी हा अर्ज तयार केला आहे: ${jobTitle || "काम"}${mrWagePart}${location ? ` — ${location}` : ""}. पुढे जाण्यासाठी कृपया खाली 'Confirm' दाबा.`
            : `मैंने यह आवेदन तैयार कर दिया है: ${jobTitle || "काम"}${wagePart}${location ? ` — ${location}` : ""}। आगे बढ़ने के लिए कृपया नीचे 'Confirm' पर क्लिक करें।`;
        }
        return {
          reply,
          action: actionData,
          executedTool: toolName,
        };
      }


      let reply = "";
      if (toolName === "search_jobs") {
        if (toolResult.count > 0) {
          const preview = (toolResult.jobs || [])
            .slice(0, 3)
            .map((j) => `${j.title}${j.dailyWage ? ` (₹${j.dailyWage})` : ""}${j.location ? ` - ${j.location}` : ""}`)
            .join("; ");
          reply = lang === "hi"
            ? `मुझे आपके लिए ${toolResult.count} सक्रिय काम मिले हैं: ${preview}। आप नीचे विवरण देख सकते हैं।`
            : lang === "mr"
              ? `मला आपल्यासाठी ${toolResult.count} सक्रिय कामे सापडली आहेत: ${preview}. आपण खालील तपशील पाहू शकता.`
              : `I found ${toolResult.count} active job opportunity(s): ${preview}.`;
        } else {
          reply = lang === "hi"
            ? "फिलहाल इस श्रेणी में कोई सक्रिय काम उपलब्ध नहीं है। क्या आप किसी अन्य ट्रेड में देखना चाहेंगे?"
            : lang === "mr"
              ? "सध्या या प्रकारात कोणतेही सक्रिय काम उपलब्ध नाही. तुम्हाला इतर प्रकारची कामे पाहायची आहेत का?"
              : "No active jobs found matching that exact filter right now. Would you like to check nearby categories?";
        }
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
      } else if (toolName === "get_job_applicants") {
        const list = (toolResult.applicants || []).slice(0, 3).map((a) => `${a.workerName} (${a.jobTitle}, ${a.status})`).join("; ");
        reply = lang === "hi"
          ? `आपकी जॉब पोस्ट पर कुल ${toolResult.count} आवेदन हैं${list ? `: ${list}` : ""}।`
          : lang === "mr"
            ? `आपल्या जॉब पोस्टवर एकूण ${toolResult.count} अर्ज आहेत${list ? `: ${list}` : ""}.`
            : `You have ${toolResult.count} candidate application(s) across your postings${list ? `: ${list}` : ""}.`;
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

      const actionPayload = {
        type: toolName,
        data: toolResult,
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
        const data = await res.json();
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
