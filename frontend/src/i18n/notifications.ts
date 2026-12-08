import type { Language } from "@/types";
import type { AppNotification } from "@/types/notifications";

const COPY: Record<string, Record<Language, [string, string]>> = {
  job_match: {
    en: ["New job matching your skills", "A new job matches your skills."],
    hi: [
      "आपके कौशल से मेल खाती नई नौकरी",
      "आपके कौशल के अनुसार एक नई नौकरी उपलब्ध है।",
    ],
    mr: [
      "तुमच्या कौशल्यानुसार नवीन नोकरी",
      "तुमच्या कौशल्यानुसार एक नवीन नोकरी उपलब्ध आहे.",
    ],
  },
  application_submitted: {
    en: [
      "Application submitted",
      "Your job application was submitted successfully.",
    ],
    hi: ["आवेदन भेजा गया", "आपका नौकरी के लिए आवेदन सफलतापूर्वक भेजा गया।"],
    mr: ["अर्ज पाठवला", "तुमचा नोकरीसाठीचा अर्ज यशस्वीपणे पाठवला आहे."],
  },
  application_accepted: {
    en: [
      "Application accepted",
      "The employer accepted your application. Check your new offer.",
    ],
    hi: [
      "आवेदन स्वीकार किया गया",
      "नियोक्ता ने आपका आवेदन स्वीकार किया है। नया ऑफर देखें।",
    ],
    mr: ["अर्ज स्वीकारला", "मालकाने तुमचा अर्ज स्वीकारला आहे. नवीन ऑफर पहा."],
  },
  application_declined: {
    en: ["Application declined", "The employer declined your application."],
    hi: ["आवेदन अस्वीकार किया गया", "नियोक्ता ने आपका आवेदन अस्वीकार कर दिया।"],
    mr: ["अर्ज नाकारला", "मालकाने तुमचा अर्ज नाकारला आहे."],
  },
  new_application: {
    en: ["New application", "A worker has applied for your job."],
    hi: ["नया आवेदन", "एक कामगार ने आपकी नौकरी के लिए आवेदन किया है।"],
    mr: ["नवीन अर्ज", "एका कामगाराने तुमच्या नोकरीसाठी अर्ज केला आहे."],
  },
  worker_on_the_way: {
    en: [
      "Worker is on the way",
      "The worker has started travelling to the job location.",
    ],
    hi: ["कामगार रास्ते में है", "कामगार नौकरी के स्थान के लिए निकल चुका है।"],
    mr: [
      "कामगार मार्गावर आहे",
      "कामगार कामाच्या ठिकाणी येण्यासाठी निघाला आहे.",
    ],
  },
  worker_arrived: {
    en: ["Worker has arrived", "The worker has reached the job location."],
    hi: ["कामगार पहुँच गया", "कामगार नौकरी के स्थान पर पहुँच गया है।"],
    mr: ["कामगार पोहोचला", "कामगार कामाच्या ठिकाणी पोहोचला आहे."],
  },
  worker_completed: {
    en: ["Work completed", "The worker marked the job as completed."],
    hi: ["काम पूरा हुआ", "कामगार ने काम पूरा होने की जानकारी दी है।"],
    mr: ["काम पूर्ण झाले", "कामगाराने काम पूर्ण झाल्याचे कळवले आहे."],
  },
  offer_confirmed: {
    en: ["Offer confirmed", "The worker confirmed the job offer."],
    hi: ["ऑफर की पुष्टि हुई", "कामगार ने नौकरी का ऑफर स्वीकार कर लिया है।"],
    mr: ["ऑफर निश्चित झाला", "कामगाराने नोकरीची ऑफर निश्चित केली आहे."],
  },
  offer_rejected: {
    en: ["Offer rejected", "The worker rejected the job offer."],
    hi: ["ऑफर अस्वीकार किया गया", "कामगार ने नौकरी का ऑफर अस्वीकार कर दिया।"],
    mr: ["ऑफर नाकारला", "कामगाराने नोकरीची ऑफर नाकारली आहे."],
  },
  application_withdrawn: {
    en: ["Application withdrawn", "A worker withdrew their application."],
    hi: ["आवेदन वापस लिया गया", "कामगार ने अपना आवेदन वापस ले लिया।"],
    mr: ["अर्ज मागे घेतला", "कामगाराने आपला अर्ज मागे घेतला आहे."],
  },
  application_cancelled: {
    en: ["Job cancelled", "The employer cancelled this work."],
    hi: ["काम रद्द किया गया", "नियोक्ता ने यह काम रद्द कर दिया।"],
    mr: ["काम रद्द केले", "मालकाने हे काम रद्द केले आहे."],
  },
  job_closed: {
    en: ["Job closed", "This job is no longer accepting applications."],
    hi: ["नौकरी बंद", "इस नौकरी के लिए अब आवेदन स्वीकार नहीं किए जा रहे हैं।"],
    mr: ["नोकरी बंद", "या नोकरीसाठी आता अर्ज स्वीकारले जात नाहीत."],
  },
  job_updated: {
    en: [
      "Job updated",
      "The job details have changed. Review the updated information.",
    ],
    hi: ["नौकरी अपडेट हुई", "नौकरी की जानकारी बदली है। नई जानकारी देखें।"],
    mr: ["नोकरी अपडेट झाली", "नोकरीची माहिती बदलली आहे. नवीन माहिती तपासा."],
  },
  job_filled: {
    en: ["Job filled", "All available positions have been filled."],
    hi: ["नौकरी के पद भर गए", "सभी उपलब्ध पद भर गए हैं।"],
    mr: ["नोकरीची पदे भरली", "सर्व उपलब्ध पदे भरली आहेत."],
  },
  completion_requested: {
    en: [
      "Completion requested",
      "The worker says the work is finished. Please review it.",
    ],
    hi: [
      "काम पूरा होने की पुष्टि मांगी",
      "कामगार ने काम पूरा होने की जानकारी दी है। कृपया जाँचें।",
    ],
    mr: [
      "काम पूर्ण झाल्याची विनंती",
      "कामगाराने काम पूर्ण झाल्याचे कळवले आहे. कृपया तपासा.",
    ],
  },
  completion_approved: {
    en: ["Work completed", "The employer confirmed that the work is complete."],
    hi: [
      "काम पूरा होने की पुष्टि",
      "नियोक्ता ने काम पूरा होने की पुष्टि की है।",
    ],
    mr: [
      "काम पूर्ण झाल्याची पुष्टी",
      "मालकाने काम पूर्ण झाल्याची पुष्टी केली आहे.",
    ],
  },
  completion_rejected: {
    en: [
      "Completion not accepted",
      "The employer has not accepted the completion request.",
    ],
    hi: [
      "काम पूरा होना स्वीकार नहीं हुआ",
      "नियोक्ता ने काम पूरा होने की पुष्टि स्वीकार नहीं की।",
    ],
    mr: [
      "काम पूर्णत्व स्वीकारले नाही",
      "मालकाने काम पूर्ण झाल्याची विनंती स्वीकारली नाही.",
    ],
  },
  review_received: {
    en: ["New review received", "You received a new review."],
    hi: ["नई समीक्षा मिली", "आपको एक नई समीक्षा मिली है।"],
    mr: ["नवीन अभिप्राय मिळाला", "तुम्हाला नवीन अभिप्राय मिळाला आहे."],
  },
};

