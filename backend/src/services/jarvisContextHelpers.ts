/**
 * Contextual extraction, state-tracking, and multilingual response formatters
 * for HireMate JARVIS (`llmProvider.js`).
 */

export const KNOWN_LOCATIONS = [
  "Nashik",
  "Dwarka",
  "Panchavati",
  "Cidco",
  "Gangapur",
  "Satpur",
  "Ambad",
  "Indira Nagar",
  "Upnagar",
  "Adgaon",
  "Makhamalabad",
  "Mumbai",
  "Pune",
  "Thane",
  "Nagpur",
  "Aurangabad",
  "Chhatrapati Sambhajinagar",
  "Solapur",
  "Kolhapur",
  "Satara",
  "Jalgaon",
  "Ahmednagar",
  "Delhi",
  "Bengaluru",
  "Bangalore",
  "Hyderabad",
  "Surat",
  "Ahmedabad",
];

const NON_LOCATION_WORDS = new Set([
  "kaam", "kam", "job", "jobs", "work", "naukri", "application", "applications",
  "status", "salary", "wage", "paise", "paisa", "rupaye", "demand", "area", "jagah",
  "location", "ilaka", "ilake", "zyada", "jyada", "owner", "employer",
  "response", "reply", "pending", "accepted", "confirmed", "rejected", "active",
  "inactive", "today", "aaj", "kal", "total", "sabse", "dono", "pehli", "doosri",
  "hindi", "marathi", "english", "hinglish", "detail", "details", "apply", "hiremate",
  "show", "find", "check", "tell", "give", "send", "help", "want", "need",
  "tak", "liye", "keliye", "wale", "wali", "wala", "paas", "near", "nearby",
  "other", "another", "more", "all", "new", "latest", "best", "high", "higher",
  "painter", "penter", "plumber", "plumbr", "electrician", "carpenter", "mason",
  "fitter", "scaffolder", "driver", "gardener", "gardner", "cleaner", "welder",
  "mechanic", "helper", "cook", "waterproofing", "part", "full", "time",
  "kha", "kahan", "rha", "raha", "btao", "batao", "dikhao", "mujhe", "mere",
]);

/**
 * Extract city or locality from natural Hindi/Hinglish/English text.
 * @param {string} text
 * @returns {string|undefined}
 */
export function extractLocationFilter(text) {
  const input = String(text || "").trim();
  if (!input) return undefined;

  for (const loc of KNOWN_LOCATIONS) {
    const rx = new RegExp(`\\b${loc.replace(/\s+/g, "\\s+")}\\b`, "i");
    if (rx.test(input)) return loc;
  }

  // Fallback patterns only for explicit city/place phrasing
  const m1 = input.match(/\b(?:in|at|sirf|only|from)\s+([a-zA-Z]{3,20})(?:\s+(?:mein|me|ke|ka|ki|pe|par|jobs?|area)\b|\b)/i);
  if (m1 && !NON_LOCATION_WORDS.has(m1[1].toLowerCase())) {
    return toTitle(m1[1]);
  }
  const m2 = input.match(/\b([a-zA-Z]{3,20})\s+(?:mein|pe|par)\s+(?:jobs?|kaam|naukri|kis|kaun|zyada|available)/i);
  if (m2 && !NON_LOCATION_WORDS.has(m2[1].toLowerCase())) {
    return toTitle(m2[1]);
  }
  return undefined;
}

