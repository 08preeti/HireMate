
import http from "k6/http";
import { check, sleep } from "k6";

const BASE_URL = __ENV.BASE_URL || "http://localhost:5000";

export const options = {
  stages: [
    { duration: "10s", target: 2 },
    { duration: "20s", target: 5 },
    { duration: "30s", target: 10 },
    { duration: "10s", target: 0 },
  ],

  thresholds: {
    http_req_failed: ["rate<0.01"],
    http_req_duration: ["p(95)<1000"],
    checks: ["rate>0.99"],
  },
};

export default function () {
  const home = http.get(`${BASE_URL}/`);

  check(home, {
    "Backend is running": (r) => r.status === 200,
  });

  const jobs = http.get(`${BASE_URL}/api/jobs`);

  check(jobs, {
    "Jobs API returns 200": (r) => r.status === 200,
    "Jobs API returns JSON": (r) =>
      (r.headers["Content-Type"] || r.headers["content-type"] || "").includes(
        "application/json",
      ),
    "Jobs API responds within 1 second": (r) =>
      r.timings.duration < 1000,
  });

  sleep(1);
}