// Moderation texts are built from the notification's structured `meta`, so the
// admin's reason (written as-is by the admin, not translated) survives translation.
const MODERATED: Record<
  string,
  Record<Language, { title: string; message: string; reason: string }>
> = {
  rejected: {
    en: {
      title: "Your job was rejected",
      message: "HireMate rejected this job. Workers can no longer see it.",
      reason: "Reason",
    },
    hi: {
      title: "आपकी नौकरी अस्वीकार की गई",
      message:
        "HireMate ने यह नौकरी अस्वीकार कर दी है। कामगार इसे अब नहीं देख सकते।",
      reason: "कारण",
    },
    mr: {
      title: "तुमची नोकरी नाकारली",
      message:
        "HireMate ने ही नोकरी नाकारली आहे. कामगारांना ती आता दिसणार नाही.",
      reason: "कारण",
    },
  },
  suspended: {
    en: {
      title: "Your job was suspended",
      message: "HireMate suspended this job. Workers can no longer see it.",
      reason: "Reason",
    },
    hi: {
      title: "आपकी नौकरी निलंबित की गई",
      message:
        "HireMate ने यह नौकरी निलंबित कर दी है। कामगार इसे अब नहीं देख सकते।",
      reason: "कारण",
    },
    mr: {
      title: "तुमची नोकरी निलंबित केली",
      message:
        "HireMate ने ही नोकरी निलंबित केली आहे. कामगारांना ती आता दिसणार नाही.",
      reason: "कारण",
    },
  },
  approved: {
    en: {
      title: "Your job is live",
      message: "HireMate approved this job. Workers can now see and apply.",
      reason: "Note",
    },
    hi: {
      title: "आपकी नौकरी लाइव है",
      message:
        "HireMate ने यह नौकरी मंज़ूर कर दी है। कामगार अब देख सकते हैं और आवेदन कर सकते हैं।",
      reason: "टिप्पणी",
    },
    mr: {
      title: "तुमची नोकरी लाइव्ह आहे",
      message:
        "HireMate ने ही नोकरी मंजूर केली आहे. कामगार आता पाहू शकतात आणि अर्ज करू शकतात.",
      reason: "टीप",
    },
  },
};

