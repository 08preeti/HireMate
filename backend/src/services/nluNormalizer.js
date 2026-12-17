/**
 * Context-aware multilingual normalizer for HireMate JARVIS.
 * Handles common Hinglish/Hindi/English typing errors, speech-to-text artifacts,
 * and domain workflow detection without distorting trade names or locations.
 */

const EXACT_TYPO_MAP = new Map([
  ["muje", "mujhe"],
  ["muze", "mujhe"],
  ["mjhe", "mujhe"],
  ["mujhko", "mujhe"],
  ["muzeko", "mujhe"],
  ["apllication", "application"],
  ["applicaton", "application"],
  ["applikation", "application"],
  ["aplication", "application"],
  ["applicatin", "application"],
  ["applicatn", "application"],
  ["aply", "apply"],
  ["apli", "apply"],
  ["apllications", "applications"],
  ["applicatons", "applications"],
  ["applikations", "applications"],
  ["aplications", "applications"],
  ["applicatns", "applications"],
  ["respose", "response"],
  ["responce", "response"],
  ["respone", "response"],
  ["reponce", "response"],
  ["respons", "response"],
  ["responded", "responded"],
  ["replied", "replied"],
  ["sayam", "samay"],
  ["samy", "samay"],
  ["samai", "samay"],
  ["tyme", "time"],
  ["ligega", "lagega"],
  ["legega", "lagega"],
  ["lagenga", "lagega"],
  ["lgga", "lagega"],
  ["lagegi", "lagega"],
  ["pese", "paise"],
  ["paese", "paise"],
  ["rupye", "rupaye"],
  ["rupay", "rupaye"],
  ["rupee", "rupaye"],
  ["rupees", "rupaye"],
  ["dikao", "dikhao"],
  ["dikhaoo", "dikhao"],
  ["dikaho", "dikhao"],
  ["dikhayen", "dikhao"],
  ["btao", "batao"],
  ["btaiye", "batao"],
  ["bataiye", "batao"],
  ["batayiye", "batao"],
  ["jyada", "zyada"],
  ["jada", "zyada"],
  ["jyda", "zyada"],
  ["kb", "kab"],
  ["tk", "tak"],
  ["rha", "raha"],
  ["rhi", "rahi"],
  ["rhe", "rahe"],
  ["mze", "mujhe"],
  ["rupyee", "rupaye"],
  ["rupayee", "rupaye"],
  ["km", "kam"],
  ["subse", "sabse"],
  ["ayega", "aayega"],
  ["zaada", "zyada"],
  ["zyaada", "zyada"],
  ["konse", "kaunse"],
  ["konsi", "kaunsi"],
  ["konsa", "kaunsa"],
  ["kon", "kaun"],
  ["kese", "kaise"],
  ["kaese", "kaise"],
  ["kaisa", "kaisa"],
  ["aj", "aaj"],
  ["nokri", "naukri"],
  ["naukari", "naukri"],
  ["ktna", "kitna"],
  ["ktni", "kitni"],
  ["ktne", "kitne"],
  ["kitna", "kitna"],
  ["chahie", "chahiye"],
  ["chiye", "chahiye"],
  ["chaiye", "chahiye"],
  ["chhiye", "chahiye"],
  ["chahiye", "chahiye"],
  ["onwer", "owner"],
  ["ownr", "owner"],
  ["ownar", "owner"],
  ["employeer", "employer"],
  ["emplyer", "employer"],
  ["employr", "employer"],
  ["salery", "salary"],
  ["sallery", "salary"],
  ["salry", "salary"],
  ["salaray", "salary"],
  ["locaton", "location"],
  ["loction", "location"],
  ["locashan", "location"],
  ["dimand", "demand"],
  ["deemand", "demand"],
  ["detals", "details"],
  ["dtails", "details"],
  ["pendng", "pending"],
  ["panding", "pending"],
  ["accpt", "accept"],
  ["acept", "accept"],
  ["accep", "accept"],
  ["rejct", "reject"],
  ["riject", "reject"],
  ["confrm", "confirm"],
  ["confrim", "confirm"],
  ["staus", "status"],
  ["stts", "status"],
  ["statas", "status"],
  ["pahli", "pehli"],
  ["pahle", "pehle"],
  ["dusri", "doosri"],
  ["dusra", "doosra"],
  ["doosri", "doosri"],
  ["agge", "aage"],
  ["aage", "aage"],
  ["krdo", "kar do"],
  ["kardo", "kar do"],
  ["krna", "karna"],
  ["kro", "karo"],
  ["kr", "kar"],
  ["h", "hai"],
  ["hv", "have"],
  ["plz", "please"],
  ["pls", "please"],
  ["availble", "available"],
  ["availabel", "available"],
  ["avialable", "available"],
  ["jankari", "details"],
  ["jaankari", "details"],
  ["plumbr", "plumber"],
  ["plamber", "plumber"],
  ["penter", "painter"],
  ["paintar", "painter"],
  ["electrisian", "electrician"],
  ["electritian", "electrician"],
]);

