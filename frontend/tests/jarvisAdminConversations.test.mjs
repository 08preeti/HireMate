import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { registerHooks } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const FRONTEND_SRC = path.resolve(import.meta.dirname, "../src");

function resolveWithExtension(absBase) {
  if (fs.existsSync(absBase) && fs.statSync(absBase).isFile()) return absBase;
  for (const ext of [".ts", ".tsx", ".js", ".mjs", "/index.ts", "/index.tsx"]) {
    const candidate = absBase + ext;
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith("@/")) {
      const target = resolveWithExtension(path.join(FRONTEND_SRC, specifier.slice(2)));
      if (target) return nextResolve(pathToFileURL(target).href, context);
    }
    if ((specifier.startsWith("./") || specifier.startsWith("../")) && context.parentURL?.startsWith("file:")) {
      const parentDir = path.dirname(fileURLToPath(context.parentURL));
      if (parentDir.startsWith(FRONTEND_SRC)) {
        const target = resolveWithExtension(path.resolve(parentDir, specifier));
        if (target) return nextResolve(pathToFileURL(target).href, context);
      }
    }
    return nextResolve(specifier, context);
  },
});

const { resetAdminAssistantCache, respondToAdmin } = await import("../src/lib/adminAssistantEngine.ts");
const { detectIntent } = await import("../src/lib/adminAssistantKnowledge.ts");

const SUPER_ADMIN = {
  id: "adm-super-1",
  name: "Adil Admin",
  email: "admin@hiremate.local",
  accountType: "super_admin",
  permissions: [],
};

const LIMITED_ADMIN = {
  id: "adm-staff-1",
  name: "Kiran Staff",
  email: "staff@hiremate.local",
  accountType: "staff_admin",
  permissions: ["dashboard.view", "jobs.view"], // No employers.view
};

function createMockPortalApi({ unavailableDashboard = false, zeroCounts = false } = {}) {
  const sampleJobs = [
    {
      id: "aj-1",
      title: "Door & Window Fitter",
      description: "Sliding door installation",
      category: "Door & Window Fitter",
      location: "Dwarka, Nashik",
      salaryMin: 470,
      salaryMax: 470,
      salaryPeriod: "daily",
      jobType: "daily",
      vacancies: 2,
      lifecycleStatus: "open",
      moderationStatus: "approved",
      postedAt: "2026-12-16T08:00:00.000Z",
      expiresAt: null,
      applicationCount: 2,
      employer: { companyName: "Sai Interiors", contactName: "Suresh", city: "Nashik" },
    },
    {
      id: "aj-2",
      title: "Closed Mason Job",
      description: "Completed wall repair",
      category: "Mason",
      location: "Cidco, Nashik",
      salaryMin: 800,
      salaryMax: 900,
      salaryPeriod: "daily",
      jobType: "daily",
      vacancies: 1,
      lifecycleStatus: "closed",
      moderationStatus: "approved",
      postedAt: "2026-12-10T08:00:00.000Z",
      expiresAt: null,
      applicationCount: 4,
      employer: { companyName: "Metro Builders", contactName: "Vikram", city: "Nashik" },
    },
  ];

  return {
    badges: {
      async get() {
        return { success: true, data: { reports: 1, employers: 2, jobs: 1 } };
      },
    },
    dashboard: {
      async overview() {
        if (unavailableDashboard) {
          throw new Error("Dashboard stats unreachable");
        }
        return {
          success: true,
          data: {
            rangeDays: 30,
            stats: zeroCounts
              ? {
                  totalWorkers: 0,
                  totalEmployers: 0,
                  totalJobs: 0,
                  activeJobs: 0,
                  pendingJobs: 0,
                  totalApplications: 0,
                  pendingApplications: 0,
                  activeWork: 0,
                  completedWork: 0,
                  suspendedAccounts: 0,
                  suspendedWorkers: 0,
                  suspendedEmployers: 0,
                }
              : {
                  totalWorkers: 142,
                  totalEmployers: 38,
                  totalJobs: 25,
                  activeJobs: 18,
                  pendingJobs: 3,
                  totalApplications: 94,
                  pendingApplications: 19,
                  activeWork: 12,
                  completedWork: 41,
                  suspendedAccounts: 2,
                  suspendedWorkers: 1,
                  suspendedEmployers: 1,
                },
            trends: { workers: [], employers: [], jobs: [], applications: [] },
            categories: [{ name: "Painter", value: 8 }],
            topLocations: [{ name: "Nashik", value: 15 }],
            workBreakdown: [],
            recent: {
              workers: [{ fullName: "Rahul Sharma", city: "Nashik" }],
              employers: [{ companyName: "Sai Interiors", verified: true }],
              jobs: [{ title: "Door & Window Fitter", location: "Dwarka, Nashik" }],
              applications: [],
            },
          },
        };
      },
    },
    jobs: {
      async list() {
        return { success: true, data: sampleJobs };
      },
      async get(id) {
        return { success: true, data: sampleJobs.find((j) => j.id === id) || sampleJobs[0] };
      },
    },
    workers: { async list() { return { success: true, data: [] }; } },
    employers: { async list() { return { success: true, data: [] }; } },
  };
}

