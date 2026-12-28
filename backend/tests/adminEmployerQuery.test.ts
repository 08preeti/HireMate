import test from "node:test";
import assert from "node:assert/strict";
import {
  EMPLOYER_PAGE_DEFAULT,
  EMPLOYER_PAGE_MAX,
  buildEmployerFilter,
  parseDay,
  parseEmployerListQuery,
} from "../src/utils/adminEmployerQuery.js";

test("defaults are applied and values are bounded", () => {
  const o = parseEmployerListQuery({});
  assert.equal(o.page, 1);
  assert.equal(o.limit, EMPLOYER_PAGE_DEFAULT);
  assert.equal(o.sort, "newest");
  const big = parseEmployerListQuery({ page: "-3", limit: "99999" });
  assert.equal(big.page, 1);
  assert.equal(big.limit, EMPLOYER_PAGE_MAX);
});

test("junk input falls back safely", () => {
  const o = parseEmployerListQuery({ page: "x", sort: "$where", jobActivity: "all", search: { $ne: 1 }, registeredFrom: "yesterday" });
  assert.equal(o.page, 1);
  assert.equal(o.sort, "newest");
  assert.equal(o.jobActivity, "");
  assert.equal(o.search, "");
  assert.equal(o.registeredFrom, "");
});

test("parseDay accepts only real YYYY-MM-DD dates", () => {
  assert.equal(parseDay("2026-12-04"), "2026-12-04");
  assert.equal(parseDay("2026-02-30"), "");
  assert.equal(parseDay("2026-1-4"), "");
  assert.equal(parseDay(undefined), "");
});

test("the empty filter matches everything", () => {
  assert.deepEqual(buildEmployerFilter(parseEmployerListQuery({})), {});
});

test("search is regex-escaped and covers company name and email", () => {
  const f = buildEmployerFilter(parseEmployerListQuery({ search: ".*" }));
  const [byName, byEmail] = f.$and[0].$or;
  assert.equal(byName.companyName.test("Acme"), false);
  assert.equal(byName.companyName.test("a.*b"), true);
  assert.ok(byEmail.email instanceof RegExp);
});

test("job activity filter uses the supplied employer ids", () => {
  const ids = ["a", "b"];
  assert.deepEqual(buildEmployerFilter(parseEmployerListQuery({ jobActivity: "with_jobs" }), ids), { $and: [{ _id: { $in: ids } }] });
  assert.deepEqual(buildEmployerFilter(parseEmployerListQuery({ jobActivity: "no_jobs" }), ids), { $and: [{ _id: { $nin: ids } }] });
});

test("registration date range is inclusive on both ends", () => {
  const f = buildEmployerFilter(parseEmployerListQuery({ registeredFrom: "2026-01-01", registeredTo: "2026-01-31" }));
  const [from, to] = f.$and.map((c) => c.createdAt);
  assert.equal(from.$gte.toISOString(), "2026-01-01T00:00:00.000Z");
  assert.equal(to.$lte.toISOString(), "2026-01-31T23:59:59.999Z");
});
