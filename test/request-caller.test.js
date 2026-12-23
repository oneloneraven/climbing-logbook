import { createExecutionContext, env, waitOnExecutionContext } from "cloudflare:test";
import { beforeAll, beforeEach, expect, test, vi } from "vitest";
import worker from "../server/index.js";
import { createAuthedSession, resetAuthTables } from "./support.js";

const REQUESTS = { writeDataPoint: vi.fn() };
let cookie;

beforeAll(async () => {
  env.BETA_GATE_ENABLED = "false";
  await resetAuthTables();
  ({ cookie } = await createAuthedSession({ username: "callertest", hostname: "my.climbinglogbook.com" }));
});
beforeEach(() => REQUESTS.writeDataPoint.mockClear());

async function recordedPoint(headers = {}, path = "/-/api/entries") {
  const ctx = createExecutionContext();
  const request = new Request(`https://my.climbinglogbook.com${path}`, { headers });
  const response = await worker.fetch(request, { ...env, REQUESTS }, ctx);
  await response.text();
  await waitOnExecutionContext(ctx);
  expect(REQUESTS.writeDataPoint).toHaveBeenCalledTimes(1);
  return { status: response.status, point: REQUESTS.writeDataPoint.mock.calls[0][0] };
}

test("a request with a valid session is recorded as a user's, with nothing that says whose", async () => {
  const { status, point } = await recordedPoint({ Cookie: cookie });
  const { id } = await env.LOGBOOK_DB.prepare(`SELECT id FROM "user" WHERE username = 'callertest'`).first();
  expect(status).toBe(200);
  expect(point.blobs[4]).toBe("user");
  expect(JSON.stringify(point)).not.toContain("callertest");
  expect(JSON.stringify(point)).not.toContain(id);
});

test("opening one of your own pages is recorded as a user's request", async () => {
  const { status, point } = await recordedPoint({ Cookie: cookie }, "/callertest/log");
  expect(status).toBe(200);
  expect(point.blobs[0]).toBe("/:username/log");
  expect(point.blobs[4]).toBe("user");
});

test("an internal account's request is recorded as internal", async () => {
  const { id } = await env.LOGBOOK_DB.prepare(`SELECT id FROM "user" WHERE username = 'callertest'`).first();
  await env.LOGBOOK_DB.prepare(
    `INSERT INTO settings (user_id, is_internal) VALUES (?, 1) ON CONFLICT (user_id) DO UPDATE SET is_internal = 1`,
  )
    .bind(id)
    .run();
  const { point } = await recordedPoint({ Cookie: cookie });
  expect(point.blobs[4]).toBe("internal");
});

test("a request with no session, or a made-up one, has no caller", async () => {
  const { status, point } = await recordedPoint({ Cookie: "better-auth.session_token=made-up" });
  expect(status).toBe(401);
  expect(point.blobs[4]).toBe("");
});
