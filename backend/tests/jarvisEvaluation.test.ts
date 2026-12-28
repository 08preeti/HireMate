import { test, describe } from "node:test";
import assert from "node:assert/strict";

process.env.MONGODB_URI ||= "mongodb://localhost/unused";
process.env.JWT_SECRET ||= "test-secret";

const { generateAssistantResponse } = await import("../src/services/llmProvider.js");
const { BACKEND_JARVIS_DATASET } = await import("./jarvisDataset.mjs");

function createStatefulMockBackend({ failAll = false } = {}) {
  const jobs = [
    {
      id: "j-scaffold",
      title: "Scaffolder",
      category: "Scaffolder",
      description: "High-rise scaffolding setup and safety rigging",
      location: "Dwarka Circle, Nashik, Maharashtra",
      city: "Nashik",
      dailyWage: 1000,
      salary: 1000,
      salaryUnit: "daily",
      jobType: "daily",
      vacancies: 3,
      remainingVacancies: 2,
      employerName: "Nashik Infra",
      status: "active",
      createdAt: "2026-12-16T08:00:00.000Z",
    },
    {
      id: "j-fitter",
      title: "Door & Window Fitter",
      category: "Door & Window Fitter",
      description: "Aluminum sliding window and main door installation",
      location: "Pakhal Road, Dwarka, Nashik, Maharashtra",
      city: "Nashik",
      dailyWage: 470,
      salary: 470,
      salaryUnit: "daily",
      jobType: "daily",
      vacancies: 2,
      remainingVacancies: 1,
      employerName: "Sai Interiors",
      status: "active",
      createdAt: "2026-12-15T10:00:00.000Z",
    },
    {
      id: "j-painter",
      title: "Painter required",
      category: "Painter",
      description: "Interior wall putty and Asian Paints emulsion",
      location: "Dwarka, Nashik, Maharashtra",
      city: "Nashik",
      dailyWage: 850,
      salary: 850,
      salaryUnit: "daily",
      jobType: "daily",
      vacancies: 4,
      remainingVacancies: 3,
      employerName: "ColorCraft",
      status: "active",
      createdAt: "2026-12-14T09:00:00.000Z",
    },
    {
      id: "j-plumber",
      title: "Plumber required",
      category: "Plumber",
      description: "Bathroom pipeline fitting and leak repair",
      location: "Cidco, Nashik, Maharashtra",
      city: "Nashik",
      dailyWage: 800,
      salary: 800,
      salaryUnit: "daily",
      jobType: "daily",
      vacancies: 2,
      remainingVacancies: 2,
      employerName: "Metro Builders",
      status: "active",
      createdAt: "2026-12-13T09:00:00.000Z",
    },
    {
      id: "j-plumber-2",
      title: "Commercial Plumber",
      category: "Plumber",
      description: "Overhead tank plumbing for commercial complex",
      location: "Gangapur Road, Nashik, Maharashtra",
      city: "Nashik",
      dailyWage: 900,
      salary: 900,
      salaryUnit: "daily",
      jobType: "daily",
      vacancies: 1,
      remainingVacancies: 1,
      employerName: "CityWorks",
      status: "active",
      createdAt: "2026-12-12T09:00:00.000Z",
    },
    {
      id: "j-mumbai-elec",
      title: "Industrial Electrician",
      category: "Electrician",
      description: "3-phase panel wiring and industrial lighting",
      location: "Andheri East, Mumbai, Maharashtra",
      city: "Mumbai",
      dailyWage: 1100,
      salary: 1100,
      salaryUnit: "daily",
      jobType: "daily",
      vacancies: 2,
      remainingVacancies: 2,
      employerName: "Bombay Power",
      status: "active",
      createdAt: "2026-12-11T09:00:00.000Z",
    },
  ];

  const workerApps = [
    {
      id: "w-app-1",
      jobId: "j-fitter",
      jobTitle: "Door & Window Fitter",
      category: "Door & Window Fitter",
      dailyWage: 470,
      salary: 470,
      location: "Pakhal Road, Dwarka, Nashik, Maharashtra",
      employerName: "Sai Interiors",
      status: "pending",
      isCompleted: false,
      rating: 0,
      review: "",
      appliedAt: "2026-12-15T12:00:00.000Z",
      updatedAt: "2026-12-15T12:00:00.000Z",
      timeline: [{ event: "applied", at: "2026-12-15T12:00:00.000Z", by: "worker" }],
      hasEmployerResponse: false,
      latestEmployerEvent: null,
      employerResponseSummary: null,
      estimatedResponseDate: null,
    },
    {
      id: "w-app-2",
      jobId: "j-painter",
      jobTitle: "Painter required",
      category: "Painter",
      dailyWage: 850,
      salary: 850,
      location: "Dwarka, Nashik, Maharashtra",
      employerName: "ColorCraft",
      status: "confirmed",
      isCompleted: false,
      rating: 0,
      review: "",
      appliedAt: "2026-12-12T10:00:00.000Z",
      updatedAt: "2026-12-13T10:00:00.000Z",
      timeline: [
        { event: "applied", at: "2026-12-12T10:00:00.000Z", by: "worker" },
        { event: "accepted", at: "2026-12-13T09:00:00.000Z", by: "employer", note: "Report at 9 AM" },
      ],
      hasEmployerResponse: true,
      latestEmployerEvent: { event: "accepted", at: "2026-12-13T09:00:00.000Z", by: "employer", note: "Report at 9 AM" },
      employerResponseSummary: "Report at 9 AM",
      estimatedResponseDate: null,
    },
    {
      id: "w-app-3",
      jobId: "j-scaffold",
      jobTitle: "Scaffolder",
      category: "Scaffolder",
      dailyWage: 1000,
      salary: 1000,
      location: "Dwarka Circle, Nashik, Maharashtra",
      employerName: "Nashik Infra",
      status: "accepted",
      isCompleted: false,
      rating: 4.8,
      review: "Good safety discipline",
      appliedAt: "2026-12-10T10:00:00.000Z",
      updatedAt: "2026-12-11T10:00:00.000Z",
      timeline: [{ event: "accepted", at: "2026-12-11T10:00:00.000Z", by: "employer" }],
      hasEmployerResponse: true,
      latestEmployerEvent: { event: "accepted", at: "2026-12-11T10:00:00.000Z", by: "employer" },
      employerResponseSummary: "Employer updated status to accepted",
      estimatedResponseDate: null,
    },
  ];

  const employerJobs = [
    { id: "e-job-1", title: "Door & Window Fitter", category: "Door & Window Fitter", location: "Dwarka, Nashik", dailyWage: 470, vacancies: 2, status: "active", applicantsCount: 2, hiredCount: 0 },
    { id: "e-job-2", title: "Painter required", category: "Painter", location: "Cidco, Nashik", dailyWage: 850, vacancies: 2, status: "active", applicantsCount: 1, hiredCount: 1 },
    { id: "e-job-3", title: "Old Helper", category: "Helper", location: "Nashik", dailyWage: 500, vacancies: 1, status: "closed", applicantsCount: 0, hiredCount: 1 },
  ];

  const employerApplicants = [
    {
      applicationId: "ea-1",
      jobId: "e-job-1",
      jobTitle: "Door & Window Fitter",
      workerName: "Rahul Sharma",
      skills: ["Door & Window Fitter", "Carpentry"],
      location: "Dwarka, Nashik",
      experienceYears: 4,
      rating: 4.8,
      status: "pending",
      appliedAt: "2026-12-16T08:00:00.000Z",
    },
    {
      applicationId: "ea-2",
      jobId: "e-job-1",
      jobTitle: "Door & Window Fitter",
      workerName: "Ramesh Patil",
      skills: ["Fitter"],
      location: "Panchavati, Nashik",
      experienceYears: 2,
      rating: 4.2,
      status: "pending",
      appliedAt: "2026-12-15T08:00:00.000Z",
    },
    {
      applicationId: "ea-3",
      jobId: "e-job-2",
      jobTitle: "Painter required",
      workerName: "Suresh Jadhav",
      skills: ["Painter"],
      location: "Cidco, Nashik",
      experienceYears: 5,
      rating: 4.9,
      status: "accepted",
      appliedAt: "2026-12-14T08:00:00.000Z",
    },
  ];

  return async (toolName, params: any = {}, _auth = {}, { isConfirmed = false } = {}) => {
    if (failAll) {
      throw new Error("Database connection unavailable");
    }

    if (toolName === "search_jobs") {
      let list = [...jobs];
      if (params.category) {
        const c = params.category.toLowerCase();
        list = list.filter((j) => `${j.title} ${j.category}`.toLowerCase().includes(c));
      } else if (params.query) {
        const tokens = params.query.toLowerCase().split(/\s+/).filter((t) => t.length > 1);
        list = list.filter((j) => {
          const hay = `${j.title} ${j.category} ${j.description}`.toLowerCase();
          return tokens.every((t) => hay.includes(t)) || tokens.some((t) => hay.includes(t));
        });
      }
      if (params.location) {
        const loc = params.location.toLowerCase();
        list = list.filter((j) => `${j.location} ${j.city}`.toLowerCase().includes(loc));
      }
      if (params.minWage) {
        const min = Number(params.minWage);
        list = list.filter((j) => (params.minWageStrict ? j.salary > min : j.salary >= min));
      }
      if (params.maxWage) {
        const max = Number(params.maxWage);
        list = list.filter((j) => j.salary <= max);
      }
      if (params.jobType) {
        const jt = params.jobType.toLowerCase();
        list = list.filter((j) => j.jobType.toLowerCase() === jt);
      }
      if (Array.isArray(params.excludeIds) && params.excludeIds.length) {
        list = list.filter((j) => !params.excludeIds.includes(j.id));
      }
      if (params.sort === "salary_desc") {
        list.sort((a, b) => b.salary - a.salary);
      }
      return { count: list.length, jobs: list };
    }

    if (toolName === "get_job_demand") {
      const loc = params.location ? params.location.toLowerCase() : "";
      const active = loc ? jobs.filter((j) => `${j.location} ${j.city}`.toLowerCase().includes(loc)) : jobs;
      if (params.mode === "trade") {
        const byTrade = new Map();
        for (const j of active) {
          if (!byTrade.has(j.category)) byTrade.set(j.category, []);
          byTrade.get(j.category).push(j);
        }
        const trades = [...byTrade.entries()]
          .map(([trade, arr]) => {
            const wages = arr.map((x) => x.salary);
            return {
              trade,
              count: arr.length,
              totalVacancies: arr.reduce((s, x) => s + x.vacancies, 0),
              minSalary: Math.min(...wages),
              maxSalary: Math.max(...wages),
              avgSalary: Math.round(wages.reduce((a, b) => a + b, 0) / wages.length),
            };
          })
          .sort((a, b) => b.count - a.count);
        const requestedTrades = (params.trades || []).map((name) => {
          const found = trades.find((t) => t.trade.toLowerCase() === name.toLowerCase());
          return found || { trade: name, count: 0, totalVacancies: 0, minSalary: null, maxSalary: null, avgSalary: null };
        });
        return { mode: "trade", locationFilter: params.location || null, totalJobs: active.length, trades, requestedTrades };
      }

      const byArea = new Map();
      for (const j of active) {
        const area = j.location.includes("Dwarka") ? "Dwarka" : j.location.split(",")[0].trim();
        if (!byArea.has(area)) byArea.set(area, []);
        byArea.get(area).push(j);
      }
      const areas = [...byArea.entries()]
        .map(([area, arr]) => {
          const wages = arr.map((x) => x.salary);
          return {
            area,
            count: arr.length,
            totalVacancies: arr.reduce((s, x) => s + x.vacancies, 0),
            minSalary: Math.min(...wages),
            maxSalary: Math.max(...wages),
            avgSalary: Math.round(wages.reduce((a, b) => a + b, 0) / wages.length),
          };
        })
        .sort((a, b) => b.count - a.count);
      return { mode: "area", locationFilter: params.location || null, totalJobs: active.length, areas };
    }

    if (toolName === "get_my_applications") {
      let filtered = [...workerApps];
      if (params.status) {
        const s = params.status.toLowerCase();
        filtered =
          s === "rejected"
            ? filtered.filter((a) => ["rejected", "declined"].includes(a.status))
            : filtered.filter((a) => a.status === s);
      }
      const hint = (params.jobHint || "").toLowerCase();
      const matched = hint
        ? filtered.filter((a) => {
            const t = a.jobTitle.toLowerCase();
            return t.includes(hint) || hint.split(/\s+/).some((tok) => tok.length > 2 && t.includes(tok));
          })
        : [];
      return { count: filtered.length, jobHint: params.jobHint || "", matchedApplications: matched, applications: filtered };
    }

    if (toolName === "apply_for_job") {
      const job = jobs.find((j) => j.id === params.jobId);
      if (!job) throw new Error("Job not found");
      if (isConfirmed) {
        return { success: true, message: `Application submitted successfully for ${job.title}!`, applicationId: "w-app-new" };
      }
      return {
        requiresConfirmation: true,
        action: "apply_for_job",
        title: "Confirm Job Application",
        summary: `Apply for ${job.title} at ₹${job.dailyWage}/day in ${job.location}?`,
        details: { jobId: job.id, jobTitle: job.title, dailyWage: job.dailyWage, location: job.location },
      };
    }

    if (toolName === "get_my_jobs") {
      let filtered = [...employerJobs];
      if (params.status === "inactive") filtered = filtered.filter((j) => j.status !== "active");
      else if (params.status === "active") filtered = filtered.filter((j) => j.status === "active");
      return { count: filtered.length, jobs: filtered };
    }

    if (toolName === "get_job_applicants") {
      let filtered = [...employerApplicants];
      if (params.jobId) filtered = filtered.filter((a) => a.jobId === params.jobId);
      else if (params.jobHint) {
        const h = params.jobHint.toLowerCase();
        filtered = filtered.filter((a) => a.jobTitle.toLowerCase().includes(h));
      }
      if (params.status) {
        filtered = filtered.filter((a) => a.status === params.status.toLowerCase());
      }
      return { count: filtered.length, applicants: filtered };
    }

    if (toolName === "decide_application") {
      const app = employerApplicants.find((a) => a.applicationId === params.applicationId);
      if (!app) throw new Error("Application not found");
      if (!isConfirmed) {
        return {
          requiresConfirmation: true,
          action: "decide_application",
          title: `Confirm Candidate ${params.decision === "accepted" ? "Hiring" : "Rejection"}`,
          summary: `${params.decision === "accepted" ? "Accept & hire" : "Decline"} ${app.workerName} for ${app.jobTitle}?`,
          details: { applicationId: app.applicationId, decision: params.decision, workerName: app.workerName, jobTitle: app.jobTitle },
        };
      }
      app.status = params.decision;
      return {
        success: true,
        applicationId: app.applicationId,
        status: app.status,
        workerName: app.workerName,
        jobTitle: app.jobTitle,
        message: `Candidate has been ${params.decision === "accepted" ? "hired (offer sent)" : "declined"}.`,
      };
    }

    if (toolName === "get_weather_and_air_quality") {
      return { temperature: 28, weatherDesc: "Overcast", city: "Nashik", aqi: 42, aqiLabel: "Good", safetyAdvice: "Safe for outdoor work." };
    }

    if (toolName === "get_my_ratings") {
      return { overallRating: 4.8, totalReviews: 1, ratedJobs: [{ jobTitle: "Scaffolder", rating: 4.8 }], matchedApplications: [] };
    }

    if (toolName === "get_platform_help") {
      const lang = params.lang || "en";
      const topic = params.topic || "general";
      if (/next_process/i.test(topic)) {
        const guidance =
          lang === "mr"
            ? "अर्ज केल्यानंतरची पुढील प्रक्रिया: १) नियोक्ता तुमचा अर्ज स्वीकारतील. २) मिळालेली ऑफर कन्फर्म करा."
            : lang === "hi"
              ? "आवेदन के बाद की प्रक्रिया: १) नियोक्ता आपके आवेदन की समीक्षा करके स्वीकार करेंगे। २) ऑफर कन्फर्म करें।"
              : "After you apply: 1) Wait for employer review and acceptance. 2) Confirm your job offer.";
        return { topic: "next_process", guidance };
      }
      if (/apply/i.test(topic)) {
        const guidance =
          lang === "mr"
            ? "कोणत्याही कामावर 'Apply' करा. नियोक्त्याने स्वीकारल्यावर ऑफर कन्फर्म करा."
            : lang === "hi"
              ? "किसी भी काम पर 'Apply' करें। नियोक्ता के स्वीकार करने पर ऑफर कन्फर्म करें।"
              : "Browse jobs and tap Apply. Once accepted, confirm the offer.";
        return { topic: "apply", guidance };
      }
      const guidance =
        lang === "mr"
          ? "नियोक्त्याच्या उत्तराची निश्चित वेळ आधीपासून ठरलेली नसते."
          : lang === "hi"
            ? "नियोक्ता के जवाब का सटीक समय पहले से तय नहीं होता जब तक नियोक्ता खुद कोई समय न बताए।"
            : "Exact employer response time is not fixed in advance unless the employer shares an estimated date. You will receive a notification as soon as they review it.";
      return { topic, guidance };
    }

    throw new Error(`Unexpected mock tool: ${toolName}`);
  };
}

