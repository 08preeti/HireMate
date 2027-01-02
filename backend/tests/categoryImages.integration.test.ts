import test, { before, after } from "node:test";
import assert from "node:assert/strict";

process.env.MONGODB_URI ||= "mongodb://127.0.0.1:27017/hiremate-test";
process.env.JWT_SECRET ||= "test-only-secret-that-is-long-enough-for-unit-tests";
process.env.ADMIN_JWT_SECRET ||= "test-admin-jwt-secret-with-more-than-32-chars";
process.env.ADMIN_BCRYPT_COST ||= "4";
process.env.ADMIN_LOGIN_RATE_LIMIT_MAX ||= "1000";

let mongoose;
let memory;
let server;
let base;
let skip = false;
let M;

const VALID_JPEG_1 = Buffer.concat([
  Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]),
  Buffer.from("JFIF\0\x01\x01\0\0\x01\0\x01\0\0", "latin1"),
  Buffer.from("COOK_V1_PIXELS"),
  Buffer.from([0xff, 0xd9]),
]);

const VALID_JPEG_2 = Buffer.concat([
  Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]),
  Buffer.from("JFIF\0\x01\x01\0\0\x01\0\x01\0\0", "latin1"),
  Buffer.from("COOK_V2_REPLACED_PIXELS"),
  Buffer.from([0xff, 0xd9]),
]);

const VALID_PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.from([0, 0, 0, 1, 0x49, 0x48, 0x44, 0x52, 0x01, 0, 0, 0, 0]),
  Buffer.from([0, 0, 0, 0, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82]),
]);

const VALID_WEBP = Buffer.concat([
  Buffer.from("RIFF", "latin1"),
  Buffer.from([16, 0, 0, 0]),
  Buffer.from("WEBP", "latin1"),
  Buffer.from("VP8 ", "latin1"),
  Buffer.from([4, 0, 0, 0]),
  Buffer.from([9, 8, 7, 6]),
]);

const dataUrl = (mime, buf) => `data:${mime};base64,${buf.toString("base64")}`;

before(async () => {
  let uri = process.env.MONGO_TEST_URI;
  try {
    if (!uri) {
      const { MongoMemoryServer } = await import("mongodb-memory-server");
      memory = await MongoMemoryServer.create();
      uri = memory.getUri();
    }
    ({ default: mongoose } = await import("mongoose"));
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 15000 });
  } catch (err) {
    skip = (`no test database available: ${err.message.slice(0, 120)}` as any);
    return;
  }

  const [
    { default: app },
    { default: bcrypt },
    { default: Admin },
    { default: AdminSession },
    { default: Employer },
    { default: EmployerSubscription },
    { default: EmployerSubscriptionPlan },
    { default: Worker },
    { default: Job },
    { default: Setting },
    { default: CategoryImage },
    { default: AuditLog },
    tokens,
    adminTokens,
    adminCrypto,
    envMod,
    platformSettings,
  ] = await Promise.all([
    import("../src/app.js"),
    import("bcryptjs"),
    import("../src/models/Admin.js"),
    import("../src/models/AdminSession.js"),
    import("../src/models/Employer.js"),
    import("../src/models/EmployerSubscription.js"),
    import("../src/models/EmployerSubscriptionPlan.js"),
    import("../src/models/Worker.js"),
    import("../src/models/Job.js"),
    import("../src/models/Setting.js"),
    import("../src/models/CategoryImage.js"),
    import("../src/models/AuditLog.js"),
    import("../src/utils/token.js"),
    import("../src/utils/adminToken.js"),
    import("../src/utils/adminCrypto.js"),
    import("../src/config/env.js"),
    import("../src/services/platformSettings.js"),
  ]);

  M = {
    bcrypt,
    Admin,
    AdminSession,
    Employer,
    EmployerSubscription,
    EmployerSubscriptionPlan,
    Worker,
    Job,
    Setting,
    CategoryImage,
    AuditLog,
    ...tokens,
    ...adminTokens,
    ...adminCrypto,
    env: envMod.env,
    ...platformSettings,
  };

  await Promise.all([Admin, AdminSession, Setting, CategoryImage, Job].map((m) => m.init()));
  server = app.listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  server?.close();
  if (M?.resetSettingsCacheForTests) M.resetSettingsCacheForTests();
  if (mongoose?.connection?.readyState === 1) {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  }
  await memory?.stop();
});

