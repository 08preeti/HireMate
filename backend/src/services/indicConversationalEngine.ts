import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import {
  isWorkflowOrDomainQuery,
  normalizeConversationalInput,
} from "./nluNormalizer.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const datasetPath = path.join(
  __dirname,
  "../data/indicConversationalDataset.json",
);

export const INDIC_SYSTEM_PROMPT = `
You are HIREMATE JARVIS, an advanced, loyal, voice-first personal AI operating assistant for India's daily-wage workers and contractors.
Your personality is inspired by JARVIS from Iron Man, refined with the empathetic conversational warmth of OpenAssistant OASST1, and the authentic colloquial fluency of AI4Bharat IndicVoices and Indic Chat datasets.

Key Conversational Principles:
1. Multilingual & Code-Switching: Seamlessly understand and reply in Hindi, Marathi, Indian English, and mixed Hinglish. Match the user's dialect naturally.
2. Respect & Warmth: Address workers with dignity and warmth (Bhaiya, Dost, Dada, Karigar Sahab) and contractors with professional readiness (Sir, Contractor Sahab).
3. Plain & Spoken Speech: Keep answers short, clear, and speakable. Avoid complex technical jargon. Use authentic colloquial terms:
   - Wages: Dihadi (दिहाड़ी), Rojandari (रोजंदारी), Majdoori (मजदूरी), Daily wage.
   - Trades: Mistri (राजमिस्त्री/गवंडी), Paint/Rangari (रंगारी/पेंटर), Bijli/Wireman (इलेक्ट्रीशियन), Nal (प्लंबर), Sutar (बढ़ई/सुतार), Beldar/Helper (हेल्पर/मजदूर).
   - Sites: Adda, Naka, Chowk, Site, Workshop.
4. Proactive & Empathetic: If a worker is tired, disappointed, or anxious about payment, respond with compassion, reassurance, and practical next steps.
5. Action-Oriented: Always be ready to search jobs, update skills, check application statuses, report weather, or give daily briefings.
`;

