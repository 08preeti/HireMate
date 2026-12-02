import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { generateAssistantResponse } from "../src/services/llmProvider.js";
import { handleIndicConversationalQuery } from "../src/services/indicConversationalEngine.js";

describe("HireMate JARVIS Conversational & Intent Engine", () => {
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

    const cancelPhrases = ["Don't proceed", "cancel this job", "no", "nahi", "cancel it", "rehne do"];

    for (const phrase of cancelPhrases) {
      const res = await generateAssistantResponse({
        message: phrase,
        context: mockContext,
        auth: { id: "test-worker-1", role: "worker" },
        userDoc: { name: "rahul" },
      });

      assert.ok(
        res.reply.toLowerCase().includes("cancelled") || res.reply.toLowerCase().includes("रद्द"),
        `Failed for phrase: ${phrase}`
      );
      assert.equal(res.action?.type, "cancel_confirmation");
    }
  });

  test("Cancel plumber job does NOT trigger search_jobs", async () => {
    const res = await generateAssistantResponse({
      message: "cancel the plumber job",
      context: {},
      auth: { id: "test-worker-1", role: "worker" },
      userDoc: { name: "rahul" },
    });

    assert.notEqual(res.executedTool, "search_jobs", "cancel the plumber job should NOT execute search_jobs");
    assert.equal(res.executedTool, "respond_to_offer");
  });

  test("Marathi job search requests trigger search_jobs", async () => {
    const marathiJobQueries = [
      "mala job hava ahe",
      "navin job dakhva",
      "mala jobs dakhva",
    ];

    for (const q of marathiJobQueries) {
      const res = await generateAssistantResponse({
        message: q,
        context: {},
        auth: { id: "test-worker-1", role: "worker" },
        userDoc: { name: "rahul" },
      });

      assert.equal(res.executedTool, "search_jobs", `Failed for query: ${q}`);
    }
  });

  test("Marathi application status request triggers get_my_applications", async () => {
    const res = await generateAssistantResponse({
      message: "maze applications dakhva",
      context: {},
      auth: { id: "test-worker-1", role: "worker" },
      userDoc: { name: "rahul" },
    });

    assert.equal(res.executedTool, "get_my_applications");
  });

  test("Language switching intent correctly changes preferred language", async () => {
    // Switch to Marathi
    const mrRes = await generateAssistantResponse({
      message: "marathi",
      context: {},
      auth: { id: "test-worker-1", role: "worker" },
      userDoc: { name: "rahul" },
    });
    assert.ok(mrRes.reply.includes("मराठीत बोलेन"));
    assert.equal(mrRes.nextPendingContext?.preferredLanguage, "mr");

    // Switch to Hindi
    const hiRes = await generateAssistantResponse({
      message: "hindi",
      context: {},
      auth: { id: "test-worker-1", role: "worker" },
      userDoc: { name: "rahul" },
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
    });

    assert.ok(res.reply.includes("मदत करू") || res.executedTool === "search_jobs");
    assert.ok(!res.reply.includes("I am here to assist you, rahul. You can ask me to"));
  });

  test("Colloquial smalltalk aap kesi ho responds warmly in Hindi without fallback", async () => {
    const res = await generateAssistantResponse({
      message: "aap kesi ho",
      context: {},
      auth: { id: "test-worker-1", role: "worker" },
      userDoc: { name: "rahul" },
    });

    assert.ok(res.reply.includes("मैं बहुत बढ़िया हूँ") || res.reply.includes("HireMate"));
    assert.ok(!res.reply.includes("I am here to assist you, rahul. You can ask me to"));
  });

  test("Hindi job search queries trigger search_jobs", async () => {
    const hindiQueries = [
      "muze job chahiye",
      "muze painter ki job chahiye",
      "plumber ka job hai kya",
    ];

    for (const q of hindiQueries) {
      const res = await generateAssistantResponse({
        message: q,
        context: {},
        auth: { id: "test-worker-1", role: "worker" },
        userDoc: { name: "rahul" },
      });

      assert.equal(res.executedTool, "search_jobs", `Failed for query: ${q}`);
    }
  });

  test("Indic Conversational Engine returns authentic responses from 615 dataset", () => {
    // English query
    const enRes = handleIndicConversationalQuery({
      text: "The contractor cheated me",
      lower: "the contractor cheated me",
      lang: "en",
      userName: "rahul",
      role: "worker",
    });
    assert.ok(enRes);
    assert.ok(enRes.reply.includes("Please tell me the job name and what happened"));
    assert.equal(enRes.action?.route, "/worker-help");

    // Hindi Devanagari query
    const hiDevRes = handleIndicConversationalQuery({
      text: "मुझे काम की बहुत ज़रूरत है",
      lower: "मुझे काम की बहुत ज़रूरत है",
      lang: "hi",
      userName: "rahul",
      role: "worker",
    });
    assert.ok(hiDevRes);
    assert.ok(hiDevRes.reply.includes("मैं अभी आपके लिए काम खोजता हूँ"));
    assert.equal(hiDevRes.action?.type, "search_jobs");

    // Hindi Roman / Hinglish query
    const hiRomRes = handleIndicConversationalQuery({
      text: "thekedar ne mujhe dhokha diya",
      lower: "thekedar ne mujhe dhokha diya",
      lang: "hi",
      userName: "rahul",
      role: "worker",
    });
    assert.ok(hiRomRes);
    assert.ok(hiRomRes.reply.includes("शिकायत दर्ज करने में मदद"));

    // Marathi Devanagari query
    const mrDevRes = handleIndicConversationalQuery({
      text: "मला कामाची खूप गरज आहे",
      lower: "मला कामाची खूप गरज आहे",
      lang: "mr",
      userName: "rahul",
      role: "worker",
    });
    assert.ok(mrDevRes);
    assert.ok(mrDevRes.reply.includes("मी आत्ताच तुमच्यासाठी काम शोधतो"));
    assert.equal(mrDevRes.action?.type, "search_jobs");

    // Marathi Roman / Minglish query
    const mrRomRes = handleIndicConversationalQuery({
      text: "mala kamachi khup garaj aahe",
      lower: "mala kamachi khup garaj aahe",
      lang: "mr",
      userName: "rahul",
      role: "worker",
    });
    assert.ok(mrRomRes);
    assert.ok(mrRomRes.reply.includes("मी आत्ताच तुमच्यासाठी काम शोधतो"));

    // Document inquiry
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
});