describe("HireMate JARVIS Automated Multi-Turn Dataset Evaluation (110 Backend Turns)", () => {
  test("Dataset contains >= 100 structured turns across Worker & Employer workflows", () => {
    assert.ok(BACKEND_JARVIS_DATASET.length >= 100, `Expected >= 100 turns, got ${BACKEND_JARVIS_DATASET.length}`);
    for (const tc of BACKEND_JARVIS_DATASET) {
      assert.ok(tc.testId && tc.conversationId && tc.userRole && tc.turnNumber && tc.input);
      assert.ok(tc.expectedIntent && tc.expectedDataSource && tc.expectedBackendAction);
    }
  });

  test("All multi-turn conversations pass intent, entity, context, and grounded response checks", async () => {
    const groups = new Map();
    for (const tc of BACKEND_JARVIS_DATASET) {
      if (!groups.has(tc.conversationId)) groups.set(tc.conversationId, []);
      groups.get(tc.conversationId).push(tc);
    }

    let passedTurns = 0;
    let genericFallbackCount = 0;
    let incorrectConfirmedActions = 0;
    const failures = [];

    for (const [convId, turns] of groups.entries()) {
      turns.sort((a, b) => a.turnNumber - b.turnNumber);
      const isFailureConv = turns.some((t) => t.simulateBackendFailure);
      const executeToolFn = createStatefulMockBackend({ failAll: isFailureConv });
      const userDoc =
        turns[0].userRole === "employer"
          ? { name: "BuildCo", companyName: "BuildCo" }
          : { name: "rahul", location: "Nashik" };
      const auth = {
        id: turns[0].userRole === "employer" ? "emp-eval-1" : "wrk-eval-1",
        role: turns[0].userRole,
      };

      let pendingContext: any = {};
      let history = [];

      for (const tc of turns) {
        const res = await generateAssistantResponse({
          message: tc.input,
          context: { pendingContext, recentHistory: history.slice(-6) },
          auth,
          userDoc,
          executeToolFn,
        });

        // Emulate assistantController.js pendingContext persistence
        if (res.nextPendingContext !== undefined) {
          pendingContext = { ...res.nextPendingContext };
        } else if (res.action?.requiresConfirmation) {
          pendingContext = { ...pendingContext, awaitingConfirmation: res.action };
        }
        history.push({ role: "user", content: tc.input }, { role: "assistant", content: res.reply });

        if (/i didn'?t understand|i am here to assist you|मैं आपकी मदद के लिए तैयार हूँ/i.test(res.reply)) {
          genericFallbackCount++;
        }

        try {
          const exp = tc.expectedResponseBehavior || {};
          if (exp.requiresConfirmation !== undefined) {
            assert.equal(
              !!res.action?.requiresConfirmation,
              exp.requiresConfirmation,
              `${tc.testId} (${tc.input}) confirmation mismatch. Reply: ${res.reply}`,
            );
            if (!exp.requiresConfirmation && res.action?.requiresConfirmation) {
              incorrectConfirmedActions++;
            }
          }
          if (exp.minJobsCount !== undefined) {
            const jobs = res.action?.data?.jobs || pendingContext.lastJobs || [];
            assert.ok(jobs.length >= exp.minJobsCount, `${tc.testId} expected >=${exp.minJobsCount} jobs, got ${jobs.length}`);
          }
          for (const rx of exp.replyMatches || []) {
            assert.match(res.reply, rx, `${tc.testId} (${tc.input}) reply mismatch:\nActual: ${res.reply}`);
          }
          for (const rx of exp.replyNotMatches || []) {
            assert.doesNotMatch(res.reply, rx, `${tc.testId} (${tc.input}) unexpected match:\nActual: ${res.reply}`);
          }
          passedTurns++;
        } catch (err) {
          failures.push(err.message);
        }
      }
    }

    assert.deepEqual(failures, [], `Failed ${failures.length} turn(s):\n${failures.join("\n---\n")}`);
    assert.equal(passedTurns, BACKEND_JARVIS_DATASET.length);
    assert.equal(genericFallbackCount, 0, "Expected 0 generic fallback responses for supported intents");
    assert.equal(incorrectConfirmedActions, 0, "Expected 0 incorrect confirmation triggers");
  });
});