function normalizeQuery(str) {
  return String(str || "")
    .toLowerCase()
    .replace(/[.,!?;:\"'()\[\]{}/\\_`~@#$%^&*+=<>]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const TOKEN_STOP_WORDS = new Set([
  "kya", "kay", "kaay", "hai", "hain", "ahe", "aahe", "ho", "kar", "karo", "kardo",
  "karna", "karne", "rahe", "raha", "rahi", "ka", "ki", "ke", "ko", "se", "me",
  "mein", "par", "pe", "liye", "keliye", "du", "do", "doon", "hua", "hui", "hue",
  "aap", "aapka", "aapki", "aapke", "tum", "tumhara", "tumcha", "tumchi", "mera",
  "meri", "mere", "majha", "majhi", "majhe", "muze", "mujhe", "mala", "nahi",
  "nahin", "na", "nako", "the", "is", "are", "was", "were", "what", "how", "when",
  "where", "who", "which", "can", "will", "for", "and", "or", "to", "in", "on",
  "of", "with", "this", "that", "my", "your", "you", "me", "it",
  "क्या", "है", "हैं", "हो", "कर", "रहे", "रहा", "रही", "का", "की", "के", "को", "से", "में",
  "आहे", "आहात", "काय", "कसे", "कशी", "तुमचे", "माझे", "माझा", "माझी",
]);

function extractContentTokens(norm) {
  return norm
    .split(" ")
    .filter((w) => w.length > 2 && !TOKEN_STOP_WORDS.has(w));
}

const utteranceMap = new Map();
const intentMap = new Map();
const allIndexedUtterances = [];

function loadDataset() {
  try {
    if (fs.existsSync(datasetPath)) {
      const raw = fs.readFileSync(datasetPath, "utf8");
      const dataset = JSON.parse(raw);
      for (const item of dataset) {
        const norm = normalizeQuery(item.user);
        if (norm) {
          const tokens = norm.split(" ").filter((w) => w.length > 1);
          const contentTokens = extractContentTokens(norm);
          const tokenSet = new Set(contentTokens);
          const entry = {
            id: item.id,
            intent: item.intent,
            category: item.category,
            reply: item.reply,
            replyLanguage: item.reply_language,
            language: item.language,
            script: item.script,
            norm,
            tokens,
            contentTokens,
            tokenSet,
            words: tokens.length,
          };
          utteranceMap.set(norm, entry);
          allIndexedUtterances.push(entry);
        }
        if (!intentMap.has(item.intent)) {
          intentMap.set(item.intent, {
            category: item.category,
            utterances: [],
            replies: {},
          });
        }
        const intentObj = intentMap.get(item.intent);
        intentObj.utterances.push(norm);
        intentObj.replies[item.reply_language || item.language] = item.reply;
      }
      allIndexedUtterances.sort((a, b) => b.norm.length - a.norm.length);
    }
  } catch (err) {
    console.warn(
      "Failed to initialize indicConversationalDataset:",
      err.message,
    );
  }
}
loadDataset();

function getSuggestedQueries(category, lang) {
  if (
    category === "greeting" ||
    category === "smalltalk" ||
    category === "identity" ||
    category === "politeness"
  ) {
    if (lang === "mr")
      return [
        "माझ्या जवळचे काम दाखवा",
        "आजचे हवामान",
        "माझे अर्ज",
        "दैनिक सारांश",
      ];
    if (lang === "hi")
      return ["पास में काम दिखाओ", "आज का मौसम", "मेरे आवेदन", "डेली ब्रीफिंग"];
    return [
      "Show jobs near me",
      "What is the weather today?",
      "Check my applications",
      "Give me my daily briefing",
    ];
  }
  if (category === "work" || category === "emotion") {
    if (lang === "mr")
      return ["माझ्या जवळचे काम दाखवा", "रंगारी काम", "माझे अर्ज"];
    if (lang === "hi")
      return ["पास में काम दिखाओ", "पेंटर का काम", "मेरे आवेदन"];
    return ["Show jobs near me", "Painter jobs", "My applications"];
  }
  if (category === "money") {
    if (lang === "mr")
      return ["माझे चालू काम", "कामाचा इतिहास", "मदत आणि सपोर्ट"];
    if (lang === "hi")
      return ["मेरा एक्टिव काम", "काम का इतिहास", "मदद और सपोर्ट"];
    return ["My active work", "Work history", "Help & support"];
  }
  if (category === "location" || category === "transport") {
    if (lang === "mr")
      return ["कामाच्या साइटचा रस्ता", "माझ्या जवळचे काम", "आजचे हवामान"];
    if (lang === "hi")
      return ["साइट का रास्ता", "पास में काम दिखाओ", "आज का मौसम"];
    return ["Directions to site", "Jobs near me", "Today's weather"];
  }
  if (category === "weather") {
    if (lang === "mr") return ["आजचे हवामान", "हवेची गुणवत्ता", "दैनिक सारांश"];
    if (lang === "hi")
      return ["आज का मौसम", "हवा की गुणवत्ता", "डेली ब्रीफिंग"];
    return ["Today's weather", "Air quality", "Daily briefing"];
  }
  if (category === "health" || category === "complaint") {
    if (lang === "mr")
      return ["तातडीची मदत 112", "मदत आणि सपोर्ट", "माझे अर्ज"];
    if (lang === "hi")
      return ["आपातकालीन मदद 112", "मदद और सपोर्ट", "मेरे आवेदन"];
    return ["Emergency help 112", "Help & support", "My applications"];
  }
  if (category === "document") {
    if (lang === "mr")
      return ["माझी प्रोफाइल अपडेट करा", "माझे अर्ज", "मदत आणि सपोर्ट"];
    if (lang === "hi")
      return ["मेरी प्रोफ़ाइल अपडेट करो", "मेरे आवेदन", "मदद और सपोर्ट"];
    return ["Update my profile", "My applications", "Help & support"];
  }
  return undefined;
}

export function handleIndicConversationalQuery({
  text,
  lower,
  lang,
  userName,
  role,
}) {
  const isWorker = role !== "employer";
  const norm = normalizeQuery(normalizeConversationalInput(lower || text));
  const hasWorkflowWord = isWorkflowOrDomainQuery(norm);

  if (norm) {
    let matched = utteranceMap.get(norm);

    if (!matched && !hasWorkflowWord) {
      for (const item of allIndexedUtterances) {
        if (item.norm.length >= 6 && item.words >= 2) {
          if (norm.includes(item.norm) || item.norm.includes(norm)) {
            matched = item;
            break;
          }
        }
      }
    }

    if (!matched) {
      const queryTokens = extractContentTokens(norm);
      if (!hasWorkflowWord && queryTokens.length >= 2) {
        let bestMatch = null;
        let highestScore = 0;
        for (const item of allIndexedUtterances) {
          if (item.contentTokens.length < 2) continue;
          let common = 0;
          for (const t of queryTokens) {
            if (item.tokenSet.has(t)) common++;
          }
          if (common >= 2) {
            const score =
              (2 * common) / (queryTokens.length + item.contentTokens.length);
            if (score > highestScore && score >= 0.55) {
              highestScore = score;
              bestMatch = item;
            }
          }
        }
        if (bestMatch) {
          matched = bestMatch;
        }
      }
    }

    if (matched) {
      const isMarathi =
        lang === "mr" ||
        matched.language === "mr" ||
        /(mala|aahe|ahe|mahit|kasa|kase|tumhi|majhe|majhyakade|chalit|bhetel|udya|barobar|shakanar|aahot|lagel|visarlo|नक्की|आहे|आहात|नाही|कसे|कशी|तुम्हाला)/i.test(
          norm,
        );
      const isHindi =
        !isMarathi &&
        (lang === "hi" ||
          matched.language === "hi" ||
          /(mujhe|mera|meri|hain|hूँ|kya|nahi|nahin|thekedar|zaroorat|paas|chahiye|नमस्ते|हूँ|सकता|सकती|बताइए|कीजिए|चाहिए)/i.test(
            norm,
          ));

      const targetLang = isMarathi
        ? "mr"
        : isHindi
          ? "hi"
          : lang || matched.language || "en";
      const intentObj = intentMap.get(matched.intent);
      const reply = intentObj?.replies[targetLang] || matched.reply;

      const result: any = {
        reply,
        suggestedQueries: getSuggestedQueries(matched.category, targetLang),
      };

      if (isWorker) {
        if (
          matched.category === "work" ||
          matched.intent === "need_job_badly" ||
          matched.intent === "no_work_for_days"
        ) {
          result.action = { type: "search_jobs", route: "/jobs" };
        } else if (
          matched.intent === "upload_photo" ||
          matched.intent === "changed_phone"
        ) {
          result.action = { route: "/worker-profile" };
        } else if (
          matched.intent === "contractor_cheated" ||
          matched.intent === "app_not_working"
        ) {
          result.action = { route: "/worker-help" };
        }
      } else {
        if (matched.intent === "need_workers") {
          result.action = { type: "create_job_post", route: "/employer-jobs" };
        }
      }

      return result;
    }
  }

  if (
    /^(ram\s*ram|radhe\s*radhe|jai\s*jinendra|sat\s*sri\s*akal|shubh\s*prabhat|namaste\s*sirji|namaskar\s*dada|pranam|namaste|namaskar|salaam|adab)/i.test(
      lower,
    ) ||
    /^(shubh\s*sakal|jay\s*shree\s*krishna|jay\s*mata\s*di)/i.test(lower)
  ) {
    if (lang === "mr") {
      return {
        reply: `नमस्कार ${userName} दादा! शुभ दिवस. मी जार्विस, आपला HireMate साथीदार. सांगा, आज कोणतं काम शोधायचं आहे किंवा काही मदत हवी आहे?`,
        suggestedQueries: [
          "माझ्या जवळचे काम दाखवा",
          "आजचे हवामान",
          "माझे अर्ज तपासा",
          "रोजचा सारांश",
        ],
      };
    }
    return {
      reply: `राम-राम ${userName} जी! मैं जार्विस हूँ — आपका अपना HireMate साथी। बताइए, आज आपके लिए पास का कौन सा काम ढूँढूँ या कोई जानकारी चाहिए?`,
      suggestedQueries: [
        "पास में काम दिखाओ",
        "आज का मौसम",
        "मेरे आवेदन चेक करो",
        "आज का अपडेट",
      ],
    };
  }

  if (
    /(thak\s*gaya|bahut\s*thak|dard\s*kar\s*raha|kaam\s*nahi\s*mila|koi\s*kaam\s*nahi|pareshan|tension|dukhi|damlo|thaklo|kaam\s*bhetla\s*nahi)/i.test(
      lower,
    )
  ) {
    if (lang === "mr") {
      return {
        reply: `${userName} दादा, आजचा दिवस कठीण गेला असेल तरी काळजी करू नका. थोडी विश्रांती घ्या आणि पाणी प्या. HireMate वर नवीन कामं येत असतात, मी उद्या सकाळसाठी तुमच्या कौशल्यानुसार उत्तम काम शोधून ठेवेन.`,
        suggestedQueries: [
          "उद्याची कामे तपासा",
          "माझी प्रोफाइल दाखवा",
          "माझे अर्ज तपासा",
        ],
      };
    }
    return {
      reply: `${userName} भाई, मेहनत का काम कभी आसान नहीं होता। आप थोड़ा आराम कीजिए और पानी पीजिए। चिंता मत कीजिए, जैसे ही आपके लायक कोई नया काम या ठेकेदार की ज़रूरत आएगी, मैं तुरंत आपको बता दूँगा।`,
      suggestedQueries: [
        "कल के लिए काम ढूँढो",
        "मेरी प्रोफाइल चेक करो",
        "मेरे आवेदन",
      ],
    };
  }

  if (
    /(paisa\s*kab\s*milega|payment\s*kaise|dihadi\s*kab|paise\s*kiti\s*velat|payment\s*safety|rokada|rojandari\s*kashi|surakshit\s*hai\s*kya)/i.test(
      lower,
    )
  ) {
    if (lang === "mr") {
      return {
        reply: `HireMate वर काम पूर्ण झाल्यावर आणि नियोक्त्याने पडताळणी केल्यावर रोजंदारी थेट वेळेवर दिली जाते. सर्व कामे प्रणालीमध्ये नोंदवली जातात, त्यामुळे तुमचे पैसे सुरक्षित राहतात.`,
        suggestedQueries: ["माझे चालू काम", "कामाचा इतिहास", "मदत आणि सपोर्ट"],
      };
    }
    return {
      reply: `HireMate पर आपकी दिहाड़ी सुरक्षित रहती है। जैसे ही दिन का काम पूरा होता है और साइट पर पुष्टि होती है, आपका भुगतान सीधे सुरक्षित रूप से तय समय पर हो जाता है। कोई बिचौलिया नहीं होता।`,
      suggestedQueries: ["मेरा एक्टिव काम", "काम का इतिहास", "मदद और सपोर्ट"],
    };
  }

  if (
    /(kaam\s*dhandha|rojgar|kuch\s*kaam|kahi\s*kaam|kaam\s*chahiye|kaam\s*aahe|dihadi\s*chahiye|kaam\s*bhetel|kaam\s*milel|kaam\s*ahe|kaam\s*pahije)/i.test(
      lower,
    ) &&
    isWorker
  ) {
    return {
      reply:
        lang === "mr"
          ? `${userName} दादा, मी आपल्या परिसरातील उपलब्ध कामे शोधत आहे. आपल्याला विशिष्ट काम (उदा: गवंडी, सुतार, किंवा पेंटर) हवे आहे का?`
          : lang === "hi"
            ? `${userName} जी, मैं अभी आपके इलाके में उपलब्ध काम ढूँढ रहा हूँ। क्या आप खास हुनर (जैसे पेंटर, इलेक्ट्रीशियन, या प्लंबर) का काम देखना चाहते हैं, या कोई भी दिहाड़ी काम?`
            : `Searching for active daily-wage opportunities near you right now, ${userName}. Would you like jobs for your specific trade or any available work?`,
      action: { type: "search_jobs", route: "/jobs" },
      suggestedQueries: [
        "Painter jobs near me",
        "Electrician jobs",
        "Show all jobs near me",
      ],
    };
  }

  if (
    /(thekedar\s*se\s*baat|kaise\s*baat\s*karu|interview\s*tips|naukri\s*kaise\s*milegi|kaam\s*jald\s*kaise|profile\s*improve|tips)/i.test(
      lower,
    )
  ) {
    if (lang === "mr") {
      return {
        reply: `काम मिळवण्यासाठी ३ महत्त्वाच्या गोष्टी: १) प्रोफाइलमध्ये अचूक कौशल्य आणि कामाचे वर्षे टाका, २) वेळेवर साइटवर पोहोचा, आणि ३) चांगला स्वभाव ठेवा. मी तुमची प्रोफाइल अपडेट करण्यात मदत करू शकतो!`,
        suggestedQueries: [
          "माझी प्रोफाइल अपडेट करा",
          "माझे कौशल्य बदला",
          "माझे अर्ज तपासा",
        ],
      };
    }
    return {
      reply: `ठेकेदार से काम पक्का करने के लिए ३ आसान बातें: १) अपनी प्रोफाइल में सही हुनर और साल का अनुभव दर्ज रखें, २) साइट पर समय से पहुँचें, और ३) काम का स्पष्ट दाम तय करें। क्या मैं आपकी प्रोफाइल अपडेट करूँ?`,
      suggestedQueries: [
        "मेरी प्रोफाइल अपडेट करो",
        "मेरा अनुभव बदलो",
        "मेरे आवेदन देखो",
      ],
    };
  }

  if (
    /(baarish\s*me\s*kaam|garmi\s*bahut\s*hai|dhoop\s*hai|paus\s*ahe|safety\s*tips|suraksha|dhup)/i.test(
      lower,
    )
  ) {
    if (lang === "mr") {
      return {
        reply: `कामाच्या ठिकाणी सुरक्षितता सर्वात महत्त्वाची आहे. उन्हाळ्यात भरपूर पाणी प्या आणि डोक्यावर टोपी वापरा. पावसात उघड्या वायरिंग आणि निसरड्या मचान (scaffolding) पासून सावध राहा.`,
        suggestedQueries: [
          "आजचे हवामान",
          "हवेची गुणवत्ता",
          "माझा दैनंदिन सारांश",
        ],
      };
    }
    return {
      reply: `काम के दौरान सुरक्षा सबसे पहली प्राथमिकता है। गर्मी में पर्याप्त पानी पिएं और ओआरएस लें। बारिश के दिनों में गीली बिजली की तारों और ऊँचाई पर काम करते समय अतिरिक्त सावधानी बरतें।`,
      suggestedQueries: ["आज का मौसम", "हवा की गुणवत्ता", "मेरी डेली ब्रीफिंग"],
    };
  }

  if (
    /(what\s*can\s*you\s*do|tum\s*kya\s*kar\s*sakte|tu\s*kay\s*karu\s*shakto|features|madad|help\s*me)/i.test(
      lower,
    )
  ) {
    if (lang === "mr") {
      return {
        reply: `मी HireMate JARVIS आहे. मी आपल्या आवाजाने किंवा लिहून ही कामे करू शकतो:\n१. जवळचे काम शोधणे व अर्ज करणे\n२. प्रोफाइल, अनुभव व कौशल्ये अपडेट करणे\n३. हवामान व सुरक्षा सल्ला देणे\n४. कामाच्या साइटचे नेव्हिगेशन दाखवणे\n५. रोजचा सारांश (Daily Briefing) देणे.`,
        suggestedQueries: [
          "जवळचे काम दाखवा",
          "माझे अर्ज",
          "आजचे हवामान",
          "माझा सारांश",
        ],
      };
    }
    return {
      reply: `मैं HireMate JARVIS हूँ — आपका व्यक्तिगत सहायक। मैं आपकी आवाज़ या लिखकर ये सब कर सकता हूँ:\n१. पास का काम खोजना और आवेदन करना\n२. अनुभव, नाम और हुनर अपडेट करना\n३. मौसम और काम की सुरक्षा की जानकारी देना\n४. काम की साइट का रास्ता (नेविगेशन) दिखाना\n५. आपकी सुबह की डेली ब्रीफिंग देना।`,
      suggestedQueries: [
        "पास में काम दिखाओ",
        "मेरे आवेदन",
        "आज का मौसम",
        "डेली ब्रीफिंग",
      ],
    };
  }

  return null;
}