async function signInAsAdmin({ permissions = [], accountType = "super_admin" } = {}) {
  const email = `admin-${Math.random().toString(36).slice(2)}@hiremate.test`;
  const password = "StrongAdminPassword!123";
  const passwordHash = await M.bcrypt.hash(password, 4);
  const admin = await M.Admin.create({
    name: "Test Admin",
    email,
    passwordHash,
    accountType,
    permissions,
    status: "active",
  });
  const csrfToken = `csrf-${Math.random().toString(36).slice(2)}`;
  const future = new Date(Date.now() + 3600_000);
  const session = await M.AdminSession.create({
    admin: admin._id,
    refreshTokenHash: M.sha256(`rt-${csrfToken}`),
    csrfHash: M.sha256(csrfToken),
    tokenVersion: admin.tokenVersion ?? 1,
    mfaVerified: true,
    expiresAt: future,
    absoluteExpiresAt: future,
  });
  const accessToken = M.signAdminAccessToken({
    adminId: admin._id,
    sessionId: session._id,
    tokenVersion: admin.tokenVersion ?? 1,
  });
  return {
    csrfToken,
    cookieHeader: `${M.env.admin.cookies.access}=${encodeURIComponent(accessToken)}`,
  };
}

async function adminReq(session, method, path, body?: any) {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      "X-Requested-With": "hiremate-admin",
      "X-CSRF-Token": session.csrfToken,
      Cookie: session.cookieHeader,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, data: await res.json().catch(() => ({})) };
}

