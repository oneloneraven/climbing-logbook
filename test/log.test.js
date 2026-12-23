import { afterEach, describe, expect, it, vi } from "vitest";
import { createLogger, describeError, withErrorBoundary } from "../server/lib/log.js";
import { routeTemplate } from "../server/lib/route-template.js";

afterEach(() => vi.restoreAllMocks());

function captured(method = "log") {
  const spy = vi.spyOn(console, method).mockImplementation(() => {});
  return () => spy.mock.calls.map(([line]) => JSON.parse(line));
}

const request = new Request("https://my.climbinglogbook.com/raven/log", { headers: { "cf-ray": "abc123-LHR" } });
const env = { APP_ENV: "production", CF_VERSION_METADATA: { id: "v-id", tag: "v2.99.0" } };

describe("createLogger (#1030)", () => {
  it("writes one JSON object per call with the request's context", () => {
    const lines = captured("warn");
    createLogger({ request, env, route: "/:username/log" }).warn("sync.push.rejected", { status: 409 });
    expect(lines()).toEqual([
      {
        event: "sync.push.rejected",
        level: "warn",
        environment: "production",
        version: "v2.99.0",
        ray: "abc123-LHR",
        method: "GET",
        route: "/:username/log",
        status: 409,
      },
    ]);
  });

  it("drops every field that isn't on the allowlist, including personal and health data", () => {
    const lines = captured("log");
    createLogger({ env }).info("test.event", {
      userId: "u1",
      entryId: "e1",
      email: "person@example.test",
      password: "hunter2",
      token: "t",
      cookie: "c",
      notes: "my knee hurts",
      painMoves: [{ limb: "knee" }],
    });
    expect(lines()).toEqual([{ event: "test.event", level: "info", environment: "production", version: "v2.99.0" }]);
  });

  it("logs an error by class and stack frames, never its message", () => {
    const lines = captured("error");
    createLogger({ env }).error("cleanup.failed", { error: new TypeError("no row for person@example.test\nline two") });
    const [{ error }] = lines();
    expect(error.name).toBe("TypeError");
    expect(error.stack).toMatch(/^TypeError\n\s+at /);
    expect(JSON.stringify(error)).not.toMatch(/person@example|line two/);
    expect(describeError("person@example.test")).toEqual({ name: "NonError" });
  });

  it("falls back to the version id, and to dev outside a deployment", () => {
    const lines = captured("log");
    createLogger({ env: { CF_VERSION_METADATA: { id: "v-id", tag: "" } } }).info("a");
    createLogger({ env: {} }).info("b");
    expect(lines().map(line => line.version)).toEqual(["v-id", "dev"]);
  });
});

describe("withErrorBoundary (#1786)", () => {
  const onError = (_url, ref) => new Response(ref, { status: 500 });

  it("logs a request with its route template, status and duration, never its raw path or query", async () => {
    const lines = captured("log");
    const handler = withErrorBoundary(
      async () => new Response("ok"),
      () => "/:username/log",
      onError,
    );
    await handler(new Request(`${request.url}?email=a%40b.test`, { headers: { "cf-ray": "abc123-LHR" } }), env);
    const [line] = lines();
    expect(line).toEqual({
      event: "request",
      level: "info",
      environment: "production",
      version: "v2.99.0",
      ray: "abc123-LHR",
      method: "GET",
      route: "/:username/log",
      status: 200,
      durationMs: expect.any(Number),
    });
  });

  it("gives the handler the execution context", async () => {
    captured("log");
    const ctx = { waitUntil: vi.fn() };
    const handler = withErrorBoundary(
      async (_request, _env, context) => {
        context.waitUntil(Promise.resolve());
        return new Response("ok");
      },
      () => "other",
      onError,
    );
    await handler(request, env, ctx);
    expect(ctx.waitUntil).toHaveBeenCalledTimes(1);
  });
});

describe("routeTemplate", () => {
  const RESOURCES = ["/-/api/entries", "/-/api/settings"];
  const template = (url, resources = RESOURCES) => routeTemplate(new URL(url), resources);

  it("names routes by template, never by a username, id or token", () => {
    expect(template("https://my.climbinglogbook.com/raven/log")).toBe("/:username/log");
    expect(template("https://my.climbinglogbook.com/raven/performance/pyramid")).toBe("/:username/performance/pyramid");
    expect(template("https://my.climbinglogbook.com/raven")).toBe("/:username");
    expect(template("https://my.climbinglogbook.com/-/api/public/raven/entries")).toBe(
      "/-/api/public/:username/entries",
    );
    expect(template("https://climbinglogbook.com/-/api/auth/sign-in/email")).toBe("/-/api/auth/sign-in/:param");
    expect(template("https://climbinglogbook.com/-/api/auth/reset-password/Abc123Token")).toBe(
      "/-/api/auth/reset-password/:param",
    );
    expect(template("https://admin.climbinglogbook.com/-/api/admin/users/u-123/logbook")).toBe(
      "admin /-/api/admin/users/:id/logbook",
    );
    expect(template("https://my.climbinglogbook.com/-/api/entries")).toBe("/-/api/entries");
    expect(template("https://climbinglogbook.com/help/terms/")).toBe("other");
    expect(template("https://admin.climbinglogbook.com/entries/e-123")).toBe("admin /entries/:id");
    expect(template("https://admin.climbinglogbook.com/users")).toBe("admin /users");
    expect(template("https://climbinglogbook.com/-/api/health/ready")).toBe("/-/api/health/ready");
    expect(template("https://climbinglogbook.com/-/launch/iphone.png")).toBe("/-/launch/:file");
  });

  it("never gives back a path it doesn't know", () => {
    for (const path of ["/-/api/public/raven/unknown", "/-/raven", "/raven/unknown"]) {
      expect(template(`https://climbinglogbook.com${path}`)).toBe("other");
      expect(template(`https://admin.climbinglogbook.com${path}`)).toBe("admin other");
    }
  });
});