const UNAVAILABLE: Record<string, Record<Language, string>> = {
  declined: {
    en: "HireMate removed this job, so your application was closed. You can apply again if the job comes back.",
    hi: "HireMate ने यह नौकरी हटा दी है, इसलिए आपका आवेदन बंद कर दिया गया। नौकरी वापस आने पर आप फिर आवेदन कर सकते हैं।",
    mr: "HireMate ने ही नोकरी काढून टाकली आहे, म्हणून तुमचा अर्ज बंद केला. नोकरी परत आल्यास तुम्ही पुन्हा अर्ज करू शकता.",
  },
  cancelled: {
    en: "HireMate removed this job, so your job offer was cancelled.",
    hi: "HireMate ने यह नौकरी हटा दी है, इसलिए आपका ऑफर रद्द कर दिया गया।",
    mr: "HireMate ने ही नोकरी काढून टाकली आहे, म्हणून तुमची ऑफर रद्द केली.",
  },
  held: {
    en: "HireMate removed this job. Your confirmed work was not cancelled automatically. Please check with the employer or contact HireMate support before you go.",
    hi: "HireMate ने यह नौकरी हटा दी है। आपका पक्का काम अपने-आप रद्द नहीं किया गया। जाने से पहले कृपया नियोक्ता से पूछें या HireMate सपोर्ट से संपर्क करें।",
    mr: "HireMate ने ही नोकरी काढून टाकली आहे. तुमचे निश्चित काम आपोआप रद्द केलेले नाही. जाण्यापूर्वी कृपया मालकाशी बोला किंवा HireMate सपोर्टशी संपर्क साधा.",
  },
};
const UNAVAILABLE_TITLE: Record<Language, string> = {
  en: "Job no longer available",
  hi: "नौकरी अब उपलब्ध नहीं",
  mr: "नोकरी आता उपलब्ध नाही",
};

export function localizedNotification(n: AppNotification, language: Language) {
  if (
    n.type === "job_moderated" &&
    n.meta?.moderationStatus &&
    MODERATED[n.meta.moderationStatus]
  ) {
    const t = MODERATED[n.meta.moderationStatus][language];
    const reason = n.meta.reason?.trim();
    return {
      title: t.title,
      message: reason ? `${t.message} ${t.reason}: ${reason}` : t.message,
    };
  }
  if (
    n.type === "job_unavailable" &&
    n.meta?.outcome &&
    UNAVAILABLE[n.meta.outcome]
  ) {
    return {
      title: UNAVAILABLE_TITLE[language],
      message: UNAVAILABLE[n.meta.outcome][language],
    };
  }
  const copy = COPY[n.type]?.[language];
  return copy
    ? { title: copy[0], message: copy[1] }
    : { title: n.title, message: n.message };
}
