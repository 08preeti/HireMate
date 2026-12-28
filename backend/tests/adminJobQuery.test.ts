import test from "node:test";
import assert from "node:assert/strict";
import {
  JOB_PAGE_DEFAULT,
  JOB_PAGE_MAX,
  buildJobFilter,
  parseJobListQuery,
  shapeJobDetail,
  shapeJobListItem,
  splitSkills,
} from "../src/utils/adminJobQuery.js";

test("defaults are applied and values are bounded", () => {
  const o = parseJobListQuery({});
  assert.equal(o.page, 1);
  assert.equal(o.limit, JOB_PAGE_DEFAULT);
  assert.equal(o.sort, "newest");
  const big = parseJobListQuery({ page: "-3", limit: "99999" });
  assert.equal(big.page, 1);
  assert.equal(big.limit, JOB_PAGE_MAX);
});

test("junk input falls back safely", () => {
  const o = parseJobListQuery({
    page: "x",
    sort: "$where",
    status: "deleted",
    jobType: "forever",
    search: { $ne: 1 },
    category: ["a"],
    employerId: "not-an-id",
    postedFrom: "yesterday",
  });
  assert.equal(o.page, 1);
  assert.equal(o.sort, "newest");
  assert.equal(o.status, "");
  assert.equal(o.jobType, "");
  assert.equal(o.search, "");
  assert.equal(o.category, "");
  assert.equal(o.employerId, "");
  assert.equal(o.postedFrom, "");
});

test("only the existing lifecycle statuses and job types are accepted", () => {
  for (const status of ["active", "filled", "closed", "completed"])
    assert.equal(parseJobListQuery({ status }).status, status);
  for (const jobType of ["one_day", "multi_day", "part_time", "full_time", "contract"])
    assert.equal(parseJobListQuery({ jobType }).jobType, jobType);
  assert.equal(parseJobListQuery({ status: "pending_review" }).status, "");
});

test("the empty filter matches everything", () => {
  assert.deepEqual(buildJobFilter(parseJobListQuery({})), {});
});

test("search is regex-escaped and covers title, employer, location and skills", () => {
  const f = buildJobFilter(parseJobListQuery({ search: "a.b(" }), ["64b7f0f0f0f0f0f0f0f0f0f0"]);
  const or = f.$and[0].$or;
  const rx = or.find((c) => c["jobTitle.en"])["jobTitle.en"];
  assert.ok(rx.test("xa.b(y"));
  assert.ok(!rx.test("axb("));
  assert.ok(or.some((c) => c.employer?.$in?.length === 1));
  for (const key of ["location.en", "skills.en", "companyName", "category", "city"])
    assert.ok(or.some((c) => c[key]), key);
});

test("status, type, category, employer and date filters are combined with AND", () => {
  const id = "64b7f0f0f0f0f0f0f0f0f0f0";
  const f = buildJobFilter(
    parseJobListQuery({
      status: "closed",
      jobType: "contract",
      category: "Plumbing",
      employerId: id,
      postedFrom: "2026-01-01",
      postedTo: "2026-12-31",
    }),
  );
  assert.equal(f.$and.length, 6);
  assert.deepEqual(f.$and[0], { status: "closed" });
  assert.deepEqual(f.$and[1], { jobType: "contract" });
  assert.ok(f.$and[2].category.test("plumbing"));
  assert.ok(!f.$and[2].category.test("plumbing works"));
  assert.deepEqual(f.$and[3], { employer: id });
  assert.ok(f.$and[4].createdAt.$gte instanceof Date);
  assert.ok(f.$and[5].createdAt.$lte instanceof Date);
});

test("splitSkills handles commas, newlines and blanks", () => {
  assert.deepEqual(splitSkills("Plumbing, Welding;\n Tiling ,, "), ["Plumbing", "Welding", "Tiling"]);
  assert.deepEqual(splitSkills(""), []);
  assert.deepEqual(splitSkills(undefined), []);
});

const job = {
  _id: "64b7f0f0f0f0f0f0f0f0f0a1",
  jobTitle: { en: "Wall painting", hi: "", mr: "" },
  description: { en: "Paint 3 rooms", hi: "", mr: "" },
  skills: { en: "Painting, Putty", hi: "", mr: "" },
  location: { en: "Nashik Road", hi: "", mr: "" },
  employer: { _id: "64b7f0f0f0f0f0f0f0f0f0b1", companyName: "Acme" },
  category: "Painting",
  jobType: "one_day",
  salary: 900,
  salaryUnit: "day",
  vacancies: 3,
  filledPositions: 5, // inconsistent legacy data must not produce negative availability
  status: "filled",
  latitude: 19.99,
  longitude: 73.79,
  photoCount: 2,
  createdAt: new Date("2026-11-01"),
};

test("list item shape never leaks photos or contact numbers", () => {
  const row = shapeJobListItem({ ...job, contactInfo: "9999999999", photos: [Buffer.from("x")] }, 4);
  assert.equal(row.title, "Wall painting");
  assert.equal(row.companyName, "Acme");
  assert.equal(row.applicationCount, 4);
  assert.equal(row.filledPositions, 3);
  assert.equal(row.status, "filled");
  assert.ok(!JSON.stringify(row).includes("9999999999"));
  assert.ok(!("photos" in row));
});

test("detail shape carries the requested fields and unchanged lifecycle status", () => {
  const d = shapeJobDetail(job, {
    employer: { _id: "64b7f0f0f0f0f0f0f0f0f0b1", companyName: "Acme", email: "a@x.com", createdAt: new Date("2026-01-01") },
    employerJobCount: 7,
    stats: { total: 0 },
  });
  assert.equal(d.job.title, "Wall painting");
  assert.equal(d.job.description, "Paint 3 rooms");
  assert.deepEqual(d.job.skillList, ["Painting", "Putty"]);
  assert.equal(d.job.category, "Painting");
  assert.equal(d.job.jobType, "one_day");
  assert.equal(d.job.location.label, "Nashik Road");
  assert.equal(d.job.pay.salary, 900);
  assert.deepEqual(d.job.positions, { vacancies: 3, filled: 3, available: 0 });
  assert.equal(d.job.lifecycle.status, "filled");
  assert.equal(d.employer.email, "a@x.com");
  assert.equal(d.employer.totalJobs, 7);
  assert.ok(!("photos" in d.job));
});

test("detail shape tolerates a missing employer and missing optional fields", () => {
  const d = shapeJobDetail({ _id: "x", salary: 100, status: "active", companyName: "Gone Ltd" }, { employer: null, stats: {} });
  assert.equal(d.employer.exists, false);
  assert.equal(d.employer.companyName, "Gone Ltd");
  assert.equal(d.job.location.latitude, null);
  assert.deepEqual(d.job.perks, []);
  assert.equal(d.job.positions.vacancies, 1);
});