test("Category images end-to-end: auth, upload, post job, replace, fallback, employer photos, new categories", { skip }, async () => {
  M.resetSettingsCacheForTests();
  const superAdmin = await signInAsAdmin({ accountType: "super_admin" });
  const moderator = await signInAsAdmin({
    accountType: "staff_admin",
    permissions: ["reports.manage"],
  });

  const employer = await M.Employer.create({
    companyName: "Spice Kitchen",
    email: `emp-${Date.now()}@hiremate.test`,
    password: "hash",
  });
  const bizPlan = await M.EmployerSubscriptionPlan.findOneAndUpdate(
    { slug: "business" },
    {
      $setOnInsert: {
        slug: "business",
        name: "Business Plan",
        monthlyPrice: 499,
        activeJobLimit: 10,
        applicationLimitPerJob: 200,
        durationDays: 30,
        isActive: true,
      },
    },
    { upsert: true, new: true },
  );
  await M.EmployerSubscription.create({
    employer: employer._id,
    plan: bizPlan._id,
    planSnapshot: {
      slug: "business",
      name: "Business Plan",
      monthlyPrice: 499,
      activeJobLimit: 10,
      applicationLimitPerJob: 200,
      durationDays: 30,
      isDefaultFree: false,
    },
    status: "active",
    startDate: new Date(),
    expiryDate: new Date(Date.now() + 30 * 86400_000),
  });
  const worker = await M.Worker.create({
    name: "Raju",
    phone: "9876543210",
  });
  const empToken = M.signEmployerToken(employer);
  const workerToken = M.signWorkerToken(worker);

  // 1. Pre-existing job saved in MongoDB BEFORE any category image exists.
  const preExistingDriverJob = await M.Job.create({
    jobTitle: { en: "Delivery Driver", hi: "", mr: "" },
    skills: { en: "Driving", hi: "", mr: "" },
    location: { en: "Nashik", hi: "", mr: "" },
    salary: 12000,
    category: "Driver",
    employer: employer._id,
    status: "active",
  });

  // 2. Unauthorized users cannot upload or delete category images.
  const anonUpload = await fetch(`${base}/api/admin/portal/settings/categories/cook/image`, {
    method: "PUT",
    headers: { "Content-Type": "application/json", "X-Requested-With": "hiremate-admin" },
    body: JSON.stringify({ image: dataUrl("image/jpeg", VALID_JPEG_1) }),
  });
  assert.equal(anonUpload.status, 401);

  const workerUpload = await fetch(`${base}/api/admin/portal/settings/categories/cook/image`, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${workerToken}`,
      "X-Requested-With": "hiremate-admin",
    },
    body: JSON.stringify({ image: dataUrl("image/jpeg", VALID_JPEG_1) }),
  });
  assert.equal(workerUpload.status, 401);

  const modUpload = await adminReq(moderator, "PUT", "/api/admin/portal/settings/categories/cook/image", {
    image: dataUrl("image/jpeg", VALID_JPEG_1),
  });
  assert.equal(modUpload.status, 403);

  // Invalid format rejected with 400
  const badFormat = await adminReq(superAdmin, "PUT", "/api/admin/portal/settings/categories/cook/image", {
    image: "data:image/svg+xml;base64,PHN2Zy8+",
  });
  assert.equal(badFormat.status, 400);

  // 3. Admin uploads image for Cook (and Driver, Plumber).
  const uploadCook: any = await adminReq(superAdmin, "PUT", "/api/admin/portal/settings/categories/cook/image", {
    image: dataUrl("image/jpeg", VALID_JPEG_1),
    filename: "cook.jpg",
  });
  assert.equal(uploadCook.status, 200);
  assert.equal(uploadCook.data.data.slug, "cook");
  assert.equal(uploadCook.data.data.imageVersion, 1);
  assert.equal(uploadCook.data.data.imageUrl, "/api/public/job-categories/cook/image?v=1");

  const uploadDriver = await adminReq(superAdmin, "PUT", "/api/admin/portal/settings/categories/driver/image", {
    image: dataUrl("image/png", VALID_PNG),
    filename: "driver.png",
  });
  assert.equal(uploadDriver.status, 200);

  const uploadPlumber = await adminReq(superAdmin, "PUT", "/api/admin/portal/settings/categories/plumber/image", {
    image: dataUrl("image/webp", VALID_WEBP),
    filename: "plumber.webp",
  });
  assert.equal(uploadPlumber.status, 200);

  // Setting doc either does not exist yet or must NOT contain Base64 images.
  const rawSetting = await M.Setting.findOne({ key: "platform" }).lean();
  if (rawSetting) {
    assert.equal(rawSetting.jobCategories[0].data, undefined);
    assert.equal(rawSetting.jobCategories[0].imageUrl, undefined);
  }

  // Public categories API returns imageUrl for configured categories and null for unconfigured ones.
  const pubCatsRes = await fetch(`${base}/api/public/job-categories`);
  assert.equal(pubCatsRes.status, 200);
  const pubCats: any = await pubCatsRes.json();
  const cookCat = pubCats.categories.find((c) => c.slug === "cook");
  const helperCat = pubCats.categories.find((c) => c.slug === "helper");
  assert.equal(cookCat.imageUrl, "/api/public/job-categories/cook/image?v=1");
  assert.equal(helperCat.imageUrl, null);

  // 4. Employer selects Cook (no image upload) and posts a job; also posts Plumber, Helper (no image), and Cook with Job.photos.
  const postCookRes = await fetch(`${base}/api/jobs`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${empToken}` },
    body: JSON.stringify({
      jobTitle: "Home Cook",
      skills: "Cooking",
      location: "Nashik Road",
      salary: 900,
      paymentMethod: "Cash",
      isUrgent: false,
      category: "Cook",
    }),
  });
  assert.equal(postCookRes.status, 201);
  const cookJob: any = await postCookRes.json();
  assert.equal(cookJob.category, "Cook");
  assert.equal(cookJob.categorySlug, "cook");
  assert.equal(cookJob.categoryImageUrl, "/api/public/job-categories/cook/image?v=1");

  // Employer-uploaded Job.photos still work alongside categoryImageUrl
  const postCookWithPhotoRes = await fetch(`${base}/api/jobs`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${empToken}` },
    body: JSON.stringify({
      jobTitle: "Restaurant Cook",
      skills: "Tandoor",
      location: "College Road",
      salary: 1200,
      paymentMethod: "UPI",
      isUrgent: true,
      category: "Cook",
      photos: [dataUrl("image/jpeg", VALID_JPEG_1)],
    }),
  });
  assert.equal(postCookWithPhotoRes.status, 201);
  const cookWithPhoto: any = await postCookWithPhotoRes.json();
  assert.equal(cookWithPhoto.photoCount, 1);
  assert.equal(cookWithPhoto.categoryImageUrl, "/api/public/job-categories/cook/image?v=1");

  const helperJobRes = await fetch(`${base}/api/jobs`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${empToken}` },
    body: JSON.stringify({
      jobTitle: "Office Helper",
      skills: "Cleaning",
      location: "CIDCO",
      salary: 600,
      paymentMethod: "Cash",
      isUrgent: false,
      category: "Helper",
    }),
  });
  assert.equal(helperJobRes.status, 201);
  const helperJob: any = await helperJobRes.json();
  assert.equal(helperJob.categorySlug, "helper");
  assert.equal(helperJob.categoryImageUrl, null);

  // Check Worker Portal GET /api/jobs returns resolved images for new AND pre-existing jobs.
  const workerJobsRes = await fetch(`${base}/api/jobs`, {
    headers: { Authorization: `Bearer ${workerToken}` },
  });
  assert.equal(workerJobsRes.status, 200);
  const workerJobs: any = await workerJobsRes.json();
  const listedCook = workerJobs.find((j) => j._id === cookJob._id);
  const listedDriver = workerJobs.find((j) => j._id === String(preExistingDriverJob._id));
  const listedHelper = workerJobs.find((j) => j._id === helperJob._id);
  assert.equal(listedCook.categoryImageUrl, "/api/public/job-categories/cook/image?v=1");
  assert.equal(listedDriver.categoryImageUrl, "/api/public/job-categories/driver/image?v=1");
  assert.equal(listedHelper.categoryImageUrl, null);

  // Confirm public category image URL serves actual image bytes & employer job photo URL works independently.
  const imgFetch1 = await fetch(`${base}${listedCook.categoryImageUrl}`);
  assert.equal(imgFetch1.status, 200);
  assert.equal(imgFetch1.headers.get("content-type"), "image/jpeg");
  assert.equal(imgFetch1.headers.get("cross-origin-resource-policy"), "cross-origin");
  const imgBuf1 = Buffer.from(await imgFetch1.arrayBuffer());
  assert.ok(imgBuf1.includes(Buffer.from("COOK_V1_PIXELS")));

  const empPhotoFetch = await fetch(`${base}/api/jobs/${cookWithPhoto._id}/photos/0`);
  assert.equal(empPhotoFetch.status, 200);
  assert.equal(empPhotoFetch.headers.get("content-type"), "image/jpeg");

  // 5 & 6. Admin replaces Cook image -> existing Cook job cards immediately return v=2 and updated bytes.
  const replaceCook: any = await adminReq(superAdmin, "PUT", "/api/admin/portal/settings/categories/cook/image", {
    image: dataUrl("image/jpeg", VALID_JPEG_2),
    filename: "cook-v2.jpg",
  });
  assert.equal(replaceCook.status, 200);
  assert.equal(replaceCook.data.data.imageVersion, 2);
  assert.equal(replaceCook.data.data.imageUrl, "/api/public/job-categories/cook/image?v=2");

  const workerJobsAfterReplace: any = await (await fetch(`${base}/api/jobs`)).json();
  const updatedCookCard = workerJobsAfterReplace.find((j) => j._id === cookJob._id);
  assert.equal(updatedCookCard.categoryImageUrl, "/api/public/job-categories/cook/image?v=2");

  const imgFetch2 = await fetch(`${base}${updatedCookCard.categoryImageUrl}`);
  assert.equal(imgFetch2.status, 200);
  const imgBuf2 = Buffer.from(await imgFetch2.arrayBuffer());
  assert.ok(imgBuf2.includes(Buffer.from("COOK_V2_REPLACED_PIXELS")));

  // Simulate server restart / cache clear -> URL remains valid and persistent in MongoDB.
  M.clearSettingsCache();
  const afterRestartJobs: any = await (await fetch(`${base}/api/jobs`)).json();
  assert.equal(
    afterRestartJobs.find((j) => j._id === cookJob._id).categoryImageUrl,
    "/api/public/job-categories/cook/image?v=2",
  );

  // 7. New custom category ("Carpenter") works dynamically with image upload and job posting.
  const currentSettings = ((await adminReq(superAdmin, "GET", "/api/admin/portal/settings")).data as any).data;
  const saveNewCat = await adminReq(superAdmin, "PUT", "/api/admin/portal/settings", {
    jobCategories: [
      ...currentSettings.jobCategories.map(({ name, slug, active }) => ({ name, slug, active })),
      { name: "Carpenter", slug: "carpenter", active: true },
    ],
  });
  assert.equal(saveNewCat.status, 200);

  const uploadCarpenter = await adminReq(superAdmin, "PUT", "/api/admin/portal/settings/categories/carpenter/image", {
    image: dataUrl("image/png", VALID_PNG),
  });
  assert.equal(uploadCarpenter.status, 200);

  const postCarpRes = await fetch(`${base}/api/jobs`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${empToken}` },
    body: JSON.stringify({
      jobTitle: "Furniture Repair",
      skills: "Woodwork",
      location: "Satpur",
      salary: 1100,
      paymentMethod: "Cash",
      isUrgent: false,
      category: "Carpenter",
    }),
  });
  assert.equal(postCarpRes.status, 201);
  const carpJob: any = await postCarpRes.json();
  assert.equal(carpJob.categorySlug, "carpenter");
  assert.equal(carpJob.categoryImageUrl, "/api/public/job-categories/carpenter/image?v=1");

  // 8. Admin removes Driver image -> existing Driver job card reverts to null (fallback).
  const delDriver = await adminReq(superAdmin, "DELETE", "/api/admin/portal/settings/categories/driver/image");
  assert.equal(delDriver.status, 200);
  const driverImg404 = await fetch(`${base}/api/public/job-categories/driver/image`);
  assert.equal(driverImg404.status, 404);
  const jobsAfterDelete: any = await (await fetch(`${base}/api/jobs`)).json();
  assert.equal(jobsAfterDelete.find((j) => j._id === String(preExistingDriverJob._id)).categoryImageUrl, null);
});
