import test from "node:test";
import assert from "node:assert/strict";
import {
  WORKER_PAGE_DEFAULT,
  WORKER_PAGE_MAX,
  buildWorkerFilter,
  escapeRegex,
  parseWorkerListQuery,
  splitSkills,
} from "../src/utils/adminWorkerQuery.js";

test("defaults are applied and values are bounded", () => {
  const o = parseWorkerListQuery({});
  assert.equal(o.page, 1);
  assert.equal(o.limit, WORKER_PAGE_DEFAULT);
  assert.equal(o.sort, "newest");
  assert.equal(o.minRating, null);

  const big = parseWorkerListQuery({ page: "-4", limit: "9999", minRating: "17", minExperience: "-3" });
  assert.equal(big.page, 1);
  assert.equal(big.limit, WORKER_PAGE_MAX);
  assert.equal(big.minRating, 5);
  assert.equal(big.minExperience, 0);
});

test("junk input falls back safely", () => {
  const o = parseWorkerListQuery({ page: "abc", limit: "x", sort: "$where", availability: "maybe", search: { $ne: 1 } });
  assert.equal(o.page, 1);
  assert.equal(o.limit, WORKER_PAGE_DEFAULT);
  assert.equal(o.sort, "newest");
  assert.equal(o.availability, "");
  assert.equal(o.search, "");
});

test("the empty filter matches everything", () => {
  assert.deepEqual(buildWorkerFilter(parseWorkerListQuery({})), {});
});

test("search text is regex-escaped (no regex injection)", () => {
  assert.equal(escapeRegex("a.b*(c)"), "a\\.b\\*\\(c\\)");
  const f = buildWorkerFilter(parseWorkerListQuery({ search: ".*" }));
  const rx = f.$and[0].$or[0].name;
  assert.equal(rx.test("Asha"), false);
  assert.equal(rx.test("x.*y"), true);
});

test("search covers name, phone, skills and location", () => {
  const f = buildWorkerFilter(parseWorkerListQuery({ search: "paint" }));
  assert.deepEqual(f.$and[0].$or.map((c) => Object.keys(c)[0]), ["name", "phone", "skills", "location"]);
});

test("availability filter treats missing data as available", () => {
  assert.deepEqual(buildWorkerFilter(parseWorkerListQuery({ availability: "available" })), {
    $and: [{ "availability.isAvailable": { $ne: false } }],
  });
  assert.deepEqual(buildWorkerFilter(parseWorkerListQuery({ availability: "unavailable" })), {
    $and: [{ "availability.isAvailable": false }],
  });
});

test("rating, experience, skill and location filters combine with AND", () => {
  const f = buildWorkerFilter(
    parseWorkerListQuery({ minRating: "4", minExperience: "2", skill: "plumb", location: "Nashik" }),
  );
  assert.equal(f.$and.length, 4);
  assert.ok(f.$and.some((c) => c.rating?.$gte === 4));
  assert.ok(f.$and.some((c) => c.experienceYears?.$gte === 2));
});

test("splitSkills handles commas, semicolons and blanks", () => {
  assert.deepEqual(splitSkills("Painter, Plumber;  Mason ,,"), ["Painter", "Plumber", "Mason"]);
  assert.deepEqual(splitSkills(undefined), []);
  assert.deepEqual(splitSkills(""), []);
});