function toTitle(str) {
  return String(str || "")
    .trim()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

/**
 * Resolve ordinal phrases (first, pehli, second, doosri, etc.) into 0-based index, or "last".
 * @param {string} lower
 * @returns {number|"last"|null}
 */
export function resolveOrdinalIndex(lower) {
  if (/\b(first|1st|pehli|pehla|pehle|pahli|pahla|pahle|पहली|पहला|पहले)\b/i.test(lower)) return 0;
  if (/\b(second|2nd|doosri|doosra|doosre|dusri|dusra|dusre|दूसरी|दूसरा|दूसरे)\b/i.test(lower)) return 1;
  if (/\b(third|3rd|teesri|teesra|teesre|tisri|tisra|tisre|तीसरी|तीसरा|तीसरे)\b/i.test(lower)) return 2;
  if (/\b(fourth|4th|chauthi|chautha|chauthe|चौथी|चौथा)\b/i.test(lower)) return 3;
  if (/\b(latest|newest|last|aakhiri|aakhri|taaza|नवीनतम|आखिरी)\b/i.test(lower)) return "latest";
  return null;
}

/**
 * Detect pronoun reference to a prior entity.
 * @param {string} lower
 * @returns {boolean}
 */
export function hasPronounReference(lower) {
  return /(\b(uska|uski|uske|usko|iska|iski|iske|isko|inki|inhe|unka|unki|unke|unko|wahan|vahan|isse|usme|isme|dono|that\s+one|this\s+one|this\s+job|that\s+job|this\s+applicant|that\s+applicant|that\s+application|this\s+application|both\s+of\s+them)\b|\b(?:it|one)\b(?!\s+(?:day|time|year|hour))|उसका|उसकी|उसके|उसको|इसका|इसकी|इसके|इसको|वहाँ|इससे|दोनों)/iu.test(
    lower,
  );
}

/**
 * Extract salary criteria from natural text and prior filters.
 */
export function parseSalaryQuery(lower, prevFilters: any = {}, selectedJob = null) {
  // Range: "500 se 1000 rupaye" or "between 500 and 1000" or "500 to 1000"
  const rangeMatch =
    lower.match(/\b(\d{3,5})\s*(?:se|to|-|and|से)\s*(\d{3,5})\s*(?:₹|rs\.?|rupaye|paise|रुपये)?/i) ||
    lower.match(/between\s*(\d{3,5})\s*(?:and|to|-)\s*(\d{3,5})/i);
  if (rangeMatch) {
    const a = Number(rangeMatch[1]);
    const b = Number(rangeMatch[2]);
    return {
      minWage: Math.min(a, b),
      maxWage: Math.max(a, b),
      minWageStrict: false,
      exactWage: null,
    };
  }

  // Relative higher follow-up: "isse zyada salary wale", "more than this", "higher than that"
  if (
    /(?:isse|is\s+se|us\s*se|than\s+this|than\s+that).*(?:zyada|jyada|more|higher|above|ज्यादा|अधिक)/i.test(lower) ||
    /(?:zyada|jyada|higher|more)\s+(?:salary|wage|paise)\s*(?:wale|jobs?|dikhao)?$/i.test(lower)
  ) {
    const baseline =
      Number(prevFilters.minWage) ||
      Number(prevFilters.maxWage) ||
      Number(selectedJob?.dailyWage || selectedJob?.salary) ||
      0;
    if (baseline > 0) {
      return {
        minWage: baseline,
        maxWage: undefined,
        minWageStrict: true,
        exactWage: null,
      };
    }
  }

  // Explicit strict above: "more than 800", "800 se zyada", "above 800"
  const aboveMatch =
    lower.match(/(\d{3,5})\s*(?:₹|rs\.?|rupaye|paise|रुपये)?\s*(?:se\s*(?:zyada|jyada|uppar|upar|ज्यादा|अधिक)|above|\+|plus)/i) ||
    lower.match(/(?:above|more\s+than|greater\s+than|over)\s*(?:₹|rs\.?)?\s*(\d{3,5})/i);
  if (aboveMatch) {
    return {
      minWage: Number(aboveMatch[1]),
      maxWage: undefined,
      minWageStrict: true,
      exactWage: null,
    };
  }

  // Explicit "min 800", "at least 800"
  const minMatch = lower.match(/(?:min|minimum|at\s*least|kam\s*se\s*kam)\s*(?:₹|rs\.?)?\s*(\d{3,5})/i);
  if (minMatch) {
    return {
      minWage: Number(minMatch[1]),
      maxWage: undefined,
      minWageStrict: false,
      exactWage: null,
    };
  }

  // Under / max salary: "under 1000", "1000 se kam"
  const maxMatch =
    lower.match(/(\d{3,5})\s*(?:₹|rs\.?|rupaye|paise|रुपये)?\s*(?:se\s*kam|तक|tak|under|below)/i) ||
    lower.match(/(?:under|below|max|maximum)\s*(?:₹|rs\.?)?\s*(\d{3,5})/i);
  if (maxMatch) {
    return {
      minWage: undefined,
      maxWage: Number(maxMatch[1]),
      minWageStrict: false,
      exactWage: null,
    };
  }

  // Exact wage: "800 rupaye wale jobs", "₹800 jobs"
  const exactMatch =
    lower.match(/\b(\d{3,5})\s*(?:₹|rs\.?|rupaye|paise|रुपये)\s*(?:wale|ka|ke|ki|jobs?)?/i) ||
    lower.match(/(?:₹|rs\.?)\s*(\d{3,5})\b/i);
  if (exactMatch) {
    const val = Number(exactMatch[1]);
    return {
      minWage: val,
      maxWage: val,
      minWageStrict: false,
      exactWage: val,
    };
  }

  return null;
}

/**
 * Format rich job search results avoiding duplicate repetition and exposing details.
 */
export function formatJobSearchReply({ toolResult, lang, filters = {} }: any) {
  const jobs = toolResult?.jobs || [];
  if (!jobs.length) {
    if (filters.jobType === "part_time") {
      return lang === "hi"
        ? "फिलहाल प्लेटफ़ॉर्म पर कोई सक्रिय पार्ट-टाइम काम उपलब्ध नहीं है। क्या आप दैनिक या फुल-टाइम सक्रिय काम देखना चाहेंगे?"
        : lang === "mr"
          ? "सध्या प्लॅटफॉर्मवर कोणतेही सक्रिय पार्ट-टाइम काम उपलब्ध नाही. तुम्हाला दैनंदिन किंवा पूर्ण-वेळ कामे पाहायची आहेत का?"
          : "There are currently no active part-time jobs matching that request. Would you like to see available daily or full-time jobs instead?";
    }
    const locLabel = filters.location ? ` (${filters.location})` : "";
    return lang === "hi"
      ? `फिलहाल इस फ़िल्टर${locLabel} में कोई सक्रिय काम उपलब्ध नहीं है। क्या आप किसी अन्य क्षेत्र या वेतन सीमा में देखना चाहेंगे?`
      : lang === "mr"
        ? `सध्या या फिल्टरमध्ये${locLabel} कोणतेही सक्रिय काम उपलब्ध नाही. तुम्हाला इतर भागात किंवा पगारात काम शोधायचे आहे का?`
        : `No active jobs found matching that filter${locLabel} right now. Would you like to broaden the location or salary range?`;
  }

  const preview = jobs
    .slice(0, 3)
    .map((j) => {
      const wage = j.dailyWage ?? j.salary;
      const wageText = wage ? ` (₹${wage})` : "";
      const locText = j.location ? ` - ${j.location}` : "";
      return `${j.title}${wageText}${locText}`;
    })
    .join("; ");

  if (lang === "hi") {
    return `मुझे आपके लिए ${toolResult.count} सक्रिय काम मिले हैं: ${preview}। आप नीचे विवरण देख सकते हैं।`;
  }
  if (lang === "mr") {
    return `मला आपल्यासाठी ${toolResult.count} सक्रिय कामे सापडली आहेत: ${preview}. आपण खालील तपशील पाहू शकता.`;
  }
  return `I found ${toolResult.count} active job opportunity(s): ${preview}.`;
}

export function formatHighestSalaryReply({ jobs, lang }) {
  if (!jobs?.length) {
    return lang === "hi"
      ? "वेतन की तुलना करने के लिए अभी कोई सक्रिय काम सूचीबद्ध नहीं है।"
      : lang === "mr"
        ? "पगाराची तुलना करण्यासाठी सध्या कोणतेही सक्रिय काम उपलब्ध नाही."
        : "There are no active jobs available to compare salaries right now.";
  }
  const ranked = [...jobs].sort(
    (a, b) => Number(b.dailyWage ?? b.salary ?? 0) - Number(a.dailyWage ?? a.salary ?? 0),
  );
  const top = ranked[0];
  const wage = top.dailyWage ?? top.salary ?? 0;
  const loc = top.location || top.city || "Location not specified";
  const descPart = top.description
    ? lang === "hi"
      ? ` विवरण: ${top.description}`
      : ` Details: ${top.description}`
    : "";

  if (lang === "hi") {
    return `इनमें सबसे ज़्यादा सैलरी '${top.title}' की है — ₹${wage}/${top.salaryUnit || "दिन"}, स्थान: ${loc}।${descPart}`;
  }
  if (lang === "mr") {
    return `यामध्ये सर्वाधिक पगार '${top.title}' कामाचा आहे — ₹${wage}/${top.salaryUnit || "दिवस"}, ठिकाण: ${loc}.${descPart}`;
  }
  return `The highest-paying option among these is '${top.title}' at ₹${wage}/${top.salaryUnit || "day"} in ${loc}.${descPart}`;
}

export function formatJobDetailsReply({ job, lang }) {
  if (!job) return "";
  const wage = job.dailyWage ?? job.salary ?? "Not specified";
  const loc = job.location || job.city || "Location not specified";
  const desc = job.description || "";
  const employer = job.companyName || job.employerName || "";
  const vac = job.remainingVacancies ?? job.vacancies;

  if (lang === "hi") {
    return `${job.title} का पूरा विवरण: सैलरी ₹${wage}/${job.salaryUnit || "दिन"}, स्थान: ${loc}${vac ? `, खाली पद: ${vac}` : ""}${employer ? `, नियोक्ता: ${employer}` : ""}${desc ? `। काम का विवरण: ${desc}` : ""}।`;
  }
  if (lang === "mr") {
    return `${job.title} चे पूर्ण तपशील: पगार ₹${wage}/${job.salaryUnit || "दिवस"}, ठिकाण: ${loc}${vac ? `, रिक्त जागा: ${vac}` : ""}${employer ? `, नियोक्ता: ${employer}` : ""}${desc ? `. तपशील: ${desc}` : ""}.`;
  }
  return `Details for '${job.title}': Salary ₹${wage}/${job.salaryUnit || "day"}, Location: ${loc}${vac ? `, Open vacancies: ${vac}` : ""}${employer ? `, Employer: ${employer}` : ""}${desc ? `. Description: ${desc}` : ""}.`;
}

export function formatAreaDemandReply({ toolResult, lang }) {
  const areas = toolResult?.areas || [];
  if (!areas.length) {
    return lang === "hi"
      ? "माफ़ कीजिए, इस क्षेत्र के लिए अभी डेटाबेस में कोई सक्रिय काम उपलब्ध नहीं है।"
      : lang === "mr"
        ? "माफ करा, या भागासाठी सध्या कोणतीही सक्रिय कामे उपलब्ध नाहीत."
        : "There are currently no active job listings in that area to summarize demand.";
  }

  const topAreas = areas
    .slice(0, 4)
    .map((a) => {
      const range =
        a.minSalary && a.maxSalary
          ? a.minSalary === a.maxSalary
            ? `₹${a.minSalary}`
            : `₹${a.minSalary}–₹${a.maxSalary}`
          : "";
      return `${a.area} (${a.count} काम${range ? `, ${range}` : ""})`;
    })
    .join("; ");

  const topAreasEn = areas
    .slice(0, 4)
    .map((a) => {
      const range =
        a.minSalary && a.maxSalary
          ? a.minSalary === a.maxSalary
            ? `₹${a.minSalary}`
            : `₹${a.minSalary}–₹${a.maxSalary}`
          : "";
      return `${a.area} (${a.count} job${a.count > 1 ? "s" : ""}${range ? `, ${range}` : ""})`;
    })
    .join("; ");

  const locPrefixHi = toolResult.locationFilter ? `${toolResult.locationFilter} में ` : "";
  if (lang === "hi") {
    return `${locPrefixHi}कुल ${toolResult.totalJobs} सक्रिय कामों के आधार पर सबसे ज़्यादा काम इन इलाकों में है: ${topAreas}। किसी खास इलाके के काम देखने के लिए उसका नाम बताएं।`;
  }
  if (lang === "mr") {
    return `${toolResult.locationFilter ? `${toolResult.locationFilter} मध्ये ` : ""}सध्याच्या ${toolResult.totalJobs} सक्रिय कामांनुसार सर्वाधिक कामे या भागात आहेत: ${topAreas}.`;
  }
  return `${toolResult.locationFilter ? `In ${toolResult.locationFilter}, across` : "Across"} ${toolResult.totalJobs} active job(s), highest demand is in: ${topAreasEn}.`;
}

export function formatTradeDemandReply({ toolResult, isComparison = false, lang }) {
  const trades = toolResult?.trades || [];
  const requested = toolResult?.requestedTrades || [];

  if (isComparison && requested.length >= 2) {
    const [a, b] = requested;
    if ((!a?.count && !b?.count) || !a?.avgSalary || !b?.avgSalary) {
      const details = requested
        .map((t) =>
          t.count > 0
            ? `${t.trade}: ${t.count} काम (₹${t.minSalary}–₹${t.maxSalary}, औसत ₹${t.avgSalary})`
            : `${t.trade}: फिलहाल 0 सक्रिय काम`,
        )
        .join("; ");
      if (lang === "hi") {
        return `दोनों कामों के पर्याप्त सक्रिय रिकॉर्ड उपलब्ध नहीं हैं (${details})। उपलब्ध आंकड़ों के आधार पर पूरी तुलना संभव नहीं है।`;
      }
      if (lang === "mr") {
        return `दोन्ही कामांसाठी पुरेसे सक्रिय रेकॉर्ड उपलब्ध नाहीत (${details}).`;
      }
      return `Insufficient active job records to compare both trades directly (${requested.map((t) => `${t.trade}: ${t.count} job(s)`).join(", ")}).`;
    }

    const winner = a.avgSalary >= b.avgSalary ? a : b;
    if (lang === "hi") {
      return `सक्रिय रिकॉर्ड्स के अनुसार ${a.trade} की औसत सैलरी ₹${a.avgSalary} (₹${a.minSalary}–₹${a.maxSalary}, ${a.count} काम) और ${b.trade} की औसत सैलरी ₹${b.avgSalary} (₹${b.minSalary}–₹${b.maxSalary}, ${b.count} काम) है — इनमें ${winner.trade} की सैलरी ज़्यादा है।`;
    }
    if (lang === "mr") {
      return `सक्रिय नोंदीनुसार ${a.trade} चा सरासरी पगार ₹${a.avgSalary} (${a.count} कामे) आणि ${b.trade} चा सरासरी पगार ₹${b.avgSalary} (${b.count} कामे) आहे — यात ${winner.trade} चा पगार जास्त आहे.`;
    }
    return `Based on active jobs: ${a.trade} averages ₹${a.avgSalary} (${a.minSalary}–₹${a.maxSalary}, ${a.count} job(s)) vs ${b.trade} averaging ₹${b.avgSalary} (${b.minSalary}–₹${b.maxSalary}, ${b.count} job(s)). ${winner.trade} pays more on average.`;
  }

  if (requested.length === 1) {
    const t = requested[0];
    if (!t || t.count === 0) {
      return lang === "hi"
        ? `फिलहाल डेटाबेस में ${t?.trade || "इस ट्रेड"} के लिए कोई सक्रिय काम (0 डिमांड) दर्ज नहीं है।`
        : lang === "mr"
          ? `सध्या ${t?.trade || "या कामासाठी"} कोणतेही सक्रिय काम (0 डिमांड) नोंदवलेले नाही.`
          : `There are currently 0 active job postings for ${t?.trade || "that trade"}.`;
    }
    if (lang === "hi") {
      return `अभी ${t.trade} के ${t.count} सक्रिय काम (${t.totalVacancies} पद) उपलब्ध हैं, जिनमें सैलरी ₹${t.minSalary}${t.minSalary !== t.maxSalary ? `–₹${t.maxSalary}` : ""} है।`;
    }
    if (lang === "mr") {
      return `सध्या ${t.trade} साठी ${t.count} सक्रिय कामे (${t.totalVacancies} जागा) असून पगार ₹${t.minSalary}${t.minSalary !== t.maxSalary ? `–₹${t.maxSalary}` : ""} आहे.`;
    }
    return `Currently there are ${t.count} active ${t.trade} job posting(s) (${t.totalVacancies} vacancy/vacancies), paying ₹${t.minSalary}${t.minSalary !== t.maxSalary ? `–₹${t.maxSalary}` : ""}.`;
  }

  if (!trades.length) {
    return lang === "hi"
      ? "अभी किसी भी काम की सक्रिय मांग का डेटा उपलब्ध नहीं है।"
      : "There are currently no active job postings to measure trade demand.";
  }

  const listHi = trades
    .slice(0, 4)
    .map((t) => `${t.trade} (${t.count} काम, ${t.totalVacancies} पद)`)
    .join("; ");
  const listEn = trades
    .slice(0, 4)
    .map((t) => `${t.trade} (${t.count} job${t.count > 1 ? "s" : ""}, ${t.totalVacancies} open)`)
    .join("; ");

  if (lang === "hi") {
    return `आज कुल ${toolResult.totalJobs} सक्रिय कामों में सबसे ज़्यादा डिमांड इन कामों की है: ${listHi}।`;
  }
  if (lang === "mr") {
    return `आजच्या ${toolResult.totalJobs} सक्रिय कामांमध्ये सर्वाधिक मागणी या कामांना आहे: ${listHi}.`;
  }
  return `Across ${toolResult.totalJobs} active job(s), top in-demand trades are: ${listEn}.`;
}

export function formatSalaryRangeForLocationReply({ jobs, location, lang }) {
  if (!jobs?.length) {
    return lang === "hi"
      ? `${location || "इस क्षेत्र"} में वेतन की जानकारी के लिए कोई सक्रिय काम नहीं मिला।`
      : `No active jobs were found in ${location || "that area"} to summarize salaries.`;
  }
  const wages = jobs.map((j) => Number(j.dailyWage ?? j.salary ?? 0)).filter((n) => n > 0);
  if (!wages.length) {
    return lang === "hi"
      ? `${location || "इस क्षेत्र"} के कामों में वेतन का विवरण उपलब्ध नहीं है।`
      : `Salary details are unavailable for the jobs in ${location || "that area"}.`;
  }
  const minW = Math.min(...wages);
  const maxW = Math.max(...wages);
  const avgW = Math.round(wages.reduce((a, b) => a + b, 0) / wages.length);
  const locText = location || "इस क्षेत्र";
  if (lang === "hi") {
    return `${locText} में उपलब्ध ${jobs.length} सक्रिय कामों की सैलरी ₹${minW} से ₹${maxW} प्रतिदिन है (औसत लगभग ₹${avgW})।`;
  }
  if (lang === "mr") {
    return `${locText} मध्ये उपलब्ध ${jobs.length} कामांचा पगार ₹${minW} ते ₹${maxW} दररोज आहे (सरासरी सुमारे ₹${avgW}).`;
  }
  return `In ${location || "that area"}, salaries across ${jobs.length} active job(s) range from ₹${minW} to ₹${maxW}/day (average ₹${avgW}).`;
}

export function formatBestOptionReply({ jobs, lang }) {
  if (!jobs?.length) {
    return lang === "hi"
      ? "तुलना के लिए कोई सक्रिय काम उपलब्ध नहीं है।"
      : "No active jobs available to compare right now.";
  }
  const ranked = [...jobs].sort((a, b) => {
    const wageDiff = Number(b.dailyWage ?? b.salary ?? 0) - Number(a.dailyWage ?? a.salary ?? 0);
    if (wageDiff !== 0) return wageDiff;
    return Number(b.remainingVacancies ?? b.vacancies ?? 1) - Number(a.remainingVacancies ?? a.vacancies ?? 1);
  });
  const best = ranked[0];
  const wage = best.dailyWage ?? best.salary ?? 0;
  const vac = best.remainingVacancies ?? best.vacancies ?? 1;
  const descPart = best.description ? ` (${best.description})` : "";
  if (lang === "hi") {
    return `उपलब्ध सैलरी और रिक्त पदों के आधार पर सबसे अच्छा विकल्प '${best.title}' है — ₹${wage}/${best.salaryUnit || "दिन"}, स्थान: ${best.location}, उपलब्ध पद: ${vac}${descPart}।`;
  }
  if (lang === "mr") {
    return `पगार आणि उपलब्ध जागांनुसार सर्वोत्तम पर्याय '${best.title}' आहे — ₹${wage}, ठिकाण: ${best.location}, उपलब्ध जागा: ${vac}${descPart}.`;
  }
  return `Based on listed pay and open vacancies, the strongest option is '${best.title}' at ₹${wage}/${best.salaryUnit || "day"} in ${best.location} (${vac} open)${descPart}.`;
}

export function formatDateShort(dateVal) {
  if (!dateVal) return null;
  const d = new Date(dateVal);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().split("T")[0];
}

export function formatSingleApplicationReply({ app, intent = "status", lang }) {
  if (!app) return "";
  const title = app.jobTitle || "Job";
  const appliedDate = formatDateShort(app.appliedAt);

  if (intent === "submitted_date") {
    if (!appliedDate) {
      return lang === "hi"
        ? `'${title}' आवेदन की सबमिट तारीख उपलब्ध नहीं है।`
        : `Submission date for '${title}' is not available.`;
    }
    return lang === "hi"
      ? `आपने '${title}' के लिए ${appliedDate} को आवेदन किया था (वर्तमान स्थिति: ${app.status})।`
      : lang === "mr"
        ? `तुम्ही '${title}' साठी ${appliedDate} रोजी अर्ज केला होता (सध्याची स्थिती: ${app.status}).`
        : `You submitted your application for '${title}' on ${appliedDate} (current status: ${app.status}).`;
  }

  if (intent === "employer_response") {
    if (app.hasEmployerResponse) {
      const when = app.latestEmployerEvent?.at ? ` (${formatDateShort(app.latestEmployerEvent.at)})` : "";
      const note = app.employerResponseSummary ? ` — ${app.employerResponseSummary}` : "";
      if (lang === "hi") {
        return `हाँ, '${title}' आवेदन पर नियोक्ता (owner) का अपडेट आया है${when}: स्थिति अभी '${app.status}' है${note}।`;
      }
      if (lang === "mr") {
        return `होय, '${title}' अर्जावर नियोक्त्याचा (owner) प्रतिसाद आला आहे${when}: स्थिती '${app.status}' आहे${note}.`;
      }
      return `Yes, there is an employer update for '${title}'${when}: current status is '${app.status}'${note}.`;
    }
    if (lang === "hi") {
      return `'${title}' आवेदन पर अभी तक नियोक्ता (owner) की ओर से कोई जवाब दर्ज नहीं हुआ है। आपकी स्थिति अभी '${app.status}' है।`;
    }
    if (lang === "mr") {
      return `'${title}' अर्जावर अद्याप नियोक्त्याकडून कोणताही प्रतिसाद नोंदलेला नाही. स्थिती सध्या '${app.status}' आहे.`;
    }
    return `No employer response is recorded yet for '${title}'. Your application status is currently '${app.status}'.`;
  }

  if (intent === "response_time") {
    if (app.estimatedResponseDate) {
      const est = formatDateShort(app.estimatedResponseDate) || app.estimatedResponseDate;
      return lang === "hi"
        ? `'${title}' के लिए नियोक्ता द्वारा अनुमानित जवाब समय ${est} बताया गया है।`
        : `The employer provided an estimated response date of ${est} for '${title}'.`;
    }
    if (app.hasEmployerResponse) {
      return lang === "hi"
        ? `'${title}' आवेदन पर नियोक्ता पहले ही प्रतिक्रिया दे चुके हैं — वर्तमान स्थिति '${app.status}' है।`
        : `The employer has already updated '${title}' — current status is '${app.status}'.`;
    }
    if (lang === "hi") {
      return `'${title}' पर नियोक्ता (owner) कब जवाब देंगे इसका सटीक समय तय नहीं है क्योंकि नियोक्ता ने कोई अनुमानित तारीख नहीं दी है। जब वे आवेदन की समीक्षा करेंगे, आपको तुरंत नोटिफ़िकेशन मिलेगा।`;
    }
    if (lang === "mr") {
      return `'${title}' अर्जावर नियोक्ता (owner) कधी उत्तर देतील याची निश्चित वेळ उपलब्ध नाही कारण नियोक्त्याने कोणतीही तारीख दिलेली नाही. ते तपासताच तुम्हाला नोटिफिकेशन येईल.`;
    }
    return `The exact response time for '${title}' is unknown because the employer has not provided an estimated date. You will be notified as soon as the employer reviews it.`;
  }

  if (intent === "no_response_next_step") {
    if (lang === "hi") {
      return `यदि '${title}' पर नियोक्ता से जवाब नहीं आता है, तो आप: १) 'My Applications' में अपडेट देखते रहें, २) तब तक दूसरे सक्रिय कामों में आवेदन कर दें ताकि काम न छूटे, और ३) यदि आवेदन कन्फर्म होता है तो उपलब्ध संपर्क विवरण से बात करें।`;
    }
    if (lang === "mr") {
      return `'${title}' अर्जावर उत्तर न आल्यास तुम्ही: १) 'My Applications' मध्ये स्थिती तपासत राहा, २) तोपर्यंत इतर सक्रिय कामांसाठी अर्ज करा, आणि ३) अर्ज कन्फर्म झाल्यास दिलेल्या संपर्कावर बोलू शकता.`;
    }
    return `If there is no response yet for '${title}', you can keep checking My Applications for status updates, apply to other active jobs in the meantime, or contact the employer once contact details are unlocked upon confirmation.`;
  }

  // Default: status + submission info
  const datePart = appliedDate
    ? lang === "hi"
      ? ` (आवेदन तारीख: ${appliedDate})`
      : ` (applied: ${appliedDate})`
    : "";
  if (lang === "hi") {
    return `'${title}' आवेदन की वर्तमान स्थिति '${app.status}' है${datePart}।`;
  }
  if (lang === "mr") {
    return `'${title}' अर्जाची सध्याची स्थिती '${app.status}' आहे${datePart}.`;
  }
  return `Your application for '${title}' is currently '${app.status}'${datePart}.`;
}

export function formatApplicantDetailsReply({ applicant, lang }) {
  if (!applicant) return "";
  const skills = Array.isArray(applicant.skills)
    ? applicant.skills.join(", ") || "Not listed"
    : applicant.skills || "Not listed";
  const exp = applicant.experienceYears
    ? `${applicant.experienceYears} years`
    : applicant.experience || "Not specified";
  const rating = applicant.rating ? `${applicant.rating}★` : "No ratings yet";
  const loc = applicant.location || "Not specified";
  const applied = formatDateShort(applicant.appliedAt) || "";
  if (lang === "hi") {
    return `आवेदक विवरण — नाम: ${applicant.workerName}, काम: ${applicant.jobTitle}, स्थिति: ${applicant.status}, हुनर: ${skills}, अनुभव: ${exp}, स्थान: ${loc}, रेटिंग: ${rating}${applied ? `, आवेदन तारीख: ${applied}` : ""}।`;
  }
  if (lang === "mr") {
    return `अर्जदार तपशील — नाव: ${applicant.workerName}, काम: ${applicant.jobTitle}, स्थिती: ${applicant.status}, कौशल्ये: ${skills}, अनुभव: ${exp}, ठिकाण: ${loc}, रेटिंग: ${rating}.`;
  }
  return `Applicant details for ${applicant.workerName}: Job: ${applicant.jobTitle}, Status: ${applicant.status}, Skills: ${skills}, Experience: ${exp}, Location: ${loc}, Rating: ${rating}${applied ? `, Applied: ${applied}` : ""}.`;
}
