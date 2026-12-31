"use client";

import { Fragment, useCallback, type ReactNode } from "react";
import { useLanguage } from "@/context/LanguageContext";
import type { Language } from "@/types";

// Text for the employer pages (Dashboard + Applications) in English, Hindi and Marathi.
// Placeholders look like {name}. Text wrapped in **double stars** is shown in bold (see `rich`).
// Plural pairs end in _1 (exactly one) and _n (everything else) — use `trp`.
type Entry = readonly [en: string, hi: string, mr: string];

const TEXT = {
  // ── Greetings & hero ────────────────────────────────────────────────────
  greet_morning: ["Good morning", "शुभ प्रभात", "शुभ प्रभात"],
  greet_afternoon: ["Good afternoon", "शुभ दोपहर", "शुभ दुपार"],
  greet_evening: ["Good evening", "शुभ संध्या", "शुभ संध्याकाळ"],
  workersCount_1: ["{n} worker", "{n} कामगार", "{n} कामगार"],
  workersCount_n: ["{n} workers", "{n} कामगार", "{n} कामगार"],
  activeJobsCount_1: ["{n} active job", "{n} सक्रिय नौकरी", "{n} सक्रिय नोकरी"],
  activeJobsCount_n: [
    "{n} active jobs",
    "{n} सक्रिय नौकरियां",
    "{n} सक्रिय नोकऱ्या",
  ],
  hero_live: [
    "You have **{workers}** active across **{jobs}**.",
    "आपकी **{jobs}** में **{workers}** सक्रिय हैं।",
    "तुमच्या **{jobs}** मध्ये **{workers}** सक्रिय आहेत.",
  ],
  hero_open: [
    "You have **{jobs}** open for applicants.",
    "आपकी **{jobs}** आवेदकों के लिए खुली हैं।",
    "तुमच्या **{jobs}** अर्जदारांसाठी खुल्या आहेत.",
  ],
  hero_empty: [
    "Post a job to start receiving applicants.",
    "आवेदक पाने के लिए नौकरी पोस्ट करें।",
    "अर्जदार मिळवण्यासाठी नोकरी पोस्ट करा.",
  ],
  hero_reached: [
    "{onSite} of {total} have reached the site.",
    "{total} में से {onSite} साइट पर पहुंच गए हैं।",
    "{total} पैकी {onSite} साइटवर पोहोचले आहेत.",
  ],
  applications: ["Applications", "आवेदन", "अर्ज"],
  postNewJob: ["Post New Job", "नई नौकरी पोस्ट करें", "नवीन नोकरी पोस्ट करा"],

  // ── KPI cards ───────────────────────────────────────────────────────────
  kpi_onSite: ["{n} on site", "{n} साइट पर", "{n} साइटवर"],
  kpi_activeWorkers: [
    "Active Workers Today",
    "आज के सक्रिय कामगार",
    "आजचे सक्रिय कामगार",
  ],
  kpi_stillOnWay: [
    "{n} still on the way",
    "{n} अभी रास्ते में हैं",
    "{n} अजून वाटेत आहेत",
  ],
  kpi_noWorkers: [
    "No workers active yet",
    "अभी कोई कामगार सक्रिय नहीं",
    "अजून कोणताही कामगार सक्रिय नाही",
  ],
  kpi_closed: ["{n} closed", "{n} बंद", "{n} बंद"],
  kpi_activeJobs: ["Active Jobs", "सक्रिय नौकरियां", "सक्रिय नोकऱ्या"],
  kpi_postedTotal: [
    "{n} posted in total",
    "कुल {n} पोस्ट की गईं",
    "एकूण {n} पोस्ट केल्या",
  ],
  kpi_viewAll: ["View All", "सभी देखें", "सर्व पहा"],
  kpi_applicants: ["Applicants", "आवेदक", "अर्जदार"],
  kpi_totalApplicants: ["Total Applicants", "कुल आवेदक", "एकूण अर्जदार"],
  kpi_acrossJobs: [
    "Across all your jobs",
    "आपकी सभी नौकरियों में",
    "तुमच्या सर्व नोकऱ्यांमध्ये",
  ],
  kpi_review: ["Review", "देखें", "तपासा"],
  kpi_today: ["Today", "आज", "आज"],
  kpi_jobsCompleted: [
    "Jobs Completed",
    "पूरी हुई नौकरियां",
    "पूर्ण झालेल्या नोकऱ्या",
  ],
  kpi_rateWorkers: [
    "Rate your workers",
    "अपने कामगारों को रेटिंग दें",
    "तुमच्या कामगारांना रेटिंग द्या",
  ],
  kpi_noneFinished: [
    "None finished yet",
    "अभी कोई पूरी नहीं हुई",
    "अजून कोणतीही पूर्ण झाली नाही",
  ],

  // ── Quick request ───────────────────────────────────────────────────────
  quick_1: ["1-Click Quick", "1-क्लिक में", "1-क्लिकमध्ये"],
  quick_2: ["Worker Request!", "कामगार की मांग!", "कामगार मागणी!"],
  customSpec: ["Custom Job Spec", "अपनी नौकरी का विवरण", "स्वतःचे नोकरी तपशील"],
  trade_Driver: ["Driver", "ड्राइवर", "ड्रायव्हर"],
  trade_Electrician: ["Electrician", "इलेक्ट्रीशियन", "इलेक्ट्रिशियन"],
  trade_Plumber: ["Plumber", "प्लंबर", "प्लंबर"],
  trade_Cook: ["Cook", "रसोइया", "स्वयंपाकी"],
  trade_Carpenter: ["Carpenter", "बढ़ई", "सुतार"],
  trade_Painter: ["Painter", "पेंटर", "रंगारी"],

  // ── Job list ────────────────────────────────────────────────────────────
  yourJobs: [
    "Your Job Postings",
    "आपकी पोस्ट की गई नौकरियां",
    "तुमच्या पोस्ट केलेल्या नोकऱ्या",
  ],
  activeCount: ["{n} Active", "{n} सक्रिय", "{n} सक्रिय"],
  filter_all: ["Filter: All ({n})", "फ़िल्टर: सभी ({n})", "फिल्टर: सर्व ({n})"],
  filter_active: [
    "Filter: Active ({n})",
    "फ़िल्टर: सक्रिय ({n})",
    "फिल्टर: सक्रिय ({n})",
  ],
  filter_closed: [
    "Filter: Closed ({n})",
    "फ़िल्टर: बंद ({n})",
    "फिल्टर: बंद ({n})",
  ],
  noJobs: [
    "No jobs posted yet",
    "अभी तक कोई नौकरी पोस्ट नहीं की गई",
    "अजून कोणतीही नोकरी पोस्ट केलेली नाही",
  ],
  noJobsSub: [
    "Post your first job and workers can apply right away.",
    "अपनी पहली नौकरी पोस्ट करें, कामगार तुरंत आवेदन कर सकते हैं।",
    "तुमची पहिली नोकरी पोस्ट करा, कामगार लगेच अर्ज करू शकतात.",
  ],
  postFirst: [
    "Post your first job",
    "अपनी पहली नौकरी पोस्ट करें",
    "तुमची पहिली नोकरी पोस्ट करा",
  ],
  noMatch: [
    "No jobs match your search or filter.",
    "आपकी खोज या फ़िल्टर से कोई नौकरी नहीं मिली।",
    "तुमच्या शोध किंवा फिल्टरशी जुळणारी नोकरी नाही.",
  ],
  tag_active: ["● Active", "● सक्रिय", "● सक्रिय"],
  tag_closed: ["Closed", "बंद", "बंद"],
  tag_urgent: ["Urgent", "अत्यावश्यक", "तातडीचे"],
  pay_Cash: ["Cash", "नकद", "रोख"],
  pay_UPI: ["UPI", "UPI", "UPI"],
  dailyWage: ["Daily Wage", "दैनिक मजदूरी", "दैनिक मजुरी"],
  perWorker: ["/worker", "/कामगार", "/कामगार"],
  applicants_1: ["{n} applicant", "{n} आवेदक", "{n} अर्जदार"],
  applicants_n: ["{n} applicants", "{n} आवेदक", "{n} अर्जदार"],
  viewApplicants: ["View Applicants", "आवेदक देखें", "अर्जदार पहा"],
  moreHands: [
    "Need more hands for tomorrow or weekend shifts?",
    "कल या वीकेंड की शिफ्ट के लिए और कामगार चाहिए?",
    "उद्या किंवा वीकेंडच्या शिफ्टसाठी आणखी कामगार हवेत?",
  ],
  moreHandsSub: [
    "Post a new job and workers can apply right away.",
    "नई नौकरी पोस्ट करें, कामगार तुरंत आवेदन कर सकते हैं।",
    "नवीन नोकरी पोस्ट करा, कामगार लगेच अर्ज करू शकतात.",
  ],
  postAJob: ["+ Post a Job", "+ नौकरी पोस्ट करें", "+ नोकरी पोस्ट करा"],

  // ── Live roll call & activity ───────────────────────────────────────────
  liveRollCall: ["Live Roll Call", "लाइव हाज़िरी", "लाइव्ह हजेरी"],
  nActive: ["{n} active", "{n} सक्रिय", "{n} सक्रिय"],
  rollEmpty: [
    "When a worker accepts one of your jobs they appear here with live status and location.",
    "जब कोई कामगार आपकी नौकरी स्वीकार करता है, तो वह लाइव स्थिति और स्थान के साथ यहां दिखता है।",
    "जेव्हा एखादा कामगार तुमची नोकरी स्वीकारतो, तेव्हा तो लाइव्ह स्थिती आणि स्थानासह येथे दिसतो.",
  ],
  liveGps: ["Live GPS", "लाइव GPS", "लाइव्ह GPS"],
  noGps: ["No GPS", "GPS नहीं", "GPS नाही"],
  track: ["Track →", "ट्रैक करें →", "ट्रॅक करा →"],
  recentActivity: ["Recent Activity", "हाल की गतिविधि", "अलीकडील क्रियाकलाप"],
  activityEmpty: [
    "Updates appear here when a worker accepts, sets off, arrives or finishes a job.",
    "जब कोई कामगार नौकरी स्वीकार करता है, निकलता है, पहुंचता है या पूरी करता है तो अपडेट यहां दिखते हैं।",
    "जेव्हा कामगार नोकरी स्वीकारतो, निघतो, पोहोचतो किंवा पूर्ण करतो तेव्हा अपडेट येथे दिसतात.",
  ],
  dismiss: ["Dismiss", "हटाएं", "काढा"],
  worker: ["Worker", "कामगार", "कामगार"],

  // ── Job status ──────────────────────────────────────────────────────────
  st_accepted: [
    "Worker Accepted Job",
    "कामगार ने नौकरी स्वीकार की",
    "कामगाराने नोकरी स्वीकारली",
  ],
  st_on_the_way: [
    "Worker On the Way",
    "कामगार रास्ते में है",
    "कामगार वाटेत आहे",
  ],
  st_arrived: ["Worker Arrived", "कामगार पहुंच गया", "कामगार पोहोचला"],
  st_completed: ["Job Completed", "नौकरी पूरी हुई", "नोकरी पूर्ण झाली"],
  stShort_accepted: ["Accepted", "स्वीकार किया", "स्वीकारले"],
  stShort_on_the_way: ["On the Way", "रास्ते में", "वाटेत"],
  stShort_arrived: ["Arrived", "पहुंचा", "पोहोचला"],
  stShort_completed: ["Completed", "पूरी हुई", "पूर्ण"],
  notify_accepted: [
    "A worker accepted your job!",
    "एक कामगार ने आपकी नौकरी स्वीकार की!",
    "एका कामगाराने तुमची नोकरी स्वीकारली!",
  ],
  notify_on_the_way: [
    "Worker is on the way to you!",
    "कामगार आपके पास आ रहा है!",
    "कामगार तुमच्याकडे येत आहे!",
  ],
  notify_arrived: [
    "Worker has arrived!",
    "कामगार पहुंच गया है!",
    "कामगार पोहोचला आहे!",
  ],
  notify_completed: [
    "Job done! Please rate the worker.",
    "काम पूरा हुआ! कृपया कामगार को रेटिंग दें।",
    "काम पूर्ण झाले! कृपया कामगाराला रेटिंग द्या.",
  ],

  // ── Rating modal & tracking modal ───────────────────────────────────────
  rateTheWorker: [
    "Rate the Worker",
    "कामगार को रेटिंग दें",
    "कामगाराला रेटिंग द्या",
  ],
  reviewPlaceholder: [
    "Write a review (optional)",
    "समीक्षा लिखें (वैकल्पिक)",
    "समीक्षा लिहा (ऐच्छिक)",
  ],
  skip: ["Skip", "छोड़ें", "वगळा"],
  submitRating: ["Submit Rating", "रेटिंग जमा करें", "रेटिंग सबमिट करा"],
  saving: ["Saving…", "सहेजा जा रहा है…", "जतन करत आहे…"],
  failedSave: ["Failed to save", "सहेजने में विफल", "जतन करण्यात अयशस्वी"],
  liveWorkerLocation: [
    "Live Worker Location",
    "कामगार का लाइव स्थान",
    "कामगाराचे लाइव्ह स्थान",
  ],
  close: ["Close", "बंद करें", "बंद करा"],
  kmAway: ["{n} km away", "{n} किमी दूर", "{n} किमी दूर"],
  yourLocation: ["Your Location", "आपका स्थान", "तुमचे स्थान"],
  noLocation: [
    "No location data",
    "स्थान की जानकारी नहीं",
    "स्थान माहिती नाही",
  ],
  rateWorkerBtn: [
    "Rate Worker",
    "कामगार को रेटिंग दें",
    "कामगाराला रेटिंग द्या",
  ],

  // ── Applications page: tabs, badges, scores ─────────────────────────────
  tab_all: ["All Applications", "सभी आवेदन", "सर्व अर्ज"],
  tab_awaiting: [
    "Awaiting Call / Review",
    "कॉल / समीक्षा की प्रतीक्षा",
    "कॉल / तपासणीच्या प्रतीक्षेत",
  ],
  tab_confirmed: ["Confirmed for Today", "आज के लिए पक्का", "आजसाठी निश्चित"],
  tab_completed: [
    "Completed & Ready to Rate",
    "पूरे हुए, रेटिंग के लिए तैयार",
    "पूर्ण, रेटिंगसाठी तयार",
  ],
  tab_rated: ["Rated", "रेटिंग दी गई", "रेटिंग दिले"],
  badge_awaiting: ["Under Review", "समीक्षा में", "तपासणीत"],
  badge_confirmed: ["Confirmed", "पक्का", "निश्चित"],
  badge_offer: ["Offer Sent", "ऑफर भेजा गया", "ऑफर पाठवली"],
  badge_completed: ["Ready to Rate", "रेटिंग के लिए तैयार", "रेटिंगसाठी तयार"],
  badge_rated: ["Rated", "रेटिंग दी गई", "रेटिंग दिले"],
  badge_declined: ["Declined", "अस्वीकृत", "नाकारले"],
  acceptBtn: ["Accept", "स्वीकार करें", "स्वीकारा"],
  declineBtn: ["Decline", "अस्वीकार करें", "नाकारा"],
  decideTitle: [
    "Review this application",
    "इस आवेदन की समीक्षा करें",
    "या अर्जाचे पुनरावलोकन करा",
  ],
  decideSub: [
    "Accept to confirm this worker, or decline. The worker will be notified.",
    "इस कामगार को पक्का करने के लिए स्वीकार करें, या अस्वीकार करें। कामगार को सूचित किया जाएगा।",
    "या कामगाराला निश्चित करण्यासाठी स्वीकारा किंवा नाकारा. कामगाराला कळवले जाईल.",
  ],
  offerRejectedNote: [
    "The worker rejected your offer.",
    "कामगार ने आपका ऑफर अस्वीकार कर दिया।",
    "कामगाराने तुमची ऑफर नाकारली.",
  ],
  declinedNote: [
    "You declined this application.",
    "आपने इस आवेदन को अस्वीकार कर दिया।",
    "तुम्ही हा अर्ज नाकारला आहे.",
  ],
  failedDecision: [
    "Could not update the application. Please try again.",
    "आवेदन अपडेट नहीं हो सका। कृपया फिर कोशिश करें।",
    "अर्ज अपडेट करता आला नाही. कृपया पुन्हा प्रयत्न करा.",
  ],
  contactAfterAccept: [
    "Shared after you accept",
    "स्वीकार करने के बाद साझा होगा",
    "स्वीकारल्यानंतर शेअर केले जाईल",
  ],
  score_5: [
    "5.0 - Excellent & Highly Recommended",
    "5.0 - उत्कृष्ट और अत्यधिक अनुशंसित",
    "5.0 - उत्कृष्ट आणि अत्यंत शिफारसीय",
  ],
  score_4: ["4.0 - Very Good", "4.0 - बहुत अच्छा", "4.0 - खूप छान"],
  score_3: ["3.0 - Good", "3.0 - अच्छा", "3.0 - चांगले"],
  score_2: ["2.0 - Fair", "2.0 - ठीक-ठाक", "2.0 - बरे"],
  score_1: ["1.0 - Poor", "1.0 - खराब", "1.0 - वाईट"],
  unit_hour: ["hr", "घंटा", "तास"],
  unit_day: ["day", "दिन", "दिवस"],
  unit_week: ["week", "सप्ताह", "आठवडा"],
  unit_month: ["month", "महीना", "महिना"],

  // ── Applications page: header area ──────────────────────────────────────
  crumb_home: ["Home", "होम", "मुख्यपृष्ठ"],
  listingNo: ["Listing #{id}", "लिस्टिंग #{id}", "लिस्टिंग #{id}"],
  livePill_1: [
    "Live: {n} worker on the way / on site",
    "लाइव: {n} कामगार रास्ते में / साइट पर",
    "लाइव्ह: {n} कामगार वाटेत / साइटवर",
  ],
  livePill_n: [
    "Live: {n} workers on the way / on site",
    "लाइव: {n} कामगार रास्ते में / साइट पर",
    "लाइव्ह: {n} कामगार वाटेत / साइटवर",
  ],
  site: ["Site:", "साइट:", "साइट:"],
  pageTitle: [
    "Applications & Candidate Review",
    "आवेदन और उम्मीदवार समीक्षा",
    "अर्ज आणि उमेदवार तपासणी",
  ],
  totalN: ["{n} Total", "कुल {n}", "एकूण {n}"],
  pageSub: [
    "Review daily-wage applicants, verify credentials, conduct phone verification, and record official performance ratings.",
    "दैनिक मजदूरी आवेदकों की समीक्षा करें, दस्तावेज़ सत्यापित करें, फ़ोन पर पुष्टि करें और आधिकारिक प्रदर्शन रेटिंग दर्ज करें।",
    "दैनिक मजुरी अर्जदारांची तपासणी करा, कागदपत्रे पडताळा, फोनवर खात्री करा आणि अधिकृत कामगिरी रेटिंग नोंदवा.",
  ],
  exportLog: [
    "Export Applications Log",
    "आवेदन लॉग निर्यात करें",
    "अर्ज लॉग एक्सपोर्ट करा",
  ],
  postReplacement: [
    "Post a Replacement Job",
    "वैकल्पिक नौकरी पोस्ट करें",
    "पर्यायी नोकरी पोस्ट करा",
  ],

  // ── Applications page: filters & list ───────────────────────────────────
  searchPh: [
    "Search by name, phone or skill",
    "नाम, फ़ोन या कौशल से खोजें",
    "नाव, फोन किंवा कौशल्याने शोधा",
  ],
  role_all: ["Role: All jobs", "भूमिका: सभी नौकरियां", "भूमिका: सर्व नोकऱ्या"],
  role_x: ["Role: {title}", "भूमिका: {title}", "भूमिका: {title}"],
  untitled: ["Untitled job", "बिना शीर्षक की नौकरी", "शीर्षक नसलेली नोकरी"],
  dist_any: ["Distance: Any", "दूरी: कोई भी", "अंतर: कोणतेही"],
  dist_n: [
    "Distance: Within {n} km radius",
    "दूरी: {n} किमी के दायरे में",
    "अंतर: {n} किमी परिघात",
  ],
  sortBy: ["Sort by:", "क्रमबद्ध करें:", "क्रमवारी:"],
  sort_rating: [
    "Top Rated & Verified First",
    "सर्वश्रेष्ठ रेटिंग और सत्यापित पहले",
    "सर्वोच्च रेटिंग आणि पडताळलेले आधी",
  ],
  sort_newest: ["Newest First", "नवीनतम पहले", "नवीनतम आधी"],
  sort_wage: [
    "Highest Wage First",
    "सबसे ज़्यादा मजदूरी पहले",
    "सर्वाधिक मजुरी आधी",
  ],
  loading: [
    "Loading applications…",
    "आवेदन लोड हो रहे हैं…",
    "अर्ज लोड होत आहेत…",
  ],
  emptyNone: [
    "No applications yet. Workers who apply to your jobs will appear here.",
    "अभी कोई आवेदन नहीं। आपकी नौकरियों के लिए आवेदन करने वाले कामगार यहां दिखेंगे।",
    "अजून कोणताही अर्ज नाही. तुमच्या नोकऱ्यांसाठी अर्ज करणारे कामगार येथे दिसतील.",
  ],
  emptyFilter: [
    "No applicants match these filters.",
    "इन फ़िल्टर से कोई आवेदक नहीं मिला।",
    "या फिल्टरशी जुळणारा अर्जदार नाही.",
  ],
  applicantsN: ["APPLICANTS ({n})", "आवेदक ({n})", "अर्जदार ({n})"],
  sorted_rating: ["Sorted by rating", "रेटिंग के अनुसार", "रेटिंगनुसार"],
  sorted_newest: ["Sorted by date", "तारीख के अनुसार", "तारखेनुसार"],
  sorted_wage: ["Sorted by wage", "मजदूरी के अनुसार", "मजुरीनुसार"],
  isNew: ["New", "नया", "नवीन"],
  shiftsN: ["({n} shifts)", "({n} शिफ्ट)", "({n} शिफ्ट)"],
  shiftCompleted: ["Shift completed", "शिफ्ट पूरी हुई", "शिफ्ट पूर्ण झाली"],

  // ── Applications page: detail panel ─────────────────────────────────────
  appliedToday: [
    "Applied today, {time}",
    "आज आवेदन किया, {time}",
    "आज अर्ज केला, {time}",
  ],
  appliedOn: [
    "Applied {date}, {time}",
    "{date} को आवेदन किया, {time}",
    "{date} रोजी अर्ज केला, {time}",
  ],
  appNo: ["Application #APP-{code}", "आवेदन #APP-{code}", "अर्ज #APP-{code}"],
  verified: ["Verified", "सत्यापित", "पडताळलेले"],
  appliedFor: ["Applied for:", "इसके लिए आवेदन:", "यासाठी अर्ज:"],
  workerContact: ["Worker Contact", "कामगार का संपर्क", "कामगाराचा संपर्क"],
  notProvided: ["Not provided", "उपलब्ध नहीं", "उपलब्ध नाही"],
  callNow: ["Call Now", "अभी कॉल करें", "आता कॉल करा"],
  whatsapp: ["WhatsApp", "WhatsApp", "WhatsApp"],
  agreedWage: ["Agreed Wage", "तय मजदूरी", "ठरलेली मजुरी"],
  shiftHours: ["Shift Hours", "शिफ्ट के घंटे", "शिफ्टचे तास"],
  payoutStatus: ["Payout Status", "भुगतान की स्थिति", "पेमेंट स्थिती"],
  payout_rated: ["Rated", "रेटिंग दी गई", "रेटिंग दिले"],
  payout_ready: ["Ready to Pay", "भुगतान के लिए तैयार", "पेमेंटसाठी तयार"],
  payout_pending: ["Pending shift", "शिफ्ट बाकी", "शिफ्ट बाकी"],
  yourRating: ["Your rating", "आपकी रेटिंग", "तुमची रेटिंग"],
  rateClose: [
    "Rate Worker & Close Shift",
    "कामगार को रेटिंग दें और शिफ्ट बंद करें",
    "कामगाराला रेटिंग द्या आणि शिफ्ट बंद करा",
  ],
  rateSub: [
    "Submit shift feedback to complete this application.",
    "इस आवेदन को पूरा करने के लिए शिफ्ट की प्रतिक्रिया दें।",
    "हा अर्ज पूर्ण करण्यासाठी शिफ्टचा अभिप्राय द्या.",
  ],
  shiftCompletedChip: ["Shift Completed", "शिफ्ट पूरी हुई", "शिफ्ट पूर्ण झाली"],
  perfScore: ["Performance Score", "प्रदर्शन स्कोर", "कामगिरी गुण"],
  managerNotes: [
    "Site Manager Notes",
    "साइट मैनेजर के नोट्स",
    "साइट मॅनेजरच्या नोंदी",
  ],
  notesPlaceholder: [
    "How did {name} perform on this shift?",
    "इस शिफ्ट में {name} का प्रदर्शन कैसा रहा?",
    "या शिफ्टमध्ये {name} ची कामगिरी कशी होती?",
  ],
  preferred: [
    "Add {name} to my preferred workers for tomorrow",
    "{name} को कल के लिए मेरे पसंदीदा कामगारों में जोड़ें",
    "{name} यांना उद्यासाठी माझ्या आवडत्या कामगारांमध्ये जोडा",
  ],
  submitting: ["Submitting…", "जमा हो रहा है…", "सबमिट होत आहे…"],
  saveDraft: [
    "Save as Draft",
    "ड्राफ्ट के रूप में सहेजें",
    "ड्राफ्ट म्हणून जतन करा",
  ],
  draftSaved: ["Draft saved", "ड्राफ्ट सहेजा गया", "ड्राफ्ट जतन केला"],
  failedRating: [
    "Failed to submit rating",
    "रेटिंग जमा करने में विफल",
    "रेटिंग सबमिट करण्यात अयशस्वी",
  ],
  shiftStaffing: ["SHIFT STAFFING", "शिफ्ट स्टाफिंग", "शिफ्ट स्टाफिंग"],
  confirmedOf: [
    "{a} of {b} Confirmed",
    "{b} में से {a} पक्के",
    "{b} पैकी {a} निश्चित",
  ],
  wageSummary: ["WAGE SUMMARY", "मजदूरी सारांश", "मजुरी सारांश"],
  payVia: ["Pay via {m}", "{m} से भुगतान", "{m} द्वारे पेमेंट"],
  totalWages: [
    "Total wages for this listing's crew",
    "इस लिस्टिंग के कामगारों की कुल मजदूरी",
    "या लिस्टिंगच्या कामगारांची एकूण मजुरी",
  ],
  // ── Workers page ────────────────────────────────────────────────────────
  ws_title: ["Workers", "कामगार", "कामगार"],
  ws_sub: [
    "Everyone who has created a work profile on HireMate. New workers show up here automatically.",
    "HireMate पर वर्क प्रोफ़ाइल बनाने वाले सभी कामगार। नए कामगार यहां अपने आप दिखते हैं।",
    "HireMate वर वर्क प्रोफाइल बनवलेले सर्व कामगार. नवीन कामगार येथे आपोआप दिसतात.",
  ],
  ws_total: ["Total Workers", "कुल कामगार", "एकूण कामगार"],
  ws_newWeek: ["Joined this week", "इस हफ़्ते जुड़े", "या आठवड्यात जोडले गेले"],
  ws_available: ["Available", "उपलब्ध", "उपलब्ध"],
  ws_busy: ["On a job now", "अभी काम पर", "सध्या कामावर"],
  ws_searchPh: [
    "Search by name, skill, phone or area",
    "नाम, कौशल, फ़ोन या इलाके से खोजें",
    "नाव, कौशल्य, फोन किंवा परिसराने शोधा",
  ],
  ws_allSkills: ["All skills", "सभी कौशल", "सर्व कौशल्ये"],
  ws_sort_newest: ["Newest first", "नए पहले", "नवीन आधी"],
  ws_sort_rating: [
    "Top rated first",
    "सबसे अच्छी रेटिंग पहले",
    "सर्वोच्च रेटिंग आधी",
  ],
  ws_sort_name: ["Name A–Z", "नाम A–Z", "नाव A–Z"],
  ws_showing: [
    "Showing {a} of {b} workers",
    "{b} में से {a} कामगार दिख रहे हैं",
    "{b} पैकी {a} कामगार दिसत आहेत",
  ],
  ws_newBanner_1: [
    "{n} new worker just joined",
    "{n} नया कामगार अभी जुड़ा",
    "{n} नवीन कामगार नुकताच जोडला गेला",
  ],
  ws_newBanner_n: [
    "{n} new workers just joined",
    "{n} नए कामगार अभी जुड़े",
    "{n} नवीन कामगार नुकतेच जोडले गेले",
  ],
  ws_dismiss: ["Got it", "ठीक है", "ठीक आहे"],
  ws_badgeNew: ["New", "नया", "नवीन"],
  ws_joinedToday: ["Joined today", "आज जुड़े", "आज जोडले गेले"],
  ws_joinedOn: ["Joined {date}", "{date} को जुड़े", "{date} रोजी जोडले गेले"],
  ws_noSkills: [
    "No skills added",
    "कोई कौशल नहीं जोड़ा",
    "कौशल्य जोडलेले नाही",
  ],
  ws_noLocation: [
    "Location not added",
    "स्थान नहीं जोड़ा",
    "स्थान जोडलेले नाही",
  ],
  ws_none: [
    "No workers have created a profile yet.",
    "अभी तक किसी कामगार ने प्रोफ़ाइल नहीं बनाई।",
    "अजून कोणत्याही कामगाराने प्रोफाइल बनवलेली नाही.",
  ],
  ws_noMatch: [
    "No workers match your search.",
    "आपकी खोज से कोई कामगार नहीं मिला।",
    "तुमच्या शोधाशी जुळणारा कामगार नाही.",
  ],
  ws_loading: [
    "Loading workers…",
    "कामगार लोड हो रहे हैं…",
    "कामगार लोड होत आहेत…",
  ],
  ws_failed: [
    "Could not load workers. Please try again.",
    "कामगार लोड नहीं हो सके। कृपया फिर कोशिश करें।",
    "कामगार लोड होऊ शकले नाहीत. कृपया पुन्हा प्रयत्न करा.",
  ],
  ws_retry: ["Try again", "फिर कोशिश करें", "पुन्हा प्रयत्न करा"],

  // ── Employer navigation, application stages, details, My Jobs, Notifications, Profile ──
  nav_main: ["Employer navigation", "नियोक्ता नेविगेशन", "नियोक्ता नेव्हिगेशन"],
  nav_menu: ["Open menu", "मेनू खोलें", "मेनू उघडा"],
  nav_close: ["Close menu", "मेनू बंद करें", "मेनू बंद करा"],
  nav_dashboard: ["Dashboard", "डैशबोर्ड", "डॅशबोर्ड"],
  nav_myJobs: ["My Jobs", "मेरी नौकरियां", "माझ्या नोकऱ्या"],
  nav_postJob: ["Post a Job", "नौकरी पोस्ट करें", "नोकरी पोस्ट करा"],
  nav_applications: ["Applications", "आवेदन", "अर्ज"],
  nav_accepted: ["Accepted Workers", "स्वीकृत कामगार", "स्वीकारलेले कामगार"],
  nav_active: ["Active Work", "चालू काम", "सुरू असलेले काम"],
  nav_completed: ["Completed Jobs", "पूरे हुए काम", "पूर्ण झालेली कामे"],
  nav_findWorkers: ["Find Workers", "कामगार खोजें", "कामगार शोधा"],
  nav_notifications: ["Notifications", "सूचनाएं", "सूचना"],
  nav_reports: ["My Reports", "मेरी रिपोर्ट", "माझ्या तक्रारी"],
  nav_profile: [
    "Profile & Settings",
    "प्रोफ़ाइल और सेटिंग",
    "प्रोफाइल आणि सेटिंग्ज",
  ],
  tab_new: ["New", "नए", "नवीन"],
  tab_review: ["Under Review", "समीक्षा में", "तपासणीत"],
  tab_offers: [
    "Accepted / Offers Sent",
    "स्वीकृत / ऑफर भेजे",
    "स्वीकारले / ऑफर पाठवल्या",
  ],
  tab_confirmedW: ["Confirmed Workers", "पक्के कामगार", "निश्चित कामगार"],
  tab_activeW: ["Active Workers", "सक्रिय कामगार", "सक्रिय कामगार"],
  tab_completedW: ["Completed", "पूरे हुए", "पूर्ण"],
  tab_declined: ["Declined / Cancelled", "अस्वीकृत / रद्द", "नाकारले / रद्द"],
  badge_new: ["New", "नया", "नवीन"],
  badge_onTheWay: ["On the way", "रास्ते में", "वाटेत"],
  badge_arrived: ["Arrived", "पहुंच गया", "पोहोचला"],
  badge_rejected: ["Offer rejected", "ऑफर अस्वीकार", "ऑफर नाकारली"],
  badge_withdrawn: ["Withdrawn", "वापस लिया", "मागे घेतले"],
  badge_cancelled: ["Cancelled", "रद्द", "रद्द"],
  stat_new: ["New applications", "नए आवेदन", "नवीन अर्ज"],
  stat_offers: ["Offers sent", "भेजे गए ऑफर", "पाठवलेल्या ऑफर"],
  stat_working: ["Confirmed & active", "पक्के और सक्रिय", "निश्चित आणि सक्रिय"],
  stat_completed: ["Completed", "पूरे हुए", "पूर्ण"],
  refresh: ["Refresh", "रीफ़्रेश", "रिफ्रेश"],
  sort_oldest: ["Oldest First", "सबसे पुराने पहले", "सर्वात जुने आधी"],
  sorted_oldest: ["Oldest first", "सबसे पुराने पहले", "सर्वात जुने आधी"],
  clearFilters: ["Clear filters", "फ़िल्टर हटाएं", "फिल्टर काढा"],
  results_1: ["{n} application", "{n} आवेदन", "{n} अर्ज"],
  results_n: ["{n} applications", "{n} आवेदन", "{n} अर्ज"],
  viewDetails: ["View details", "विवरण देखें", "तपशील पहा"],
  emptyTab: [
    "No applications under “{tab}” right now.",
    "“{tab}” में अभी कोई आवेदन नहीं।",
    "“{tab}” मध्ये सध्या कोणताही अर्ज नाही.",
  ],
  errLoad: [
    "Could not load applications. Please check your connection and try again.",
    "आवेदन लोड नहीं हो सके। कृपया कनेक्शन जांचें और फिर कोशिश करें।",
    "अर्ज लोड होऊ शकले नाहीत. कृपया कनेक्शन तपासा आणि पुन्हा प्रयत्न करा.",
  ],
  dt_close: ["Close", "बंद करें", "बंद करा"],
  dt_title: ["Application details", "आवेदन का विवरण", "अर्जाचा तपशील"],
  dt_worker: ["Worker profile", "कामगार प्रोफ़ाइल", "कामगार प्रोफाइल"],
  dt_job: ["Applied job", "आवेदन की गई नौकरी", "अर्ज केलेली नोकरी"],
  dt_payment: ["Salary & payment", "वेतन और भुगतान", "पगार आणि पेमेंट"],
  dt_status: ["Application status", "आवेदन की स्थिति", "अर्जाची स्थिती"],
  dt_actions: ["Actions", "कार्रवाई", "कृती"],
  dt_skills: ["Skills", "कौशल", "कौशल्ये"],
  dt_experience: ["Experience", "अनुभव", "अनुभव"],
  dt_expYears: [
    "{n} years of experience",
    "{n} साल का अनुभव",
    "{n} वर्षांचा अनुभव",
  ],
  dt_expRated: [
    "{n} rated jobs on HireMate",
    "HireMate पर {n} रेटेड काम",
    "HireMate वर {n} रेटेड कामे",
  ],
  dt_expNone: [
    "No experience details shared yet",
    "अनुभव की जानकारी अभी साझा नहीं की",
    "अनुभवाची माहिती अजून दिलेली नाही",
  ],
  dt_about: ["About", "परिचय", "परिचय"],
  dt_documents: ["Documents", "दस्तावेज़", "कागदपत्रे"],
  dt_areas: ["Service areas", "सेवा क्षेत्र", "सेवा क्षेत्रे"],
  dt_message: ["Message from the worker", "कामगार का संदेश", "कामगाराचा संदेश"],
  dt_location: ["Location", "स्थान", "स्थान"],
  dt_jobLocation: ["Job location", "काम की जगह", "कामाचे ठिकाण"],
  dt_paymentMethod: ["Payment method", "भुगतान का तरीका", "पेमेंट पद्धत"],
  dt_filled: ["Positions filled", "भरे गए पद", "भरलेली पदे"],
  dt_noJob: [
    "Job details are not available.",
    "नौकरी का विवरण उपलब्ध नहीं।",
    "नोकरीचा तपशील उपलब्ध नाही.",
  ],
  step_applied: ["Applied", "आवेदन किया", "अर्ज केला"],
  step_offer: ["Offer sent", "ऑफर भेजा", "ऑफर पाठवली"],
  step_confirmed: ["Confirmed", "पक्का", "निश्चित"],
  step_onWay: ["On the way", "रास्ते में", "वाटेत"],
  step_arrived: ["Arrived", "पहुंचा", "पोहोचला"],
  step_completed: ["Completed", "पूरा हुआ", "पूर्ण"],
  track_closed: [
    "This application is closed: {status}.",
    "यह आवेदन बंद है: {status}।",
    "हा अर्ज बंद आहे: {status}.",
  ],
  tl_title: ["Activity timeline", "गतिविधि समयरेखा", "क्रियाकलाप टाइमलाइन"],
  tl_submitted: ["Application received", "आवेदन प्राप्त हुआ", "अर्ज मिळाला"],
  tl_reviewed: [
    "You reviewed the application",
    "आपने आवेदन देखा",
    "तुम्ही अर्ज पाहिला",
  ],
  tl_accepted: [
    "You accepted - offer sent",
    "आपने स्वीकार किया - ऑफर भेजा",
    "तुम्ही स्वीकारले - ऑफर पाठवली",
  ],
  tl_declined: [
    "You declined the application",
    "आपने आवेदन अस्वीकार किया",
    "तुम्ही अर्ज नाकारला",
  ],
  tl_confirmed: [
    "Worker accepted the offer - work confirmed",
    "कामगार ने ऑफर स्वीकार की - काम पक्का",
    "कामगाराने ऑफर स्वीकारली - काम निश्चित",
  ],
  tl_rejected: [
    "Worker rejected the offer",
    "कामगार ने ऑफर अस्वीकार की",
    "कामगाराने ऑफर नाकारली",
  ],
  tl_withdrawn: [
    "Worker withdrew the application",
    "कामगार ने आवेदन वापस लिया",
    "कामगाराने अर्ज मागे घेतला",
  ],
  tl_cancelled: [
    "You cancelled the hire",
    "आपने नियुक्ति रद्द की",
    "तुम्ही नियुक्ती रद्द केली",
  ],
  tl_on_the_way: [
    "Worker is on the way",
    "कामगार रास्ते में है",
    "कामगार वाटेत आहे",
  ],
  tl_arrived: ["Worker arrived", "कामगार पहुंचा", "कामगार पोहोचला"],
  tl_completed: [
    "Employer verified - work completed",
    "नियोक्ता ने पुष्टि की - काम पूरा हुआ",
    "मालकाने पुष्टी केली - काम पूर्ण झाले",
  ],
  declineAskTitle: [
    "Decline this application?",
    "यह आवेदन अस्वीकार करें?",
    "हा अर्ज नाकारायचा?",
  ],
  declineAskMsg: [
    "The worker will be told that the application was declined. This cannot be undone.",
    "कामगार को बताया जाएगा कि आवेदन अस्वीकार हुआ। यह वापस नहीं हो सकता।",
    "कामगाराला अर्ज नाकारल्याचे कळवले जाईल. हे परत करता येणार नाही.",
  ],
  cancelBtn: ["Cancel hire", "नियुक्ति रद्द करें", "नियुक्ती रद्द करा"],
  cancelAsk: [
    "End this hire? The vacancy will be released.",
    "इस नियुक्ति को खत्म करें? पद खाली हो जाएगा।",
    "ही नियुक्ती संपवायची? पद रिक्त होईल.",
  ],
  cancelYes: ["Yes, cancel", "हां, रद्द करें", "होय, रद्द करा"],
  cancelKeep: ["Keep", "रखें", "ठेवा"],
  failedCancel: [
    "Could not cancel. Please try again.",
    "रद्द नहीं हो सका। कृपया फिर कोशिश करें।",
    "रद्द करता आले नाही. कृपया पुन्हा प्रयत्न करा.",
  ],
  note_offer: [
    "Offer sent. Waiting for the worker to confirm.",
    "ऑफर भेजा गया। कामगार की पुष्टि का इंतज़ार है।",
    "ऑफर पाठवली. कामगाराच्या पुष्टीची प्रतीक्षा आहे.",
  ],
  note_withdrawn: [
    "The worker withdrew this application.",
    "कामगार ने यह आवेदन वापस ले लिया।",
    "कामगाराने हा अर्ज मागे घेतला.",
  ],
  note_cancelled: [
    "You cancelled this hire.",
    "आपने यह नियुक्ति रद्द कर दी।",
    "तुम्ही ही नियुक्ती रद्द केली.",
  ],
  mj_title: ["My Jobs", "मेरी नौकरियां", "माझ्या नोकऱ्या"],
  mj_sub: [
    "Every job you have posted, with its applicants and open positions.",
    "आपकी पोस्ट की गई हर नौकरी, आवेदकों और खाली पदों के साथ।",
    "तुम्ही पोस्ट केलेली प्रत्येक नोकरी, अर्जदार आणि रिक्त पदांसह.",
  ],
  mj_search: [
    "Search by title or location",
    "शीर्षक या स्थान से खोजें",
    "शीर्षक किंवा ठिकाणाने शोधा",
  ],
  mj_filled: [
    "{a} of {b} positions filled",
    "{b} में से {a} पद भरे",
    "{b} पैकी {a} पदे भरली",
  ],
  mj_failed: [
    "Could not load your jobs. Please try again.",
    "आपकी नौकरियां लोड नहीं हो सकीं। कृपया फिर कोशिश करें।",
    "तुमच्या नोकऱ्या लोड होऊ शकल्या नाहीत. कृपया पुन्हा प्रयत्न करा.",
  ],
  mj_loading: [
    "Loading your jobs…",
    "आपकी नौकरियां लोड हो रही हैं…",
    "तुमच्या नोकऱ्या लोड होत आहेत…",
  ],
  jm_tab_all: ["All ({n})", "सभी ({n})", "सर्व ({n})"],
  jm_tab_active: ["Active ({n})", "सक्रिय ({n})", "सक्रिय ({n})"],
  jm_tab_filled: ["Filled ({n})", "भरी हुई ({n})", "भरलेल्या ({n})"],
  jm_tab_closed: ["Closed ({n})", "बंद ({n})", "बंद ({n})"],
  jm_tab_completed: ["Completed ({n})", "पूरी हुई ({n})", "पूर्ण ({n})"],
  jm_st_active: ["Active", "सक्रिय", "सक्रिय"],
  jm_st_filled: ["Filled", "भरी हुई", "भरलेली"],
  jm_st_closed: ["Closed", "बंद", "बंद"],
  jm_st_completed: ["Completed", "पूरी हुई", "पूर्ण"],
  jm_category: ["Category", "श्रेणी", "श्रेणी"],
  jm_jobType: ["Job type", "नौकरी का प्रकार", "नोकरीचा प्रकार"],
  jm_pay: ["Pay", "वेतन", "वेतन"],
  jm_total: ["Total vacancies", "कुल पद", "एकूण पदे"],
  jm_available: ["Available", "उपलब्ध", "उपलब्ध"],
  jm_reserved: ["Offers pending", "लंबित ऑफर", "प्रलंबित ऑफर"],
  jm_confirmedW: ["Confirmed workers", "पक्के कामगार", "निश्चित कामगार"],
  jm_pendingApps: ["Pending applications", "लंबित आवेदन", "प्रलंबित अर्ज"],
  jm_created: ["Posted", "पोस्ट किया", "पोस्ट केले"],
  jm_notSet: ["Not set", "तय नहीं", "निश्चित नाही"],
  jt_one_day: ["One day", "एक दिन", "एक दिवस"],
  jt_multi_day: ["Multi-day", "कई दिन", "अनेक दिवस"],
  jt_part_time: ["Part time", "पार्ट टाइम", "अर्धवेळ"],
  jt_full_time: ["Full time", "फुल टाइम", "पूर्णवेळ"],
  jt_contract: ["Contract", "अनुबंध", "करार"],
  jm_view: ["View details", "विवरण देखें", "तपशील पहा"],
  mod_pending_title: [
    "Waiting for review",
    "समीक्षा की प्रतीक्षा में",
    "पुनरावलोकनाच्या प्रतीक्षेत",
  ],
  mod_pending_body: [
    "Workers cannot see this job yet. It goes live once HireMate approves it.",
    "कामगार अभी यह नौकरी नहीं देख सकते। HireMate की मंज़ूरी के बाद यह लाइव होगी।",
    "कामगारांना ही नोकरी अजून दिसत नाही. HireMate ने मंजूर केल्यावर ती लाइव्ह होईल.",
  ],
  mod_rejected_title: ["Job rejected", "नौकरी अस्वीकार की गई", "नोकरी नाकारली"],
  mod_rejected_body: [
    "Workers cannot see this job or apply to it.",
    "कामगार यह नौकरी नहीं देख सकते और न ही आवेदन कर सकते हैं।",
    "कामगार ही नोकरी पाहू शकत नाहीत आणि अर्जही करू शकत नाहीत.",
  ],
  mod_suspended_title: [
    "Job suspended",
    "नौकरी निलंबित की गई",
    "नोकरी निलंबित केली",
  ],
  mod_suspended_body: [
    "Workers cannot see this job or apply to it for now.",
    "फिलहाल कामगार यह नौकरी नहीं देख सकते और न ही आवेदन कर सकते हैं।",
    "सध्या कामगार ही नोकरी पाहू शकत नाहीत आणि अर्जही करू शकत नाहीत.",
  ],
  mod_reason: ["Reason", "कारण", "कारण"],
  mod_contact: [
    "If you think this is a mistake, contact HireMate support.",
    "अगर आपको लगता है कि यह गलती है, तो HireMate सपोर्ट से संपर्क करें।",
    "हे चुकीचे वाटत असल्यास HireMate सपोर्टशी संपर्क साधा.",
  ],
  mod_posted_pending: [
    "Your job was sent for review. Workers will see it once HireMate approves it.",
    "आपकी नौकरी समीक्षा के लिए भेजी गई है। HireMate की मंज़ूरी के बाद कामगार इसे देखेंगे।",
    "तुमची नोकरी पुनरावलोकनासाठी पाठवली आहे. HireMate ने मंजूर केल्यावर कामगारांना ती दिसेल.",
  ],
  jm_edit: ["Edit job", "नौकरी बदलें", "नोकरी बदला"],
  jm_apps: ["View applications", "आवेदन देखें", "अर्ज पहा"],
  jm_close: ["Close job", "नौकरी बंद करें", "नोकरी बंद करा"],
  jm_reopen: ["Reopen job", "नौकरी फिर खोलें", "नोकरी पुन्हा उघडा"],
  jm_fill: ["Mark as filled", "भरी हुई करें", "भरलेली म्हणून नोंदवा"],
  jm_complete: ["Mark as completed", "पूरी हुई करें", "पूर्ण म्हणून नोंदवा"],
  jm_delete: ["Delete job", "नौकरी हटाएं", "नोकरी हटवा"],
  jm_cancel: ["Cancel", "रद्द करें", "रद्द करा"],
  jm_declinePending: [
    "Also decline the {n} pending application(s) and tell those workers",
    "{n} लंबित आवेदन भी अस्वीकार करें और उन कामगारों को बताएं",
    "{n} प्रलंबित अर्जही नाकारा आणि त्या कामगारांना कळवा",
  ],
  jm_closeTitle: [
    "Close this job?",
    "यह नौकरी बंद करें?",
    "ही नोकरी बंद करायची?",
  ],
  jm_closeMsg: [
    "No new applications will be accepted. Confirmed workers keep their work. You can reopen the job later if vacancies are free.",
    "नए आवेदन नहीं लिए जाएंगे। पक्के कामगारों का काम जारी रहेगा। पद खाली हों तो आप बाद में नौकरी फिर खोल सकते हैं।",
    "नवीन अर्ज घेतले जाणार नाहीत. निश्चित कामगारांचे काम सुरू राहील. पदे रिक्त असल्यास नंतर नोकरी पुन्हा उघडता येईल.",
  ],
  jm_fillTitle: [
    "Mark as filled?",
    "भरी हुई करें?",
    "भरलेली म्हणून नोंदवायची?",
  ],
  jm_fillMsg: [
    "The number of workers required becomes the number already accepted or confirmed, and no more workers can be accepted.",
    "आवश्यक कामगारों की संख्या अब तक स्वीकृत या पक्के कामगारों के बराबर हो जाएगी और और कामगार स्वीकार नहीं होंगे।",
    "आवश्यक कामगारांची संख्या आतापर्यंत स्वीकारलेल्या किंवा निश्चित कामगारांइतकी होईल आणि आणखी कामगार स्वीकारता येणार नाहीत.",
  ],
  jm_completeTitle: [
    "Mark as completed?",
    "पूरी हुई करें?",
    "पूर्ण म्हणून नोंदवायची?",
  ],
  jm_completeMsg: [
    "All work is finished. Pending applications will be declined and the job can no longer be edited or reopened.",
    "सारा काम पूरा हो चुका है। लंबित आवेदन अस्वीकार होंगे और नौकरी बदली या फिर खोली नहीं जा सकेगी।",
    "सर्व काम पूर्ण झाले आहे. प्रलंबित अर्ज नाकारले जातील आणि नोकरी बदलता किंवा पुन्हा उघडता येणार नाही.",
  ],
  jm_deleteTitle: ["Delete this job?", "यह नौकरी हटाएं?", "ही नोकरी हटवायची?"],
  jm_deleteMsg: [
    "This job has no applications. Deleting it cannot be undone.",
    "इस नौकरी पर कोई आवेदन नहीं है। हटाना वापस नहीं हो सकता।",
    "या नोकरीवर कोणताही अर्ज नाही. हटवणे परत करता येणार नाही.",
  ],
  jm_done_closed: ["Job closed.", "नौकरी बंद हो गई।", "नोकरी बंद झाली."],
  jm_done_reopened: [
    "Job reopened.",
    "नौकरी फिर खुल गई।",
    "नोकरी पुन्हा उघडली.",
  ],
  jm_done_filled: [
    "Job marked as filled.",
    "नौकरी भरी हुई दर्ज हुई।",
    "नोकरी भरलेली म्हणून नोंदवली.",
  ],
  jm_done_completed: [
    "Job marked as completed.",
    "नौकरी पूरी हुई दर्ज हुई।",
    "नोकरी पूर्ण म्हणून नोंदवली.",
  ],
  jm_done_deleted: ["Job deleted.", "नौकरी हटा दी गई।", "नोकरी हटवली."],
  jm_actionFailed: [
    "That did not work. Please try again.",
    "यह नहीं हो सका। कृपया फिर कोशिश करें।",
    "हे झाले नाही. कृपया पुन्हा प्रयत्न करा.",
  ],
  jm_emptyTab: [
    "No jobs in this group.",
    "इस समूह में कोई नौकरी नहीं।",
    "या गटात कोणतीही नोकरी नाही.",
  ],
  jd_back: [
    "Back to My Jobs",
    "मेरी नौकरियों पर वापस",
    "माझ्या नोकऱ्यांकडे परत",
  ],
  jd_notFound: [
    "This job was not found.",
    "यह नौकरी नहीं मिली।",
    "ही नोकरी सापडली नाही.",
  ],
  jd_info: ["Job information", "नौकरी की जानकारी", "नोकरीची माहिती"],
  jd_payment: ["Payment", "भुगतान", "देयक"],
  jd_work: ["Work details", "काम का विवरण", "कामाचा तपशील"],
  jd_location: ["Location", "स्थान", "ठिकाण"],
  jd_vacancies: ["Vacancies", "पद", "पदे"],
  jd_applications: ["Applications", "आवेदन", "अर्ज"],
  jd_workers: ["Confirmed workers", "पक्के कामगार", "निश्चित कामगार"],
  jd_noWorkers: [
    "No confirmed workers yet.",
    "अभी कोई पक्का कामगार नहीं।",
    "अजून कोणताही निश्चित कामगार नाही.",
  ],
  jd_skills: ["Required skills", "आवश्यक कौशल", "आवश्यक कौशल्ये"],
  jd_experience: ["Experience", "अनुभव", "अनुभव"],
  jd_description: ["Description", "विवरण", "वर्णन"],
  jd_payType: ["Payment type", "भुगतान प्रकार", "देयक प्रकार"],
  jd_payMethod: ["Payment method", "भुगतान का तरीका", "देयकाची पद्धत"],
  jd_payDetails: ["Payment details", "भुगतान विवरण", "देयक तपशील"],
  jd_schedule: ["Work schedule", "काम का समय", "कामाचे वेळापत्रक"],
  jd_start: ["Start date", "शुरू होने की तारीख", "सुरू होण्याची तारीख"],
  jd_duration: ["Duration", "अवधि", "कालावधी"],
  jd_instructions: ["Work instructions", "काम के निर्देश", "कामाच्या सूचना"],
  jd_address: ["Address", "पता", "पत्ता"],
  jd_contact: ["On-site contact", "साइट संपर्क", "साइट संपर्क"],
  jd_ratingNone: ["Not rated", "रेटिंग नहीं", "रेटिंग नाही"],
  jd_statusWorker_confirmed: ["Confirmed", "पक्का", "निश्चित"],
  jd_statusWorker_on_the_way: ["On the way", "रास्ते में", "वाटेत"],
  jd_statusWorker_arrived: ["Arrived", "पहुंच गया", "पोहोचला"],
  jd_statusWorker_completed: ["Completed", "पूरा हुआ", "पूर्ण"],
  jd_s_pending: ["Pending", "लंबित", "प्रलंबित"],
  jd_s_offers: ["Offers sent", "भेजे गए ऑफर", "पाठवलेले ऑफर"],
  jd_s_confirmed: ["Confirmed", "पक्के", "निश्चित"],
  jd_s_active: ["On the job", "काम पर", "कामावर"],
  jd_s_completed: ["Completed", "पूरे", "पूर्ण"],
  jd_s_declined: [
    "Declined / ended",
    "अस्वीकृत / समाप्त",
    "नाकारलेले / संपलेले",
  ],
  ds_filledJobs: ["Filled Jobs", "भरी हुई नौकरियां", "भरलेल्या नोकऱ्या"],
  ds_completedJobs: ["Completed Jobs", "पूरी हुई नौकरियां", "पूर्ण नोकऱ्या"],
  ds_pending: ["Pending Applications", "लंबित आवेदन", "प्रलंबित अर्ज"],
  ds_confirmed: ["Confirmed Workers", "पक्के कामगार", "निश्चित कामगार"],
  ds_available: ["Available Vacancies", "उपलब्ध पद", "उपलब्ध पदे"],
  aw_title: ["Active Work", "चालू काम", "सुरू असलेले काम"],
  aw_sub: [
    "Confirmed workers who are on the way, on site or finishing the job.",
    "पक्के कामगार जो रास्ते में हैं, साइट पर हैं या काम पूरा कर रहे हैं।",
    "निश्चित कामगार जे वाटेत आहेत, साइटवर आहेत किंवा काम पूर्ण करत आहेत.",
  ],
  aw_empty: [
    "No active work right now.",
    "अभी कोई चालू काम नहीं है।",
    "सध्या कोणतेही सुरू असलेले काम नाही.",
  ],
  aw_emptySub: [
    "Workers appear here after they confirm your offer.",
    "कामगार ऑफर पक्का करने के बाद यहाँ दिखते हैं।",
    "कामगारांनी ऑफर निश्चित केल्यावर ते येथे दिसतात.",
  ],
  aw_doneTitle: ["Completed Jobs", "पूरे हुए काम", "पूर्ण झालेली कामे"],
  aw_doneSub: [
    "Verified finished work, with payment and reviews.",
    "पुष्टि किया हुआ पूरा काम, भुगतान और समीक्षा सहित।",
    "पुष्टी झालेले पूर्ण काम, पेमेंट आणि पुनरावलोकनासह.",
  ],
  aw_doneEmpty: [
    "No completed jobs yet.",
    "अभी कोई काम पूरा नहीं हुआ।",
    "अजून कोणतेही काम पूर्ण झालेले नाही.",
  ],
  aw_doneEmptySub: [
    "Work you confirm as finished will be listed here.",
    "जिस काम को आप पूरा मानेंगे वह यहाँ दिखेगा।",
    "तुम्ही पूर्ण म्हणून पुष्टी केलेले काम येथे दिसेल.",
  ],
  aw_schedule: ["Schedule", "समय", "वेळ"],
  aw_notSet: ["Not set", "तय नहीं", "ठरलेले नाही"],
  aw_payment: ["Payment", "भुगतान", "पेमेंट"],
  aw_lastActivity: ["Last activity", "अंतिम गतिविधि", "शेवटची हालचाल"],
  aw_requested: [
    "Completion requested",
    "पूरा होने का अनुरोध",
    "पूर्णत्वाची विनंती",
  ],
  aw_reviewBtn: ["Review completion", "पूरा होना जांचें", "पूर्णत्व तपासा"],
  aw_details: ["Details", "विवरण", "तपशील"],
  aw_call: ["Call", "कॉल", "कॉल"],
  aw_whatsapp: ["WhatsApp", "WhatsApp", "WhatsApp"],
  aw_approveTitle: [
    "Confirm that the work is completed?",
    "पुष्टि करें कि काम पूरा हुआ?",
    "काम पूर्ण झाल्याची पुष्टी करायची?",
  ],
  aw_approveMsg: [
    "The job is marked completed with today's date and time. You can then rate the worker. This cannot be undone.",
    "काम आज की तिथि और समय के साथ पूरा दर्ज होगा। इसके बाद आप कामगार को रेट कर सकते हैं। यह वापस नहीं होगा।",
    "काम आजची तारीख आणि वेळेसह पूर्ण नोंदवले जाईल. त्यानंतर तुम्ही कामगाराला रेट करू शकता. हे परत करता येणार नाही.",
  ],
  aw_approveBtn: [
    "Confirm completion",
    "पूरा होना पक्का करें",
    "पूर्णत्व निश्चित करा",
  ],
  aw_rejectBtn: ["Not finished", "पूरा नहीं हुआ", "पूर्ण झाले नाही"],
  aw_rejectTitle: [
    "Why is the work not finished?",
    "काम पूरा क्यों नहीं हुआ?",
    "काम पूर्ण का झाले नाही?",
  ],
  aw_rejectMsg: [
    "The worker will see your reason and can ask again once the work is done.",
    "कामगार आपका कारण देखेगा और काम पूरा होने पर दोबारा कह सकेगा।",
    "कामगार तुमचे कारण पाहील आणि काम झाल्यावर पुन्हा विनंती करू शकेल.",
  ],
  aw_rejectSend: ["Send reason", "कारण भेजें", "कारण पाठवा"],
  aw_reason: ["Reason", "कारण", "कारण"],
  aw_reasonShort: [
    "Please write a short reason (at least 3 letters).",
    "कृपया छोटा कारण लिखें (कम से कम 3 अक्षर)।",
    "कृपया थोडक्यात कारण लिहा (किमान 3 अक्षरे).",
  ],
  aw_cancelTitle: [
    "Cancel this hire?",
    "यह नियुक्ति रद्द करें?",
    "ही नियुक्ती रद्द करायची?",
  ],
  aw_cancelMsg: [
    "The worker is told and the vacancy opens again. The record stays in your history.",
    "कामगार को बताया जाएगा और पद फिर खाली होगा। रिकॉर्ड आपके इतिहास में रहेगा।",
    "कामगाराला कळवले जाईल आणि जागा पुन्हा रिक्त होईल. नोंद तुमच्या इतिहासात राहील.",
  ],
  aw_cancelWhy: [
    "Why are you cancelling?",
    "आप क्यों रद्द कर रहे हैं?",
    "तुम्ही का रद्द करत आहात?",
  ],
  aw_keep: ["Keep it", "रहने दें", "तसेच ठेवा"],
  aw_failed: [
    "That did not work. Please try again.",
    "यह नहीं हो सका। कृपया फिर कोशिश करें।",
    "हे झाले नाही. कृपया पुन्हा प्रयत्न करा.",
  ],
  aw_okApproved: [
    "Work marked as completed.",
    "काम पूरा दर्ज हुआ।",
    "काम पूर्ण नोंदवले.",
  ],
  aw_okRejected: [
    "Sent back to the worker with your reason.",
    "आपके कारण के साथ कामगार को वापस भेजा गया।",
    "तुमच्या कारणासह कामगाराला परत पाठवले.",
  ],
  aw_okCancelled: [
    "Hire cancelled.",
    "नियुक्ति रद्द हुई।",
    "नियुक्ती रद्द झाली.",
  ],
  aw_progress: ["Work progress", "काम की प्रगति", "कामाची प्रगती"],
  aw_workDate: ["Work date", "काम की तिथि", "कामाची तारीख"],
  aw_completedOn: ["Completed on", "पूरा होने की तिथि", "पूर्ण झाल्याची तारीख"],
  aw_finalStatus: ["Final status", "अंतिम स्थिति", "अंतिम स्थिती"],
  aw_skills: ["Skills", "कौशल", "कौशल्ये"],
  aw_rateWorker: ["Rate the worker", "कामगार को रेट करें", "कामगाराला रेट करा"],
  aw_rateHow: ["How was the work?", "काम कैसा रहा?", "काम कसे होते?"],
  aw_rateNote: [
    "Write a short review (optional)",
    "छोटी समीक्षा लिखें (वैकल्पिक)",
    "थोडक्यात पुनरावलोकन लिहा (ऐच्छिक)",
  ],
  aw_rateSubmit: ["Submit rating", "रेटिंग भेजें", "रेटिंग पाठवा"],
  aw_rateNeed: [
    "Please choose a star rating.",
    "कृपया स्टार रेटिंग चुनें।",
    "कृपया स्टार रेटिंग निवडा.",
  ],
  aw_rateSaved: ["Rating saved.", "रेटिंग सहेजी गई।", "रेटिंग जतन झाले."],
  aw_yourRating: ["Your rating", "आपकी रेटिंग", "तुमचे रेटिंग"],
  aw_theirRating: [
    "Worker's rating of you",
    "कामगार की आपको रेटिंग",
    "कामगाराचे तुम्हाला रेटिंग",
  ],
  aw_notRated: ["Not rated yet", "अभी रेटिंग नहीं", "अजून रेटिंग नाही"],
  aw_cancelledReason: [
    "Cancellation reason",
    "रद्द करने का कारण",
    "रद्द करण्याचे कारण",
  ],
  aw_rejectedReason: [
    "Completion not accepted",
    "पूरा होना स्वीकार नहीं",
    "पूर्णत्व स्वीकारले नाही",
  ],
  aw_awaitingWorker: [
    "Waiting for the worker to finish.",
    "कामगार के काम पूरा करने का इंतज़ार।",
    "कामगाराने काम पूर्ण करण्याची प्रतीक्षा.",
  ],
  aw_filterAll: ["All", "सभी", "सर्व"],
  aw_filterDone: ["Completed", "पूर्ण", "पूर्ण"],
  aw_filterCancelled: ["Cancelled", "रद्द", "रद्द"],
  aw_noGroup: [
    "No records in this group.",
    "इस समूह में कोई रिकॉर्ड नहीं।",
    "या गटात कोणतीही नोंद नाही.",
  ],
  aw_back: ["Close", "बंद करें", "बंद करा"],
  tl_completion_requested: [
    "Worker says the work is finished",
    "कामगार ने काम पूरा होना बताया",
    "कामगाराने काम पूर्ण झाल्याचे सांगितले",
  ],
  tl_completion_rejected: [
    "You did not accept completion",
    "आपने पूरा होना स्वीकार नहीं किया",
    "तुम्ही पूर्णत्व स्वीकारले नाही",
  ],
  aw_trackLink: [
    "Manage this work in Active Work",
    "इस काम को चालू काम में संभालें",
    "हे काम सुरू असलेल्या कामात हाताळा",
  ],
  aw_pendingBanner: [
    "{n} completion request(s) waiting for your review",
    "{n} पूरा होने के अनुरोध आपकी जांच के इंतज़ार में",
    "{n} पूर्णत्व विनंत्या तुमच्या तपासणीची वाट पाहत आहेत",
  ],
  nt_title: ["Notifications", "सूचनाएं", "सूचना"],
  nt_sub: [
    "Updates about your jobs and applicants.",
    "आपकी नौकरियों और आवेदकों के अपडेट।",
    "तुमच्या नोकऱ्या आणि अर्जदारांबद्दलचे अपडेट.",
  ],
  nt_all: ["All", "सभी", "सर्व"],
  nt_unread: ["Unread", "अपठित", "न वाचलेले"],
  nt_markAll: ["Mark all as read", "सभी पढ़ा हुआ करें", "सर्व वाचलेले करा"],
  nt_empty: [
    "You are all caught up.",
    "आप सब देख चुके हैं।",
    "तुम्ही सर्व पाहिले आहे.",
  ],
  nt_emptyUnread: [
    "No unread notifications.",
    "कोई अपठित सूचना नहीं।",
    "न वाचलेली सूचना नाही.",
  ],
  nt_loadMore: ["Load more", "और लोड करें", "आणखी लोड करा"],
  nt_failed: [
    "Could not load notifications. Please try again.",
    "सूचनाएं लोड नहीं हो सकीं। कृपया फिर कोशिश करें।",
    "सूचना लोड होऊ शकल्या नाहीत. कृपया पुन्हा प्रयत्न करा.",
  ],
  nt_dismiss: ["Dismiss", "हटाएं", "काढा"],
  pf_title: [
    "Profile & Settings",
    "प्रोफ़ाइल और सेटिंग",
    "प्रोफाइल आणि सेटिंग्ज",
  ],
  pf_sub: [
    "Your employer account and preferences.",
    "आपका नियोक्ता खाता और पसंद।",
    "तुमचे नियोक्ता खाते आणि पसंती.",
  ],
  pf_account: ["Account", "खाता", "खाते"],
  pf_company: ["Company name", "कंपनी का नाम", "कंपनीचे नाव"],
  pf_email: ["Email", "ईमेल", "ईमेल"],
  pf_language: ["Language", "भाषा", "भाषा"],
  pf_languageSub: [
    "Used across all employer pages.",
    "सभी नियोक्ता पेजों पर उपयोग होती है।",
    "सर्व नियोक्ता पेजवर वापरली जाते.",
  ],
  pf_logout: ["Log out", "लॉगआउट", "लॉगआउट"],
  pf_badge: ["Employer account", "नियोक्ता खाता", "नियोक्ता खाते"],
  pf_copy: ["Copy", "कॉपी करें", "कॉपी करा"],
  pf_copied: ["Copied", "कॉपी हो गया", "कॉपी झाले"],
  pf_session: ["Session", "सेशन", "सेशन"],
  pf_logoutSub: [
    "Sign out of HireMate on this device.",
    "इस डिवाइस पर HireMate से साइन आउट करें।",
    "या डिव्हाइसवर HireMate मधून साइन आउट करा.",
  ],
  pf_edit: ["Edit profile", "प्रोफ़ाइल बदलें", "प्रोफाइल संपादित करा"],
  pf_details: ["Company details", "कंपनी की जानकारी", "कंपनीची माहिती"],
  pf_detailsSub: [
    "Workers see this when they view your jobs.",
    "वर्कर आपकी जॉब देखते समय इसे देखते हैं।",
    "कामगार तुमची जॉब पाहताना हे पाहतात.",
  ],
  pf_contactName: ["Contact person", "संपर्क व्यक्ति", "संपर्क व्यक्ती"],
  pf_phone: ["Phone", "फ़ोन", "फोन"],
  pf_location: ["Location", "स्थान", "ठिकाण"],
  pf_city: ["City", "शहर", "शहर"],
  pf_state: ["State", "राज्य", "राज्य"],
  pf_notAdded: ["Not added", "जोड़ा नहीं गया", "जोडलेले नाही"],
  pf_emailLocked: [
    "Email is your login and can't be changed here.",
    "ईमेल आपका लॉगिन है और यहाँ नहीं बदला जा सकता।",
    "ईमेल हे तुमचे लॉगिन आहे आणि येथे बदलता येत नाही.",
  ],
  pf_save: ["Save changes", "बदलाव सेव करें", "बदल जतन करा"],
  pf_saving: ["Saving…", "सेव हो रहा है…", "जतन होत आहे…"],
  pf_cancel: ["Cancel", "रद्द करें", "रद्द करा"],
  pf_saved: [
    "Profile updated.",
    "प्रोफ़ाइल अपडेट हो गई।",
    "प्रोफाइल अपडेट झाली.",
  ],
  pf_saveFailed: [
    "Could not save. Please try again.",
    "सेव नहीं हो सका। कृपया फिर कोशिश करें।",
    "जतन होऊ शकले नाही. कृपया पुन्हा प्रयत्न करा.",
  ],
  pf_loadFailed: [
    "Could not load your company details.",
    "आपकी कंपनी की जानकारी लोड नहीं हो सकी।",
    "तुमची कंपनीची माहिती लोड होऊ शकली नाही.",
  ],
  pf_changePhoto: ["Change photo", "फ़ोटो बदलें", "फोटो बदला"],
  pf_addPhoto: ["Add photo", "फ़ोटो जोड़ें", "फोटो जोडा"],
  pf_removePhoto: ["Remove photo", "फ़ोटो हटाएं", "फोटो काढा"],
  pf_photoFailed: [
    "Could not update the photo. Please try again.",
    "फ़ोटो अपडेट नहीं हो सकी। कृपया फिर कोशिश करें।",
    "फोटो अपडेट होऊ शकला नाही. कृपया पुन्हा प्रयत्न करा.",
  ],
  pf_photoInvalid: [
    "Please choose a JPG, PNG or WebP image.",
    "कृपया JPG, PNG या WebP इमेज चुनें।",
    "कृपया JPG, PNG किंवा WebP इमेज निवडा.",
  ],
  pf_retry: ["Retry", "फिर कोशिश करें", "पुन्हा प्रयत्न करा"],
  pf_errName: [
    "Company name must be 2–100 characters.",
    "कंपनी का नाम 2–100 अक्षरों का होना चाहिए।",
    "कंपनीचे नाव २–१०० अक्षरांचे असावे.",
  ],
  pf_errPhone: [
    "Enter a valid phone number (10–15 digits).",
    "सही फ़ोन नंबर डालें (10–15 अंक)।",
    "योग्य फोन नंबर टाका (१०–१५ अंक).",
  ],
  lt_track: ["Track worker", "वर्कर को ट्रैक करें", "कामगाराला ट्रॅक करा"],
  lt_title: ["Live tracking", "लाइव ट्रैकिंग", "लाइव्ह ट्रॅकिंग"],
  lt_close: ["Close", "बंद करें", "बंद करा"],
  lt_workers: ["Active workers", "सक्रिय वर्कर", "सक्रिय कामगार"],
  lt_live: ["Live", "लाइव", "लाइव्ह"],
  lt_notSharing: ["Not sharing", "शेयर नहीं कर रहे", "शेअर करत नाहीत"],
  lt_offline: ["Offline", "ऑफ़लाइन", "ऑफलाइन"],
  lt_waiting: [
    "Waiting for location",
    "लोकेशन का इंतज़ार",
    "ठिकाणाची प्रतीक्षा",
  ],
  lt_ended: ["Ended", "समाप्त", "संपले"],
  lt_lastUpdate: ["Last update", "आखिरी अपडेट", "शेवटचे अपडेट"],
  lt_secondsAgo: ["{n} sec ago", "{n} सेकंड पहले", "{n} सेकंद आधी"],
  lt_minutesAgo: ["{n} min ago", "{n} मिनट पहले", "{n} मिनिटांपूर्वी"],
  lt_hoursAgo: ["{n} h ago", "{n} घंटे पहले", "{n} तासांपूर्वी"],
  lt_accuracy: [
    "Accuracy about {n} m",
    "सटीकता लगभग {n} मी",
    "अचूकता सुमारे {n} मी",
  ],
  lt_distance: [
    "{n} km from the site (straight line)",
    "साइट से {n} किमी (सीधी दूरी)",
    "साइटपासून {n} किमी (सरळ अंतर)",
  ],
  lt_workStatus: ["Work status", "काम की स्थिति", "कामाची स्थिती"],
  lt_site: ["Job site", "काम की जगह", "कामाचे ठिकाण"],
  lt_worker: ["Worker", "वर्कर", "कामगार"],
  lt_recenter: [
    "Re-center map",
    "मैप फिर से केंद्र में लाएं",
    "नकाशा पुन्हा मध्यभागी आणा",
  ],
  lt_msgNotEnabled: [
    "{name} has not turned on location sharing. Their location will appear here as soon as they do.",
    "{name} ने लोकेशन शेयरिंग चालू नहीं की है। चालू करते ही उनकी लोकेशन यहाँ दिखेगी।",
    "{name} यांनी लोकेशन शेअरिंग चालू केलेले नाही. चालू करताच त्यांचे ठिकाण येथे दिसेल.",
  ],
  lt_msgWaiting: [
    "Sharing is on. Waiting for {name}'s first location update…",
    "शेयरिंग चालू है। {name} की पहली लोकेशन का इंतज़ार…",
    "शेअरिंग चालू आहे. {name} यांच्या पहिल्या ठिकाणाची प्रतीक्षा…",
  ],
  lt_msgStale: [
    "No update for {n} min. {name} may be offline or have closed the app. Showing the last known position.",
    "{n} मिनट से कोई अपडेट नहीं। {name} ऑफ़लाइन हो सकते हैं या ऐप बंद कर दिया हो। आखिरी ज्ञात जगह दिखाई जा रही है।",
    "{n} मिनिटांपासून अपडेट नाही. {name} ऑफलाइन असू शकतात किंवा अ‍ॅप बंद केले असेल. शेवटचे ज्ञात ठिकाण दाखवले आहे.",
  ],
  lt_msgEnded: [
    "This work is over, so location tracking has stopped.",
    "यह काम खत्म हो चुका है, इसलिए लोकेशन ट्रैकिंग बंद हो गई है।",
    "हे काम संपले आहे, त्यामुळे लोकेशन ट्रॅकिंग थांबले आहे.",
  ],
  lt_msgNoDest: [
    "This job has no pinned map location, so the destination cannot be shown.",
    "इस काम की कोई मैप लोकेशन पिन नहीं है, इसलिए गंतव्य नहीं दिखाया जा सकता।",
    "या कामाचे नकाशावर ठिकाण पिन केलेले नाही, त्यामुळे गंतव्य दाखवता येत नाही.",
  ],
  lt_msgNetwork: [
    "Cannot reach the server. Retrying…",
    "सर्वर से संपर्क नहीं हो पा रहा। फिर कोशिश हो रही है…",
    "सर्व्हरशी संपर्क होत नाही. पुन्हा प्रयत्न सुरू आहे…",
  ],
  lt_msgFailed: [
    "Could not load the location. Retrying…",
    "लोकेशन लोड नहीं हो सकी। फिर कोशिश हो रही है…",
    "ठिकाण लोड होऊ शकले नाही. पुन्हा प्रयत्न सुरू आहे…",
  ],
  lt_msgForbidden: [
    "You are not allowed to track this worker.",
    "आपको इस वर्कर को ट्रैक करने की अनुमति नहीं है।",
    "तुम्हाला या कामगाराला ट्रॅक करण्याची परवानगी नाही.",
  ],
  lt_realtime: [
    "Updating live",
    "लाइव अपडेट हो रहा है",
    "लाइव्ह अपडेट होत आहे",
  ],
  lt_polling: [
    "Live connection is down. Checking every few seconds.",
    "लाइव कनेक्शन बंद है। हर कुछ सेकंड में जाँच हो रही है।",
    "लाइव्ह कनेक्शन बंद आहे. काही सेकंदांनी तपासले जात आहे.",
  ],
  lt_start: ["Where they started", "जहाँ से शुरू किया", "जिथून सुरू केले"],
  lt_privacy: [
    "You can see this because {name} chose to share it for this job. It disappears when the work ends.",
    "आप यह इसलिए देख सकते हैं क्योंकि {name} ने इस काम के लिए इसे शेयर करना चुना है। काम खत्म होने पर यह हट जाती है।",
    "तुम्ही हे पाहू शकता कारण {name} यांनी या कामासाठी ते शेअर करणे निवडले आहे. काम संपल्यावर ते काढले जाते.",
  ],
  nt_read: ["Read", "पढ़े गए", "वाचलेले"],
  nt_emptyRead: [
    "No read notifications.",
    "कोई पढ़ी हुई सूचना नहीं।",
    "वाचलेली सूचना नाही.",
  ],
  nt_markRead: ["", "", ""],

  
} as const satisfies Record<string, Entry>;

