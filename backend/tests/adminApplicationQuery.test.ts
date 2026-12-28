import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import Application from "../src/models/Application.js";
import {
  APPLICATION_PAGE_DEFAULT,
  APPLICATION_PAGE_MAX,
  APPLICATION_STATUSES,
  buildApplicationFilter,
  parseApplicationListQuery,
  shapeApplicationDetail,
  shapeApplicationListItem,
  shapeTimeline,
} from "../src/utils/adminApplicationQuery.js";

const oid = () => new mongoose.Types.ObjectId();

test("the status whitelist matches the Application model enum", () => {
  assert.deepEqual(
    [...APPLICATION_STATUSES].sort(),
    [...(Application.schema.path("status") as any).enumValues].sort(),
  );
});

test("defaults are applied and values are bounded", () => {
  const o = parseApplicationListQuery({});
  assert.equal(o.page, 1);
  assert.equal(o.limit, APPLICATION_PAGE_DEFAULT);
  assert.equal(o.sort, "newest");
  const big = parseApplicationListQuery({ page: "-3", limit: "99999" });
  assert.equal(big.page, 1);
  assert.equal(big.limit, APPLICATION_PAGE_MAX);
});

test("junk input falls back safely", () => {
  const o = parseApplicationListQuery({
    page: "x",
    sort: "$where",
    status: "deleted",
    search: { $ne: 1 },
    jobId: "not-an-id",
    employerId: ["a"],
    workerId: "{$gt:1}",
    appliedFrom: "yesterday",
    appliedTo: "2024-02-31",
    reviews: "maybe",
  });
  assert.equal(o.page, 1);
  assert.equal(o.sort, "newest");
  assert.equal(o.status, "");
  assert.equal(o.search, "");
  assert.equal(o.jobId, "");
  assert.equal(o.employerId, "");
  assert.equal(o.workerId, "");
  assert.equal(o.appliedFrom, "");
  assert.equal(o.appliedTo, "");
  assert.equal(o.reviews, "");
});

test("valid values are kept", () => {
  const id = String(oid());
  const o = parseApplicationListQuery({
    status: "on_the_way",
    jobId: id,
    workerId: id,
    employerId: id,
    appliedFrom: "2026-01-01",
    appliedTo: "2026-02-01",
    reviews: "rated",
    sort: "updated",
    search: "  asha  ",
  });
  assert.equal(o.status, "on_the_way");
  assert.equal(o.jobId, id);
  assert.equal(o.reviews, "rated");
  assert.equal(o.sort, "updated");
  assert.equal(o.search, "asha");
});

test("no filters gives an empty query; filters are combined with $and", () => {
  assert.deepEqual(buildApplicationFilter(parseApplicationListQuery({})), {});
  const id = String(oid());
  const f = buildApplicationFilter(parseApplicationListQuery({ status: "pending", jobId: id, reviews: "unrated" }));
  assert.equal(f.$and.length, 3);
  assert.deepEqual(f.$and[0], { status: "pending" });
  assert.deepEqual(f.$and[1], { job: id });
  assert.ok(f.$and[2].$nor);
});

test("search is regex-escaped and only adds resolved ids that exist", () => {
  const opts = parseApplicationListQuery({ search: ".*" });
  const f = buildApplicationFilter(opts, {});
  const or = f.$and[0].$or;
  assert.equal(or.length, 2); // applicantName + applicantContact only
  assert.equal(or[0].applicantName.test("anything"), false);
  assert.equal(or[0].applicantName.test(".*"), true);

  const ids = [oid()];
  const f2 = buildApplicationFilter(parseApplicationListQuery({ search: "asha" }), { workerIds: ids, employerIds: ids, jobIds: ids });
  assert.equal(f2.$and[0].$or.length, 5);
});

test("searching by an application id matches the id only", () => {
  const id = String(oid());
  assert.deepEqual(buildApplicationFilter(parseApplicationListQuery({ search: id })), { $and: [{ _id: id }] });
});

test("date range is inclusive on both ends", () => {
  const f = buildApplicationFilter(parseApplicationListQuery({ appliedFrom: "2026-03-01", appliedTo: "2026-03-02" }));
  assert.equal(f.$and[0].createdAt.$gte.toISOString(), "2026-03-01T00:00:00.000Z");
  assert.equal(f.$and[1].createdAt.$lte.toISOString(), "2026-03-02T23:59:59.999Z");
});

test("list rows never include contact numbers, messages or locations", () => {
  const row = shapeApplicationListItem(
    {
      _id: oid(), job: oid(), worker: oid(), employer: oid(), status: "pending",
      applicantContact: "9000000001", message: "hello", liveLocation: { lat: 1, lng: 2 },
      createdAt: new Date(), updatedAt: new Date(),
    },
    { job: { jobTitle: { en: "Painting" } }, worker: { name: "Asha" }, employer: { companyName: "Acme" } },
  );
  const raw = JSON.stringify(row);
  assert.ok(!raw.includes("9000000001"));
  assert.ok(!raw.includes("hello"));
  assert.ok(!raw.includes("liveLocation"));
  assert.equal(row.worker.name, "Asha");
  assert.equal(row.job.title, "Painting");
  assert.equal(row.rating, null);
});

test("list row survives deleted worker, job and employer", () => {
  const row = shapeApplicationListItem(
    { _id: oid(), job: oid(), worker: oid(), employer: oid(), applicantName: "Walk-in", status: "pending" },
    {},
  );
  assert.equal(row.worker.name, "Walk-in");
  assert.equal(row.job.title, "");
  assert.ok(row.job.id);
});

test("timeline is oldest-first, keeps stored order for equal times, and falls back for old records", () => {
  const t = (event, iso, note?: any) => ({ event, at: new Date(iso), by: "worker", note });
  const out = shapeTimeline({
    timeline: [t("accepted", "2026-01-02"), t("submitted", "2026-01-01"), t("confirmed", "2026-01-02")],
  });
  assert.deepEqual(out.map((e) => e.event), ["submitted", "accepted", "confirmed"]);
  const legacy = shapeTimeline({ createdAt: new Date("2026-01-05"), timeline: [] });
  assert.equal(legacy.length, 1);
  assert.equal(legacy[0].event, "submitted");
  assert.equal(legacy[0].derived, true);
});

test("detail: reviews appear only when present; live location is never exposed", () => {
  const base = { _id: oid(), job: oid(), employer: oid(), worker: oid(), status: "completed", createdAt: new Date(), timeline: [] };
  const none = shapeApplicationDetail(base, {});
  assert.equal(none.reviews.ofWorker, null);
  assert.equal(none.reviews.ofEmployer, null);

  const rated = shapeApplicationDetail(
    {
      ...base, rating: 4, review: "Good", ratedAt: new Date(), employerRating: 5, employerReview: "Paid on time",
      locationConsent: true, liveLocation: { lat: 19.99, lng: 73.78 },
    },
    {
      worker: { name: "Asha", phone: "9000000001", skills: "Painting, Putty" },
      employer: { companyName: "Acme", email: "a@x.com" },
      job: { jobTitle: { en: "Wall" }, vacancies: 3, filledPositions: 9 },
    },
  );
  assert.equal(rated.reviews.ofWorker.rating, 4);
  assert.equal(rated.reviews.ofEmployer.review, "Paid on time");
  assert.deepEqual(rated.worker.skills, ["Painting", "Putty"]);
  assert.equal(rated.job.filledPositions, 3); // clamped to vacancies
  assert.equal(rated.application.locationConsent.given, true);
  assert.ok(!JSON.stringify(rated).includes("73.78"));
});
