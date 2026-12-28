import test from "node:test";
import assert from "node:assert/strict";
import { cleanEmployerProfile } from "../src/validators/employerProfileValidators.js";

// Smallest valid-looking JPEG header bytes are enough: the validator sniffs magic bytes.
const jpegUrl = (extra = 10) =>
  "data:image/jpeg;base64," +
  Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(extra)]).toString("base64");

test("only sent fields are returned and values are trimmed", () => {
  const out = cleanEmployerProfile({ companyName: "  Acme Ltd ", city: " Pune ", email: "x@y.com", password: "no", industry: "x", website: "y" });
  assert.deepEqual(out, { companyName: "Acme Ltd", city: "Pune" });
});

test("company name length is enforced", () => {
  assert.throws(() => cleanEmployerProfile({ companyName: "A" }), /between 2 and 100/);
  assert.throws(() => cleanEmployerProfile({ companyName: "x".repeat(101) }), /between 2 and 100/);
});

test("phone is normalised, empty allowed, junk rejected", () => {
  assert.equal((cleanEmployerProfile({ phone: "+91 98765-43210" }) as any).phone, "+919876543210");
  assert.equal((cleanEmployerProfile({ phone: "" }) as any).phone, "");
  assert.throws(() => cleanEmployerProfile({ phone: "12ab" }), /valid phone/);
});

test("non-string values and over-long text are rejected", () => {
  assert.throws(() => cleanEmployerProfile({ city: 5 }), /Invalid city/);
  assert.throws(() => cleanEmployerProfile({ state: "x".repeat(61) }), /60 characters/);
});

test("photo: valid image accepted, empty string removes it", () => {
  const url = jpegUrl();
  assert.equal((cleanEmployerProfile({ photo: url }) as any).photo, url);
  assert.equal((cleanEmployerProfile({ photo: "" }) as any).photo, "");
});

test("photo: wrong type, fake image and oversize are rejected", () => {
  assert.throws(() => cleanEmployerProfile({ photo: "data:image/svg+xml;base64,AAAA" }), /JPG, PNG or WebP/);
  assert.throws(() => cleanEmployerProfile({ photo: "https://x.com/a.jpg" }), /JPG, PNG or WebP/);
  const notImage = "data:image/jpeg;base64," + Buffer.from("hello world").toString("base64");
  assert.throws(() => cleanEmployerProfile({ photo: notImage }), /not a valid image/);
  assert.throws(() => cleanEmployerProfile({ photo: jpegUrl(160 * 1024) }), /too large/);
  assert.throws(() => cleanEmployerProfile({ photo: 5 }), /Invalid photo/);
});