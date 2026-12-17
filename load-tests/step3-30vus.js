
import http from "k6/http";
import { check, sleep } from "k6";

const BASE_URL = __ENV.BASE_URL || "http://localhost:5000";

export const options = {
  stages: [
    { duration: "15s", target: 10 },
    { duration: "20s", target: 20 },
    { duration: "30s", target: 30 },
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
    "Backend returns 200": (r) => r.status === 200,
  });

  const jobs = http.get(`${BASE_URL}/api/jobs`);

  check(jobs, {
    "Jobs API returns 200": (r) => r.status === 200,
    "Jobs API returns JSON": (r) =>
      (r.headers["Content-Type"] || r.headers["content-type"] || "").includes(
        "application/json",
      ),
  });

  sleep(1);
}
