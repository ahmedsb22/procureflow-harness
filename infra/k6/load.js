import http from "k6/http";
import { check } from "k6";

export const options = {
  vus: 10,
  duration: "30s",
};

export default function () {
  const base = __ENV.BASE_URL || "http://localhost:8000";
  const health = http.get(`${base}/health`);
  check(health, { "health ok": (r) => r.status === 200 });
  const workspace = http.get(`${base}/api/v1/workspace`);
  check(workspace, { "workspace ok": (r) => r.status === 200 });
}