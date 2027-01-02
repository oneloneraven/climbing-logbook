import { exports } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { handleReadiness, resetReadinessCache } from "../server/api/health.js";
import { fetchJson } from "./support.js";

beforeEach(resetReadinessCache);
afterEach(() => {
  vi.restoreAllMocks();
  log.warn.mockClear();
});

const log = { warn: vi.fn() };
const d1That = run => ({ prepare: vi.fn(() => ({ run })) });

describe("health checks (#1043)", () => {
  it("answers liveness without touching anything, with the version and no caching", async () => {
    const res = await fetchJson("/-/api/health");
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(await res.json()).toEqual({ ok: true, version: expect.any(String) });
  });

  it("answers readiness once D1 responds, and HEAD works for both", async () => {
    const res = await fetchJson("/-/api/health/ready");
    expect(res.status).toBe(200);
    expect((await res.json()).ok).toBe(true);
    expect((await fetchJson("/-/api/health", { method: "HEAD" })).status).toBe(200);
    expect((await fetchJson("/-/api/health/ready", { method: "HEAD" })).status).toBe(200);
  });

  it("answers 503 naming only the check when D1 fails, and logs it", async () => {
    const res = await handleReadiness(
      { LOGBOOK_DB: d1That(() => Promise.reject(new Error("D1_ERROR: secret detail"))) },
      log,
    );
    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body).toEqual({ ok: false, check: "d1" });
    expect(JSON.stringify(body)).not.toContain("secret");
    expect(log.warn).toHaveBeenCalledWith(
      "health.ready.failed",
      expect.objectContaining({ code: "d1", reason: "other" }),
    );
  });

  it("answers 503 when D1 hangs past the timeout", async () => {
    vi.useFakeTimers();
    try {
      const pending = handleReadiness({ LOGBOOK_DB: d1That(() => new Promise(() => {})) }, log);
      await vi.advanceTimersByTimeAsync(2_100);
      expect((await pending).status).toBe(503);
    } finally {
      vi.useRealTimers();
    }
  });

  describe("a query the check gave up on (#1814)", () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    const giveUpOn = async run => {
      const pending = handleReadiness({ LOGBOOK_DB: d1That(run) }, log);
      await vi.advanceTimersByTimeAsync(2_000);
      expect((await pending).status).toBe(503);
      expect(log.warn.mock.calls).toEqual([["health.ready.failed", { code: "d1", reason: "timeout" }]]);
      log.warn.mockClear();
    };
    const settleAfter = (ms, settle) => () =>
      new Promise((resolve, reject) => setTimeout(() => settle(resolve, reject), ms));

    it("logs how long a late answer took and how many attempts it needed", async () => {
      await giveUpOn(settleAfter(9_000, resolve => resolve({ meta: { total_attempts: 2 } })));
      await vi.advanceTimersByTimeAsync(7_000);
      expect(log.warn.mock.calls).toEqual([["health.ready.late", { code: "answered", durationMs: 9_000, count: 2 }]]);
    });

    it("logs which error a late failure was", async () => {
      const error = new Error("D1_ERROR: D1 DB reset because its code was updated.");
      await giveUpOn(settleAfter(5_000, (_, reject) => reject(error)));
      await vi.advanceTimersByTimeAsync(3_000);
      expect(log.warn.mock.calls).toEqual([
        ["health.ready.late", { code: "failed", reason: "code-updated", durationMs: 5_000, error }],
      ]);
    });

    it("logs a query that never comes back, once", async () => {
      await giveUpOn(() => new Promise(() => {}));
      await vi.advanceTimersByTimeAsync(60_000);
      expect(log.warn.mock.calls).toEqual([["health.ready.late", { code: "no-answer", durationMs: 27_000 }]]);
    });
  });

  it("reads D1 at most once per 15 seconds, however many checks arrive", async () => {
    vi.useFakeTimers();
    try {
      const db = d1That(() => Promise.resolve({ 1: 1 }));
      for (let i = 0; i < 50; i++) expect((await handleReadiness({ LOGBOOK_DB: db }, log)).status).toBe(200);
      expect(db.prepare).toHaveBeenCalledTimes(1);
      vi.advanceTimersByTime(15_000);
      await handleReadiness({ LOGBOOK_DB: db }, log);
      expect(db.prepare).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("shares one D1 read between checks that arrive while it's in flight", async () => {
    let answer;
    const db = d1That(() => new Promise(resolve => (answer = resolve)));
    const checks = Array.from({ length: 20 }, () => handleReadiness({ LOGBOOK_DB: db }, log));
    answer({ 1: 1 });
    const statuses = (await Promise.all(checks)).map(res => res.status);
    expect(statuses.every(status => status === 200)).toBe(true);
    expect(db.prepare).toHaveBeenCalledTimes(1);
  });

  it("logs only the request itself on success", async () => {
    const spies = ["log", "warn", "error"].map(m => vi.spyOn(console, m).mockImplementation(() => {}));
    await fetchJson("/-/api/health");
    await fetchJson("/-/api/health/ready");
    const [info, warn, error] = spies;
    expect(info.mock.calls.map(([line]) => JSON.parse(line)).map(({ event, route }) => [event, route])).toEqual([
      ["request", "/-/api/health"],
      ["request", "/-/api/health/ready"],
    ]);
    expect(warn).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
  });
});

it("doesn't treat health as a username on the profile host", async () => {
  const res = await exports.default.fetch("https://my.example.com/-/api/health");
  expect(res.status).toBe(200);
});
