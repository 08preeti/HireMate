import { test, describe } from "node:test";
import assert from "node:assert/strict";

process.env.MONGODB_URI ||= "mongodb://localhost/unused";
process.env.JWT_SECRET ||= "test-secret";

const { generateAssistantResponse } = await import("../src/services/llmProvider.js");
const { handleIndicConversationalQuery } = await import("../src/services/indicConversationalEngine.js");
const { executeTool } = await import("../src/services/toolRegistry.js");

function createMockToolExecutor() {
  const sampleJobs = [
    { id: "job-1", title: "Scaffolder", dailyWage: 950, location: "Nashik" },
    { id: "job-2", title: "Waterproofing Worker", dailyWage: 900, location: "Pune" },
    { id: "job-3", title: "Painter", dailyWage: 850, location: "Nashik" },
    { id: "job-4", title: "Door & Window Fitter", dailyWage: 470, location: "Dwarka, Nashik" },
  ];
  const sampleApps = [
    {
      id: "app-1",
      jobId: "job-1",
      jobTitle: "Scaffolder",
      status: "pending",
      isCompleted: false,
      rating: 0,
      review: "",
    },
    {
      id: "app-2",
      jobId: "job-2",
      jobTitle: "Waterproofing Worker",
      status: "completed",
      isCompleted: true,
      rating: 5,
      review: "Very neat waterproofing work and on time.",
    },
    {
      id: "app-3",
      jobId: "job-3",
      jobTitle: "Painter",
      status: "confirmed",
      isCompleted: false,
      rating: 0,
      review: "",
    },
  ];

  return async (toolName, params: any = {}, _auth = {}, { isConfirmed = false } = {}) => {
    if (toolName === "search_jobs") {
      const term = (params.category || params.query || "").toLowerCase();
      const tokens = term.split(/\s+/).filter((t) => t.length > 1);
      const matched = term
        ? sampleJobs.filter((j) => {
            const title = j.title.toLowerCase();
            return title.includes(term) || (tokens.length > 0 && tokens.every((t) => title.includes(t)));
          })
        : sampleJobs;
      return { count: matched.length, jobs: matched };
    }
    if (toolName === "apply_for_job") {
      const job = sampleJobs.find((j) => j.id === params.jobId);
      if (!job) throw new Error("Job not found");
      if (isConfirmed) {
        return {
          success: true,
          message: `Application submitted successfully for ${job.title}!`,
          applicationId: "app-new-1",
        };
      }
      return {
        requiresConfirmation: true,
        action: "apply_for_job",
        title: "Confirm Job Application",
        summary: `Apply for ${job.title} at ₹${job.dailyWage}/day in ${job.location}?`,
        details: { jobId: job.id, jobTitle: job.title, dailyWage: job.dailyWage, location: job.location },
      };
    }
    if (toolName === "get_my_applications") {
      const hint = (params.jobHint || "").toLowerCase();
      const matched = hint
        ? sampleApps.filter(
            (a) =>
              a.jobTitle.toLowerCase().includes(hint) ||
              hint.split(/\s+/).some((t) => t.length > 2 && a.jobTitle.toLowerCase().includes(t)),
          )
        : [];
      return {
        count: sampleApps.length,
        jobHint: params.jobHint || "",
        matchedApplications: matched,
        applications: sampleApps,
      };
    }
    if (toolName === "get_my_ratings") {
      const hint = (params.jobHint || "").toLowerCase();
      const ratedJobs = sampleApps.filter((a) => a.rating > 0);
      const matched = hint
        ? sampleApps.filter(
            (a) =>
              a.jobTitle.toLowerCase().includes(hint) ||
              hint
                .split(/\s+/)
                .filter((t) => t !== "worker" && t !== "job" && t.length > 2)
                .some((t) => a.jobTitle.toLowerCase().includes(t)),
          )
        : [];
      return {
        role: "worker",
        overallRating: 5,
        totalReviews: 1,
        ratedCount: 1,
        jobHint: params.jobHint || "",
        matchedApplications: matched,
        ratedJobs,
      };
    }
    if (toolName === "get_my_profile") {
      return {
        role: "worker",
        profile: {
          id: "test-worker-1",
          name: "Adil Inamdar",
          skills: "Waterproofing, Scaffolder",
          location: "Nashik",
          experienceYears: 4,
          rating: 5,
          totalReviews: 1,
          verified: true,
          verificationStatus: "approved",
        },
      };
    }
    if (toolName === "respond_to_offer") {
      return {
        requiresConfirmation: true,
        action: "respond_to_offer",
        title: "Confirm Job Cancellation",
        summary: `Cancel job for ${params.jobHint || "Plumber"}?`,
        details: { applicationId: "app-3", response: "rejected" },
      };
    }
    if (toolName === "get_platform_help") {
      return executeTool(toolName, params, { id: "test-worker-1", role: "worker" });
    }
    throw new Error(`Unexpected tool ${toolName}`);
  };
}

