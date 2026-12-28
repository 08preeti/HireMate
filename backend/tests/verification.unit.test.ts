import test from "node:test";
import assert from "node:assert/strict";
import {
  cleanVerificationReason,
  effectiveVerificationStatus,
  evaluateEmployerProfile,
  evaluateWorkerProfile,
  isAccountVerified,
  sanitizeVerificationHistoryForUser,
  validateGovernmentId,
  verificationActionBlock,
} from "../src/utils/profileVerification.js";

test("effectiveVerificationStatus and access blocks respect pending, more_info_requested, rejected, and legacy accounts", () => {
  // Legacy pre-feature accounts remain active/approved without migration
  assert.equal(effectiveVerificationStatus({}, "worker"), "approved");
  assert.equal(isAccountVerified({}, "worker"), true);
  assert.equal(verificationActionBlock({}, "worker"), null);
  assert.equal(effectiveVerificationStatus({ status: "active" }, "employer"), "approved");

  assert.equal(effectiveVerificationStatus({ verificationStatus: "pending" }, "worker"), "pending");
  assert.equal(isAccountVerified({ verificationStatus: "pending" }, "worker"), false);
  assert.match(verificationActionBlock({ verificationStatus: "pending" }, "worker").message, /pending admin verification/i);

  assert.equal(
    effectiveVerificationStatus({ status: "pending", verificationStatus: "more_info_requested" }, "employer"),
    "more_info_requested",
  );
  assert.match(
    verificationActionBlock(
      { status: "pending", verificationStatus: "more_info_requested", verificationNotes: "Upload GST" },
      "employer",
    ).message,
    /Upload GST/,
  );

  assert.match(
    verificationActionBlock({ verificationStatus: "rejected", rejectionReason: "Blurry ID" }, "worker").message,
    /Blurry ID/,
  );
});

test("validateGovernmentId enforces format and masks sensitive ID numbers", () => {
  assert.throws(() => validateGovernmentId("unknown", "1234"), /government-issued ID type/);
  assert.throws(() => validateGovernmentId("aadhaar", "12345"), /12 digits/);
  assert.throws(() => validateGovernmentId("pan", "BADPAN"), /ABCDE1234F/);

  const aadhaar = validateGovernmentId("aadhaar", "2345 6789 0123");
  assert.equal(aadhaar.governmentIdMasked, "XXXX-XXXX-0123");

  const pan = validateGovernmentId("pan", "abcde1234f");
  assert.equal(pan.governmentIdMasked, "XXXXXX234F");
});

test("evaluateWorkerProfile checks name, phone, complete address, personal/professional details, gov ID & doc upload", () => {
  const incomplete = evaluateWorkerProfile({ name: "A", phone: "123", skills: "", location: "" }, []);
  assert.equal(incomplete.readyForVerification, false);
  assert.deepEqual(
    incomplete.missingRequired.map((m) => m.key),
    ["name", "phone", "address", "personalDetails", "professionalDetails", "governmentId", "documents"],
  );

  // Supporting non-gov-id doc alone is not enough
  const nonGovDoc = evaluateWorkerProfile(
    {
      name: "Raju Patil",
      phone: "9876543210",
      address: "12 MG Road, Panchavati",
      city: "Nashik",
      state: "Maharashtra",
      pincode: "422003",
      gender: "male",
      about: "Experienced residential plumber and pipe fitter.",
      skills: "Plumber",
      experienceYears: 4,
      governmentIdType: "aadhaar",
      governmentIdMasked: "XXXX-XXXX-0123",
    },
    [{ docType: "other" }],
  );
  assert.equal(nonGovDoc.readyForVerification, false);
  assert.deepEqual(nonGovDoc.missingRequired.map((m) => m.key), ["documents"]);

  const ready = evaluateWorkerProfile(
    {
      name: "Raju Patil",
      phone: "9876543210",
      address: "12 MG Road, Panchavati",
      city: "Nashik",
      state: "Maharashtra",
      pincode: "422003",
      gender: "male",
      about: "",
      skills: "Plumber",
      experienceYears: 4,
      governmentIdType: "aadhaar",
      governmentIdMasked: "XXXX-XXXX-0123",
    },
    [{ docType: "aadhaar" }],
  );
  assert.equal(ready.readyForVerification, true);
  assert.equal(ready.missingRequired.length, 0);
  assert.ok(ready.missingOptional.some((m) => m.key === "about"));
  assert.ok(ready.percent >= 70 && ready.percent <= 100);
});

test("evaluateEmployerProfile checks owner name, phone, complete business address, company details, gov ID & doc upload", () => {
  const incomplete = evaluateEmployerProfile({ companyName: "Acme Co" }, []);
  assert.equal(incomplete.readyForVerification, false);
  assert.deepEqual(
    incomplete.missingRequired.map((m) => m.key),
    ["contactName", "phone", "address", "professionalDetails", "governmentId", "documents"],
  );

  const ready = evaluateEmployerProfile(
    {
      companyName: "Acme Builders",
      contactName: "Suresh Patil",
      phone: "9876543210",
      industry: "Construction",
      address: "Plot 14, MIDC Ambad Industrial Area",
      city: "Nashik",
      state: "Maharashtra",
      pincode: "422010",
      about: "Licensed civil contractor handling commercial sites across Nashik.",
      governmentIdType: "pan",
      governmentIdMasked: "XXXXXX234F",
    },
    [{ docType: "owner_id" }],
  );
  assert.equal(ready.readyForVerification, true);
  assert.equal(ready.missingRequired.length, 0);
});

test("cleanVerificationReason validates length and sanitizeVerificationHistoryForUser strips admin identity", () => {
  assert.throws(() => cleanVerificationReason("no"), /at least 5/);
  assert.throws(() => cleanVerificationReason("x".repeat(501)), /too long/);
  assert.equal(cleanVerificationReason("  Missing GST  "), "Missing GST");

  const sanitized = sanitizeVerificationHistoryForUser([
    {
      event: "rejected",
      status: "rejected",
      note: "Blurry photo",
      actorType: "admin",
      actorId: "admin123",
      actorName: "Secret Admin",
      at: "2026-12-10T00:00:00Z",
    },
  ]);
  assert.equal(sanitized.length, 1);
  assert.equal("actorName" in sanitized[0], false);
  assert.equal("actorId" in sanitized[0], false);
  assert.equal(sanitized[0].note, "Blurry photo");
});