test("Conversation H (Admin Platform Overview) & Section 15 Hindi/Hinglish/English", async () => {
  resetAdminAssistantCache();
  const api = createMockPortalApi();
  const turns = [
    ["Aaj ka platform overview dikhao.", "platform_stats", /142 workers.*38 employers/],
    ["Kitne workers registered hain?", "workers_count", /142 कामगार/],
    ["Employers kitne hain?", "employers_count", /38 नियोक्ता/],
    ["Active jobs kitne hain?", "jobs_count", /18 सक्रिय/],
    ["Pending applications kitni hain?", "applications_count", /19 आवेदन पेंडिंग/],
    ["Total registered users kitne hain?", "users_count", /180 पंजीकृत उपयोगकर्ता/],
    ["Inactive jobs kitne hain?", "jobs_count", /7 निष्क्रिय/],
    ["Total applications kitni hain?", "applications_count", /94 आवेदन/],
    ["Latest registered users dikhao.", "recent", /Rahul Sharma.*Sai Interiors/s],
    ["Latest posted jobs dikhao.", "recent", /Door & Window Fitter/],
    ["Platform ka overall status batao.", "platform_stats", /18 active/],
  ];

  for (const [input, expIntent, expMatch] of turns) {
    assert.equal(detectIntent(input).type, expIntent, input);
    const res = await respondToAdmin(input, { admin: SUPER_ADMIN, pathname: "/admin", api });
    const fullText = `${res.text}\n${(res.bullets || []).join("\n")}`;
    assert.match(fullText, expMatch, `Input "${input}" got:\n${fullText}`);
  }
});

test("Conversation I & Scenario 5: Admin Job Monitoring with multi-turn context & permissions", async () => {
  resetAdminAssistantCache();
  const api = createMockPortalApi();

  // Turn 1: Saare jobs dikhao
  const t1 = await respondToAdmin("Saare jobs dikhao.", { admin: SUPER_ADMIN, pathname: "/admin", api });
  assert.match(`${t1.text}\n${(t1.bullets || []).join("\n")}`, /Door & Window Fitter.*Closed Mason Job/s);

  // Turn 2: Sirf inactive jobs dikhao -> filters to Closed Mason Job (1 job -> auto-selected!)
  const t2 = await respondToAdmin("Sirf inactive jobs dikhao.", { admin: SUPER_ADMIN, pathname: "/admin", api });
  const t2Full = `${t2.text}\n${(t2.bullets || []).join("\n")}`;
  assert.match(t2Full, /Closed Mason Job/);
  assert.doesNotMatch(t2Full, /Door & Window Fitter/);

  // Turn 3: Kis employer ne post kiye hain? -> resolves Metro Builders from lastAdminJobs
  const t3 = await respondToAdmin("Kis employer ne post kiye hain?", { admin: SUPER_ADMIN, pathname: "/admin", api });
  assert.match(`${t3.text}\n${(t3.bullets || []).join("\n")}`, /Metro Builders/);

  // Turn 4: Is job ki details dikhao -> resolves Closed Mason Job
  const t4 = await respondToAdmin("Is job ki details dikhao.", { admin: SUPER_ADMIN, pathname: "/admin", api });
  const t4Full = `${t4.text}\n${(t4.bullets || []).join("\n")}`;
  assert.match(t4Full, /Closed Mason Job/);
  assert.match(t4Full, /Metro Builders/);

  // Scenario 5 English sequence
  resetAdminAssistantCache();
  const s1 = await respondToAdmin("Show today's platform overview.", { admin: SUPER_ADMIN, pathname: "/admin", api });
  assert.match(`${s1.text}\n${(s1.bullets || []).join("\n")}`, /142 workers/);
  const s2 = await respondToAdmin("How many workers are registered?", { admin: SUPER_ADMIN, pathname: "/admin", api });
  assert.match(s2.text, /142 registered workers/);
  const s3 = await respondToAdmin("Show inactive jobs.", { admin: SUPER_ADMIN, pathname: "/admin", api });
  assert.match(`${s3.text}\n${(s3.bullets || []).join("\n")}`, /Closed Mason Job/);
  const s4 = await respondToAdmin("Which employers posted these jobs?", { admin: SUPER_ADMIN, pathname: "/admin", api });
  assert.match(`${s4.text}\n${(s4.bullets || []).join("\n")}`, /Metro Builders/);

  // Permission gating: staff admin without employers.view cannot view employer associations
  const denied = await respondToAdmin("Which employers posted these jobs?", { admin: LIMITED_ADMIN, pathname: "/admin", api });
  assert.match(denied.text, /doesn't have access to Employers/i);
});

test("Admin distinguishes unavailable backend vs real zero values", async () => {
  resetAdminAssistantCache();
  const unavailApi = createMockPortalApi({ unavailableDashboard: true });
  const errRes = await respondToAdmin("How many workers are registered?", {
    admin: SUPER_ADMIN,
    pathname: "/admin",
    api: unavailApi,
  });
  assert.match(errRes.text, /couldn't load live data/i);
  assert.doesNotMatch(errRes.text, /\b0 registered workers\b/i);

  resetAdminAssistantCache();
  const zeroApi = createMockPortalApi({ zeroCounts: true });
  const zeroRes = await respondToAdmin("How many workers are registered?", {
    admin: SUPER_ADMIN,
    pathname: "/admin",
    api: zeroApi,
  });
  assert.match(zeroRes.text, /0 registered workers/i);
});
