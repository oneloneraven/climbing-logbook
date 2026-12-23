import { recordRequest } from "./metrics.js";

// An allowlist, not a denylist: a field nobody has checked against docs/privacy.md never reaches the logs.
const ALLOWED_FIELDS = new Set([
  "event",
  "level",
  "version",
  "environment",
  "ray",
  "method",
  "country",
  "route",
  "status",
  "durationMs",
  "ref",
  "error",
  // Climbing Logbook's own: fixed codes and counts, and where the browser blocked something.
  "code",
  "reason",
  "count",
  "directive",
  "blocked",
  "page",
  "source",
]);

const SINKS = /** @type {const} */ ({ info: "log", warn: "warn", error: "error" });

/**
 * @typedef {{ APP_ENV?: string, CF_VERSION_METADATA?: { id?: string, tag?: string }, REQUESTS?: import("./metrics.js").AnalyticsEngineDataset }} LogEnv
 * @typedef {(event: string, fields?: Record<string, unknown>) => void} LogMethod
 * @typedef {{ info: LogMethod, warn: LogMethod, error: LogMethod }} Logger
 */

/**
 * An error's class and stack frames, without its message: a message can carry whatever the code was handling.
 * @param {unknown} error
 */
export function describeError(error) {
  if (!(error instanceof Error)) return { name: "NonError" };
  const frames = (error.stack ?? "").split("\n").filter(line => /^\s+at /.test(line));
  return { name: error.name, stack: [error.name, ...frames].join("\n") };
}

/**
 * @param {Record<string, unknown>} fields
 * @returns {Record<string, unknown>}
 */
export function allowed(fields) {
  return Object.fromEntries(
    Object.entries(fields)
      .filter(([key, value]) => ALLOWED_FIELDS.has(key) && value !== undefined)
      .map(([key, value]) => [key, key === "error" ? describeError(value) : value]),
  );
}

/** @param {LogEnv} env */
export function appVersion(env) {
  return env.CF_VERSION_METADATA?.tag || env.CF_VERSION_METADATA?.id || "dev";
}

/**
 * One JSON line per event, tagged with the release and environment, and with the request's ray id, method and
 * country when there is a request.
 * @param {{ env: LogEnv, request?: Request, route?: string }} options
 * @returns {Logger}
 */
export function createLogger({ env, request, route }) {
  const base = {
    version: appVersion(env),
    environment: env.APP_ENV,
    ray: request?.headers.get("cf-ray") ?? undefined,
    method: request?.method,
    country: /** @type {{ cf?: { country?: string } } | undefined} */ (request)?.cf?.country,
    route,
  };
  /** @param {keyof typeof SINKS} level @returns {LogMethod} */
  const emit =
    level =>
    (event, fields = {}) =>
      console[SINKS[level]](JSON.stringify(allowed({ ...base, ...fields, event, level })));
  return { info: emit("info"), warn: emit("warn"), error: emit("error") };
}

/**
 * Logs and measures every request with its route template, status and duration, and answers an uncaught error with a reference
 * id that finds its log line, so nobody has to log who the person was.
 * @template {LogEnv} Env
 * @template Ctx
 * @param {(request: Request, env: Env, ctx: Ctx, log: Logger, noteCaller: (caller: Promise<import("./metrics.js").Caller>) => void) => Promise<Response>} handler `noteCaller` takes a lookup that the response doesn't wait for
 * @param {(url: URL, env: Env) => string} routeOf a route template such as `/items/:id`, never the raw path
 * @param {(url: URL, ref: string, env: Env) => Response} onError
 * @returns {(request: Request, env: Env, ctx?: Ctx) => Promise<Response>}
 */
export function withErrorBoundary(handler, routeOf, onError) {
  return async (request, env, ctx) => {
    const started = Date.now();
    const url = new URL(request.url);
    const route = routeOf(url, env);
    const log = createLogger({ env, request, route });
    /** @type {Promise<import("./metrics.js").Caller> | undefined} */
    let caller;
    /** @param {number} status */
    const measure = status => {
      const metric = {
        route,
        method: request.method,
        environment: env.APP_ENV ?? "unknown",
        version: appVersion(env),
        status,
        durationMs: Date.now() - started,
      };
      if (caller) {
        const written = caller
          .catch(() => /** @type {const} */ (""))
          .then(who => recordRequest(env, { ...metric, caller: who }));
        /** @type {{ waitUntil?: (promise: Promise<unknown>) => void } | undefined} */ (ctx)?.waitUntil?.(written);
      } else {
        recordRequest(env, metric);
      }
      return metric.durationMs;
    };
    /** @param {Promise<import("./metrics.js").Caller>} lookup */
    const noteCaller = lookup => {
      caller = lookup;
      lookup.catch(() => {});
    };
    try {
      const response = await handler(request, env, /** @type {Ctx} */ (ctx), log, noteCaller);
      log.info("request", { status: response.status, durationMs: measure(response.status) });
      return response;
    } catch (error) {
      const ref = request.headers.get("cf-ray") ?? crypto.randomUUID();
      log.error("request", { status: 500, durationMs: measure(500), ref, error });
      return onError(url, ref, env);
    }
  };
}
