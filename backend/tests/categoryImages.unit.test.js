import test from "node:test";
import assert from "node:assert/strict";
import {
  normalizeCategorySlug,
  resolveCategorySlug,
  categoryImageUrlFor,
  resolveJobCategoryMedia,
} from "../src/utils/jobCategories.js";
import {
  MAX_CATEGORY_IMAGE_BYTES,
  parseCategoryImageInput,
} from "../src/services/categoryImages.js";

const CATEGORIES = [
  { name: "Cook", slug: "cook", active: true, imageUrl: "/api/public/job-categories/cook/image?v=2", imageVersion: 2 },
  { name: "Driver", slug: "driver", active: true, imageUrl: "/api/public/job-categories/driver/image?v=1", imageVersion: 1 },
  { name: "Plumber", slug: "plumber", active: false, imageUrl: "/api/public/job-categories/plumber/image?v=3", imageVersion: 3 },
  { name: "Security Guard", slug: "security-guard", active: true, imageUrl: null },
];

const JPEG_WITH_EXIF = Buffer.concat([
  Buffer.from([0xff, 0xd8]), // SOI
  Buffer.from([0xff, 0xe1, 0x00, 0x08]), // APP1 EXIF marker
  Buffer.from("Exif\0\0", "latin1"),
  Buffer.from([0xff, 0xda, 0x00, 0x08, 0x01, 0x02, 0x03, 0x04, 0xff, 0xd9]), // SOS + EOI
]);

const PNG_WITH_TEXT = (() => {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.from([0, 0, 0, 1, 0x49, 0x48, 0x44, 0x52, 0x01, 0, 0, 0, 0]);
  const textPayload = Buffer.from("Author\0SecretGPS");
  const text = Buffer.concat([
    Buffer.from([0, 0, 0, textPayload.length]),
    Buffer.from("tEXt", "latin1"),
    textPayload,
    Buffer.alloc(4, 0),
  ]);
  const iend = Buffer.from([0, 0, 0, 0, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82]);
  return Buffer.concat([sig, ihdr, text, iend]);
})();

const WEBP_MIN = Buffer.concat([
  Buffer.from("RIFF", "latin1"),
  Buffer.from([16, 0, 0, 0]),
  Buffer.from("WEBP", "latin1"),
  Buffer.from("VP8 ", "latin1"),
  Buffer.from([4, 0, 0, 0]),
  Buffer.from([1, 2, 3, 4]),
]);

const toDataUrl = (mime, buf) => `data:${mime};base64,${buf.toString("base64")}`;

test("canonical slug normalization and matching works by name or slug without job-title guessing", () => {
  assert.equal(normalizeCategorySlug("  Security Guard "), "security-guard");
  assert.equal(resolveCategorySlug(CATEGORIES, "Cook"), "cook");
  assert.equal(resolveCategorySlug(CATEGORIES, "cook"), "cook");
  assert.equal(resolveCategorySlug(CATEGORIES, "Security Guard"), "security-guard");
  assert.equal(resolveCategorySlug(CATEGORIES, "security-guard"), "security-guard");
  assert.equal(resolveCategorySlug(CATEGORIES, "Plumber"), "plumber"); // works even if disabled for existing jobs
  assert.equal(resolveCategorySlug(CATEGORIES, ""), "");
  assert.equal(resolveCategorySlug(CATEGORIES, null), "");
});

test("resolveJobCategoryMedia resolves configured image URLs and null fallback accurately", () => {
  assert.deepEqual(resolveJobCategoryMedia(CATEGORIES, "Cook"), {
    categorySlug: "cook",
    categoryImageUrl: "/api/public/job-categories/cook/image?v=2",
  });
  assert.deepEqual(resolveJobCategoryMedia(CATEGORIES, "security-guard"), {
    categorySlug: "security-guard",
    categoryImageUrl: null,
  });
  assert.deepEqual(resolveJobCategoryMedia(CATEGORIES, ""), {
    categorySlug: "",
    categoryImageUrl: null,
  });
  assert.equal(categoryImageUrlFor("cook", 2), "/api/public/job-categories/cook/image?v=2");
  assert.equal(categoryImageUrlFor("cook", null), null);
});

test("parseCategoryImageInput accepts real JPG/PNG/WebP and strips EXIF/text metadata", () => {
  const jpg = parseCategoryImageInput({ image: toDataUrl("image/jpeg", JPEG_WITH_EXIF), filename: "cook.jpg" });
  assert.equal(jpg.contentType, "image/jpeg");
  assert.equal(jpg.data.includes(Buffer.from("Exif")), false);

  const png = parseCategoryImageInput({ image: toDataUrl("image/png", PNG_WITH_TEXT), filename: "driver.png" });
  assert.equal(png.contentType, "image/png");
  assert.equal(png.data.includes(Buffer.from("SecretGPS")), false);

  const webp = parseCategoryImageInput({ image: toDataUrl("image/webp", WEBP_MIN), filename: "plumber.webp" });
  assert.equal(webp.contentType, "image/webp");
});

test("parseCategoryImageInput rejects invalid formats, forged headers, and oversized images", () => {
  assert.throws(
    () => parseCategoryImageInput({ image: "data:image/svg+xml;base64,PHN2Zy8+" }),
    /JPG, PNG, or WebP/,
  );
  assert.throws(
    () => parseCategoryImageInput({ image: toDataUrl("image/jpeg", Buffer.from("<script>alert(1)</script>")) }),
    /Invalid or corrupted image/,
  );
  const tooLarge = Buffer.concat([
    Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
    Buffer.alloc(MAX_CATEGORY_IMAGE_BYTES + 10),
  ]);
  assert.throws(
    () => parseCategoryImageInput({ image: toDataUrl("image/jpeg", tooLarge) }),
    /5 MB or smaller/,
  );
});