export type EmployerKey = keyof typeof TEXT;
type Vars = Record<string, string | number>;

const INDEX: Record<Language, 0 | 1 | 2> = { en: 0, hi: 1, mr: 2 };
const LOCALE: Record<Language, string> = {
  en: "en-IN",
  hi: "hi-IN",
  mr: "mr-IN",
};

function translate(language: Language, key: EmployerKey, vars?: Vars): string {
  const entry: Entry | undefined = TEXT[key];
  if (!entry) return String(key);
  const text = entry[INDEX[language]] || entry[0];
  return vars
    ? text.replace(/\{(\w+)\}/g, (_, name: string) =>
        String(vars[name] ?? `{${name}}`),
      )
    : text;
}

/** **bold** markers become <b> elements. */
function renderRich(text: string): ReactNode {
  return text
    .split("**")
    .map((part, i) =>
      i % 2 === 1 ? <b key={i}>{part}</b> : <Fragment key={i}>{part}</Fragment>,
    );
}

export function useEmployerT() {
  const { language } = useLanguage();

  const tr = useCallback(
    (key: EmployerKey, vars?: Vars) => translate(language, key, vars),
    [language],
  );
  /** Picks `<base>_1` when n is 1, otherwise `<base>_n`; {n} is filled in automatically. */
  const trp = useCallback(
    (base: string, n: number, vars?: Vars) =>
      translate(language, `${base}_${n === 1 ? "1" : "n"}` as EmployerKey, {
        n,
        ...vars,
      }),
    [language],
  );
  const rich = useCallback(
    (key: EmployerKey, vars?: Vars) =>
      renderRich(translate(language, key, vars)),
    [language],
  );
  /** Picks the shown language out of a { en, hi, mr } value saved with a job. */
  const loc = useCallback(
    (
      value?: ({ en: string } & Partial<Record<Language, string>>) | string,
    ): string =>
      !value
        ? ""
        : typeof value === "string"
          ? value
          : value[language] || value.en || "",
    [language],
  );

  return { tr, trp, rich, loc, language, locale: LOCALE[language] };
}