describe("HireMate JARVIS Conversational & Intent Engine", () => {
  const executeToolFn = createMockToolExecutor();

  test("Cancellations of pending confirmations are handled gracefully with full phrases", async () => {
    const mockContext = {
      pendingContext: {
        awaitingConfirmation: {
          action: "respond_to_offer",
          title: "Confirm Offer Acceptance",
          summary: "Accept job offer for Painter required at ₹850/day?",
        },
      },
    };

    const cancelPhrases = [
      "Don't proceed",
      "cancel this job",
      "no",
      "nahi",
      "cancel it",
      "rehne do",
    ];

    for (const phrase of cancelPhrases) {
      const res = await generateAssistantResponse({
        message: phrase,
        context: mockContext,
        auth: { id: "test-worker-1", role: "worker" },
        userDoc: { name: "rahul" },
        executeToolFn,
      });

      assert.ok(
        res.reply.toLowerCase().includes("cancelled") ||
          res.reply.toLowerCase().includes("रद्द"),
        `Failed for phrase: ${phrase}`,
      );
      assert.equal(res.action?.type, "cancel_confirmation");
    }
  });

  test("Cancel plumber job triggers respond_to_offer and NOT search_jobs", async () => {
    const res = await generateAssistantResponse({
      message: "cancel the plumber job",
      context: {},
      auth: { id: "test-worker-1", role: "worker" },
      userDoc: { name: "rahul" },
      executeToolFn,
    });

    assert.notEqual(
      res.executedTool,
      "search_jobs",
      "cancel the plumber job should NOT execute search_jobs",
    );
    assert.equal(res.executedTool, "respond_to_offer");
  });

  test("Application confirmation status questions route to get_my_applications with proper replies", async () => {
    const generalRes = await generateAssistantResponse({
      message: "meri application confirm hua ki nahi",
      context: {},
      auth: { id: "test-worker-1", role: "worker" },
      userDoc: { name: "Adil inamdar" },
      executeToolFn,
    });

    assert.equal(generalRes.executedTool, "get_my_applications");
    assert.ok(!generalRes.reply.includes("You have no job offer waiting for your confirmation"));
    assert.match(generalRes.reply, /Scaffolder|Painter/);

    const scaffolderRes = await generateAssistantResponse({
      message: "meri scaffolder ki application confirm hua ki nahi",
      context: {},
      auth: { id: "test-worker-1", role: "worker" },
      userDoc: { name: "Adil inamdar" },
      executeToolFn,
    });

    assert.equal(scaffolderRes.executedTool, "get_my_applications");
    assert.match(scaffolderRes.reply, /Scaffolder/i);
    assert.match(scaffolderRes.reply, /नहीं|pending|कन्फर्म नहीं/i);

    const mrRes = await generateAssistantResponse({
      message: "majha scaffolder cha arj confirm zala ka",
      context: {},
      auth: { id: "test-worker-1", role: "worker" },
      userDoc: { name: "Adil inamdar" },
      executeToolFn,
    });

    assert.equal(mrRes.executedTool, "get_my_applications");
    assert.match(mrRes.reply, /Scaffolder/i);
    assert.match(mrRes.reply, /नाही|अजून कन्फर्म झालेला नाही/);
  });

  test("Rating questions for specific jobs and overall profile return proper ratings replies", async () => {
    const jobRatingRes = await generateAssistantResponse({
      message: "muze waterproofing worker ke job ke liye kitne ratings mile",
      context: {},
      auth: { id: "test-worker-1", role: "worker" },
      userDoc: { name: "Adil inamdar" },
      executeToolFn,
    });

    assert.equal(jobRatingRes.executedTool, "get_my_ratings");
    assert.match(jobRatingRes.reply, /Waterproofing Worker/i);
    assert.match(jobRatingRes.reply, /5★/);

    const overallHiRes = await generateAssistantResponse({
      message: "meri rating kitni hai",
      context: {},
      auth: { id: "test-worker-1", role: "worker" },
      userDoc: { name: "Adil inamdar" },
      executeToolFn,
    });

    assert.equal(overallHiRes.executedTool, "get_my_ratings");
    assert.match(overallHiRes.reply, /5★/);

    const overallEnRes = await generateAssistantResponse({
      message: "What are my ratings?",
      context: {},
      auth: { id: "test-worker-1", role: "worker" },
      userDoc: { name: "Adil inamdar" },
      executeToolFn,
    });

    assert.equal(overallEnRes.executedTool, "get_my_ratings");
    assert.match(overallEnRes.reply, /5★/);
  });

  test("Profile verification, completed jobs, and offers questions return real answers", async () => {
    const verRes = await generateAssistantResponse({
      message: "mera profile verified hai kya",
      context: {},
      auth: { id: "test-worker-1", role: "worker" },
      userDoc: { name: "Adil inamdar" },
      executeToolFn,
    });
    assert.equal(verRes.executedTool, "get_my_profile");
    assert.match(verRes.reply, /सत्यापित|verified/i);

    const compRes = await generateAssistantResponse({
      message: "mere kitne kaam complete hue",
      context: {},
      auth: { id: "test-worker-1", role: "worker" },
      userDoc: { name: "Adil inamdar" },
      executeToolFn,
    });
    assert.equal(compRes.executedTool, "get_my_applications");
    assert.match(compRes.reply, /Waterproofing Worker/i);

    const offerRes = await generateAssistantResponse({
      message: "koi offer aaya hai kya",
      context: {},
      auth: { id: "test-worker-1", role: "worker" },
      userDoc: { name: "Adil inamdar" },
      executeToolFn,
    });
    assert.equal(offerRes.executedTool, "get_my_applications");
    assert.match(offerRes.reply, /कोई नया जॉब ऑफर नहीं/);
  });

  test("Marathi job search requests trigger search_jobs", async () => {
    const marathiJobQueries = [
      "mala job hava ahe",
      "navin job dakhva",
      "navin jobs dakhva",
      "mala jobs dakhva",
    ];

    for (const q of marathiJobQueries) {
      const res = await generateAssistantResponse({
        message: q,
        context: {},
        auth: { id: "test-worker-1", role: "worker" },
        userDoc: { name: "rahul" },
        executeToolFn,
      });

      assert.equal(res.executedTool, "search_jobs", `Failed for query: ${q}`);
      assert.match(res.reply, /सक्रिय कामे/);
    }
  });

  test("Marathi application status request triggers get_my_applications", async () => {
    const res = await generateAssistantResponse({
      message: "maze applications dakhva",
      context: {},
      auth: { id: "test-worker-1", role: "worker" },
      userDoc: { name: "rahul" },
      executeToolFn,
    });

    assert.equal(res.executedTool, "get_my_applications");
  });

  test("Language switching intent correctly changes preferred language", async () => {
    const mrRes = await generateAssistantResponse({
      message: "marathi",
      context: {},
      auth: { id: "test-worker-1", role: "worker" },
      userDoc: { name: "rahul" },
      executeToolFn,
    });
    assert.ok(mrRes.reply.includes("मराठीत बोलेन"));
    assert.equal(mrRes.nextPendingContext?.preferredLanguage, "mr");

    const hiRes = await generateAssistantResponse({
      message: "hindi",
      context: {},
      auth: { id: "test-worker-1", role: "worker" },
      userDoc: { name: "rahul" },
      executeToolFn,
    });
    assert.ok(hiRes.reply.includes("हिंदी में बात"));
    assert.equal(hiRes.nextPendingContext?.preferredLanguage, "hi");
  });

  test("Colloquial affirmation ho chalel responds warmly without fallback", async () => {
    const res = await generateAssistantResponse({
      message: "ho chalel",
      context: { preferredLanguage: "mr" },
      auth: { id: "test-worker-1", role: "worker" },
      userDoc: { name: "rahul" },
      executeToolFn,
    });

    assert.ok(
      res.reply.includes("मदत करू") || res.executedTool === "search_jobs",
    );
    assert.ok(
      !res.reply.includes("I am here to assist you, rahul. You can ask me to"),
    );
  });

  test("Colloquial smalltalk aap kesi ho responds warmly in Hindi without fallback", async () => {
    const res = await generateAssistantResponse({
      message: "aap kesi ho",
      context: {},
      auth: { id: "test-worker-1", role: "worker" },
      userDoc: { name: "rahul" },
      executeToolFn,
    });

    assert.ok(
      res.reply.includes("मैं बहुत बढ़िया हूँ") ||
        res.reply.includes("HireMate"),
    );
    assert.ok(
      !res.reply.includes("I am here to assist you, rahul. You can ask me to"),
    );
  });

  test("Hindi job search queries trigger search_jobs including Scaffolder and Waterproofing", async () => {
    const hindiQueries = [
      "muze job chahiye",
      "muze painter ki job chahiye",
      "plumber ka job hai kya",
      "scaffolder ka job hai kya",
      "waterproofing worker job chahiye",
    ];

    for (const q of hindiQueries) {
      const res = await generateAssistantResponse({
        message: q,
        context: {},
        auth: { id: "test-worker-1", role: "worker" },
        userDoc: { name: "rahul" },
        executeToolFn,
      });

      assert.equal(res.executedTool, "search_jobs", `Failed for query: ${q}`);
    }
  });

  test("Indic Conversational Engine returns authentic responses from 615 dataset", () => {
    const enRes: any = handleIndicConversationalQuery({
      text: "The contractor cheated me",
      lower: "the contractor cheated me",
      lang: "en",
      userName: "rahul",
      role: "worker",
    });
    assert.ok(enRes);
    assert.ok(
      enRes.reply.includes("Please tell me the job name and what happened"),
    );
    assert.equal(enRes.action?.route, "/worker-help");

    const hiDevRes: any = handleIndicConversationalQuery({
      text: "मुझे काम की बहुत ज़रूरत है",
      lower: "मुझे काम की बहुत ज़रूरत है",
      lang: "hi",
      userName: "rahul",
      role: "worker",
    });
    assert.ok(hiDevRes);
    assert.ok(hiDevRes.reply.includes("मैं अभी आपके लिए काम खोजता हूँ"));
    assert.equal(hiDevRes.action?.type, "search_jobs");

    const hiRomRes = handleIndicConversationalQuery({
      text: "thekedar ne mujhe dhokha diya",
      lower: "thekedar ne mujhe dhokha diya",
      lang: "hi",
      userName: "rahul",
      role: "worker",
    });
    assert.ok(hiRomRes);
    assert.ok(hiRomRes.reply.includes("शिकायत दर्ज करने में मदद"));

    const mrDevRes: any = handleIndicConversationalQuery({
      text: "मला कामाची खूप गरज आहे",
      lower: "मला कामाची खूप गरज आहे",
      lang: "mr",
      userName: "rahul",
      role: "worker",
    });
    assert.ok(mrDevRes);
    assert.ok(mrDevRes.reply.includes("मी आत्ताच तुमच्यासाठी काम शोधतो"));
    assert.equal(mrDevRes.action?.type, "search_jobs");

    const mrRomRes = handleIndicConversationalQuery({
      text: "mala kamachi khup garaj aahe",
      lower: "mala kamachi khup garaj aahe",
      lang: "mr",
      userName: "rahul",
      role: "worker",
    });
    assert.ok(mrRomRes);
    assert.ok(mrRomRes.reply.includes("मी आत्ताच तुमच्यासाठी काम शोधतो"));

    const docRes = handleIndicConversationalQuery({
      text: "kya Aadhaar card chahiye?",
      lower: "kya aadhaar card chahiye?",
      lang: "hi",
      userName: "rahul",
      role: "worker",
    });
    assert.ok(docRes);
    assert.ok(docRes.reply.includes("पहचान पत्र"));
  });

  test("Localized fallback replies in Hindi and Marathi when no specific intent matches", async () => {
    const hiFallback = await generateAssistantResponse({
      message: "muze ek alag si baat karni hai",
      context: {},
      auth: { id: "test-worker-1", role: "worker" },
      userDoc: { name: "Adil" },
      executeToolFn,
    });
    assert.match(hiFallback.reply, /मैं आपकी मदद के लिए तैयार हूँ/);

    const mrFallback = await generateAssistantResponse({
      message: "mala ek vegli charcha karaychi ahe",
      context: {},
      auth: { id: "test-worker-1", role: "worker" },
      userDoc: { name: "Adil" },
      executeToolFn,
    });
    assert.match(mrFallback.reply, /मी आपल्या मदतीसाठी सज्ज आहे/);
  });

  test("Hinglish session flow: greeting, 'ha' after help, nearby jobs, Door & Window Fitter search & apply", async () => {
    const auth = { id: "test-worker-1", role: "worker" };
    const userDoc = { name: "rahul" };

    // 1. 'hii' greets instead of falling back
    const hiiRes = await generateAssistantResponse({
      message: "hii",
      context: {},
      auth,
      userDoc,
      executeToolFn,
    });
    assert.match(hiiRes.reply, /Hello rahul/i);

    // 2. 'ha' after generic help prompt does NOT dump applications
    const haRes = await generateAssistantResponse({
      message: "ha",
      context: {
        recentHistory: [
          {
            role: "assistant",
            content:
              'I am here to assist you, rahul. You can ask me "Show jobs near me", "Is my application confirmed?", "What are my ratings?", or "What is the weather today?".',
          },
        ],
      },
      auth,
      userDoc,
      executeToolFn,
    });
    assert.notEqual(haRes.executedTool, "get_my_applications");

    // 3. 'paas me kaam dikhao' must NOT search for the word 'paas'
    const nearbyRes = await generateAssistantResponse({
      message: "paas me kaam dikhao",
      context: {},
      auth,
      userDoc,
      executeToolFn,
    });
    assert.equal(nearbyRes.executedTool, "search_jobs");
    assert.equal(nearbyRes.action?.data?.count, 4);

    // 4. 'muze Door & window fitter ka job chahiye' finds Door & Window Fitter (not Mechanic)
    const fitterRes = await generateAssistantResponse({
      message: "muze Door & window fitter ka job chahiye",
      context: {},
      auth,
      userDoc,
      executeToolFn,
    });
    assert.equal(fitterRes.executedTool, "search_jobs");
    assert.equal(fitterRes.action?.data?.jobs?.[0]?.id, "job-4");
    assert.match(fitterRes.reply, /Door & Window Fitter/i);

    // 5. 'Door & window fitter ke job ko apply karo' works even with empty lastJobs
    const applySpecificRes = await generateAssistantResponse({
      message: "Door & window fitter ke job ko apply karo",
      context: { pendingContext: {} },
      auth,
      userDoc,
      executeToolFn,
    });
    assert.equal(applySpecificRes.executedTool, "apply_for_job");
    assert.equal(applySpecificRes.action?.requiresConfirmation, true);
    assert.equal(applySpecificRes.action?.details?.jobId, "job-4");

    // 6. 'muze jobs me apply karna hai' lists jobs and asks which one instead of greeting fallback
    const applyGenericRes = await generateAssistantResponse({
      message: "muze jobs me apply karna hai",
      context: { pendingContext: {} },
      auth,
      userDoc,
      executeToolFn,
    });
    assert.equal(applyGenericRes.action?.type, "search_jobs");
    assert.ok(applyGenericRes.nextPendingContext?.lastJobs?.length > 0);
    assert.match(applyGenericRes.reply, /किस काम|आवेदन/);
  });

  test("Hinglish session flow 2: kese ho, confirmation questions, process & owner reply timeline", async () => {
    const auth = { id: "test-worker-1", role: "worker" };
    const userDoc = { name: "rahul" };

    // 1. 'kese ho' -> warm Hindi smalltalk reply
    const keseRes = await generateAssistantResponse({
      message: "kese ho",
      context: {},
      auth,
      userDoc,
      executeToolFn,
    });
    assert.match(keseRes.reply, /मैं बहुत बढ़िया हूँ/);

    // 2. 'apply karo Door & Window Fitter ke job keliye' -> localized Hindi confirmation prompt
    const applyRes = await generateAssistantResponse({
      message: "apply karo Door & Window Fitter ke job keliye",
      context: {},
      auth,
      userDoc,
      executeToolFn,
    });
    assert.equal(applyRes.executedTool, "apply_for_job");
    assert.equal(applyRes.action?.requiresConfirmation, true);
    assert.match(applyRes.reply, /आवेदन तैयार कर दिया है/);

    // 3. 'kya confirm kar du' while awaitingConfirmation -> guides user & keeps awaitingConfirmation
    const askConfirmRes = await generateAssistantResponse({
      message: "kya confirm kar du",
      context: { pendingContext: { awaitingConfirmation: applyRes.action } },
      auth,
      userDoc,
      executeToolFn,
    });
    assert.ok(askConfirmRes.nextPendingContext?.awaitingConfirmation);
    assert.match(askConfirmRes.reply, /Confirm/);
    assert.doesNotMatch(askConfirmRes.reply, /मैं यहीं हूँ और आपकी मदद/);

    // 4. 'haan confirm kar do' while awaitingConfirmation -> executes apply_for_job
    const doConfirmRes = await generateAssistantResponse({
      message: "haan confirm kar do",
      context: { pendingContext: { awaitingConfirmation: applyRes.action } },
      auth,
      userDoc,
      executeToolFn,
    });
    assert.equal(doConfirmRes.executedTool, "apply_for_job");
    assert.match(doConfirmRes.reply, /आवेदन सफलतापूर्वक सबमिट हो गया|Application submitted successfully/);

    // 5. 'agge ka process kya hai' -> explains next steps, NEVER returns JARVIS's name
    const processRes = await generateAssistantResponse({
      message: "agge ka process kya hai",
      context: {},
      auth,
      userDoc,
      executeToolFn,
    });
    assert.equal(processRes.executedTool, "get_platform_help");
    assert.match(processRes.reply, /आवेदन के बाद की प्रक्रिया/);
    assert.doesNotMatch(processRes.reply, /मेरा नाम जार्विस है/);

    // 6. 'application ka replay kab tak ayega' & 'owner se application ka replay kab tak ayega' -> timeline help
    for (const q of [
      "application ka replay kab tak ayega",
      "owner se application ka replay kab tak ayega",
    ]) {
      const replyTimeRes = await generateAssistantResponse({
        message: q,
        context: {},
        auth,
        userDoc,
        executeToolFn,
      });
      assert.equal(replyTimeRes.executedTool, "get_platform_help", q);
      assert.match(replyTimeRes.reply, /नियोक्ता|1–2 दिन/, q);
      assert.doesNotMatch(replyTimeRes.reply, /काम के लिए आपका कोई आवेदन नहीं मिला/, q);
    }
  });
});
