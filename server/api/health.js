import { waitUntil } from "cloudflare:workers";
import { d1ErrorCode } from "../lib/d1-error.js";
import { json } from "../lib/json.js";
import { appVersion } from "../lib/log.js";

const READY_CACHE_MS = 15_000;
const D1_TIMEOUT_MS = 2_000;
// waitUntil allows about 30 seconds after the response, and a query it cuts off would log nothing.
const LATE_ANSWER_MS = 25_000;
const TIMED_OUT = Symbol("timed out");
const NO_STORE = { "Cache-Control": "no-store" };

// One D1 read per isolate per window, shared by every check that arrives meanwhile, so a flood can't become a flood of queries.
let lastReady = { at: 0, ok: Promise.resolve(false) };

export function resetReadinessCache() {
  lastReady = { at: 0, ok: Promise.resolve(false) };
}

export function handleLiveness(env) {
  return json({ ok: true, version: appVersion(env) }, 200, NO_STORE);
}

async function within(ms, promise) {
  let timer;
  const timeout = new Promise(resolve => {
    timer = setTimeout(() => resolve(TIMED_OUT), ms);
  });
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

async function logLateAnswer(query, started, log) {
  const late = fields => log.warn("health.ready.late", { durationMs: Date.now() - started, ...fields });
  try {
    const result = await within(LATE_ANSWER_MS, query);
    if (result === TIMED_OUT) late({ code: "no-answer" });
    else late({ code: "answered", count: result.meta.total_attempts });
  } catch (error) {
    late({ code: "failed", reason: d1ErrorCode(error), error });
  }
}

async function d1Answers(env, log) {
  const started = Date.now();
  try {
    const query = env.LOGBOOK_DB.prepare("SELECT 1").run();
    if ((await within(D1_TIMEOUT_MS, query)) !== TIMED_OUT) return true;
    log.warn("health.ready.failed", { code: "d1", reason: "timeout" });
    waitUntil(logLateAnswer(query, started, log));
  } catch (error) {
    log.warn("health.ready.failed", { code: "d1", reason: d1ErrorCode(error), error });
  }
  return false;
}

export async function handleReadiness(env, log) {
  const now = Date.now();
  if (now - lastReady.at >= READY_CACHE_MS) lastReady = { at: now, ok: d1Answers(env, log) };
  if (await lastReady.ok) return json({ ok: true, version: appVersion(env) }, 200, NO_STORE);
  return json({ ok: false, check: "d1" }, 503, NO_STORE);
}