/**
 * Normalize common spelling / STT mistakes using sentence context.
 * @param {string} raw
 * @returns {string}
 */
export function normalizeConversationalInput(raw) {
  const input = String(raw || "")
    .trim()
    .replace(/\s+/g, " ");
  if (!input) return "";

  let tokens = input.split(" ");
  tokens = tokens.map((tok) => {
    const clean = tok.toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
    if (!clean) return tok;

    // Preserve Devanagari/non-ASCII tokens untouched while cleaning punctuation around them
    if (EXACT_TYPO_MAP.has(clean)) {
      const replacement = EXACT_TYPO_MAP.get(clean);
      const prefix = tok.match(/^[^\p{L}\p{N}]+/u)?.[0] || "";
      const suffix = tok.match(/[^\p{L}\p{N}]+$/u)?.[0] || "";
      return `${prefix}${replacement}${suffix}`;
    }
    return tok;
  });

  let normalized = tokens.join(" ");

  // Contextual "replay/repy/rply" -> "reply" when talking about applications, owners, employers, or waiting
  normalized = normalized.replace(/\b(replay|repy|rply|replai)\b/gi, "reply");

  // Contextual "lga" after time/samay/kitna -> "lagega"
  normalized = normalized.replace(
    /\b(samay|time|kitna)\s+lga\b/gi,
    "$1 lagega",
  );

  // Contextual "kha" -> "kahan" (only as standalone word in query phrasing)
  normalized = normalized.replace(/\bkha\b/gi, "kahan");

  // Contextual "kam" -> "kaam" when referring to work/jobs, NOT when comparing salary ("sabse kam", "kam salary", "kam paise", "isse kam")
  normalized = normalized.replace(
    /\b(konse|kaunse|kaun|kahan|kha|area\s+me|area\s+mein|is|kis|naya|naye|nayi|nava|paas\s+me|paas\s+mein|accha|achha|bina|zyada|jast|saglyat|konte|konta)\s+kam\b/gi,
    "$1 kaam",
  );
  normalized = normalized.replace(
    /\bkam\s+(dikhao|dikha|chahiye|batao|milega|mil\s+raha|milta|mil\s+rha|hai\s+kya|ki\s+demand|ka\s+demand|ka\s+status|karna|zyada\s+mil|zyada\s+hai|zyada\s+hain|zyada|mile|konta|konte|jast)\b/gi,
    "kaam $1",
  );
  normalized = normalized.replace(/\bkam\s+zyada\s+mil/gi, "kaam zyada mil");
  // "mujhe kam dikhao" / "kam do"
  normalized = normalized.replace(/\b(mujhe|muze|muje)\s+kam\b/gi, "$1 kaam");

  // Contextual Devanagari work synonyms / common phrases normalization markers kept in text
  return normalized.replace(/\s+/g, " ").trim();
}

/**
 * Determine whether text belongs to HireMate domain workflows, analytics, or contextual follow-ups
 * so smalltalk dataset fuzzy matching never hijacks a real assistant query.
 * @param {string} normLower
 * @returns {boolean}
 */
export function isWorkflowOrDomainQuery(normLower) {
  return /(\b(confirm|apply|applied|application|applications|process|reply|response|owner|employer|contractor|step|status|rating|ratings|weather|salary|wage|paise|rupaye|demand|area|location|jagah|ilake|trade|category|plumber|painter|electrician|carpenter|mason|fitter|scaffolder|driver|gardener|gardner|cleaner|welder|mechanic|helper|cook|applicant|applicants|candidate|candidates|pending|accepted|confirmed|rejected|declined|active|inactive|posted|vacancies|vacancy|part\s*time|full\s*time|latest|details|overview|stats|briefing|profile|skills|experience|samay|time|lagega|kaam|jobs?|naukri|uska|uski|uske|usko|iska|iski|iske|isko|pehli|doosri|dusri|wahan|isse|sirf|dono|sabse|highest|lowest)\b|काम|नौकरी|आवेदन|सैलरी|पगार|वेतन|डिमांड|मांग|मालिक|ठेकेदार|रिप्लाई|जवाब|समय|स्टेटस|डिटेल्स|एरिया|इलाका|लोकेशन|अर्ज|पगार|कितना|कितनी|कितने|उसका|उसकी|पहली|दूसरी|अधिक|ज्यादा)/iu.test(
    normLower,
  );
}
