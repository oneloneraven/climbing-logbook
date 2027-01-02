const CODES = [
  ["Internal error in D1 DB storage", "storage-reset"],
  ["Internal error while starting up D1 DB storage", "startup-reset"],
  ["D1 DB storage operation exceeded timeout", "storage-timeout"],
  ["D1 DB reset because its code was updated", "code-updated"],
  ["Cannot resolve D1 DB", "unreachable"],
  ["Network connection lost", "connection-lost"],
  ["Requests queued for too long", "queued-too-long"],
  ["Too many requests queued", "queue-full"],
  ["Too many resources consumed", "over-resources"],
  ["exceeded its memory limit", "over-memory"],
  ["exceeded its CPU time limit", "over-cpu"],
];

/**
 * A fixed code for D1's documented errors (https://developers.cloudflare.com/d1/observability/debug-d1/), safe to log where the message isn't.
 * @param {unknown} error
 */
export function d1ErrorCode(error) {
  const message = error instanceof Error ? error.message : "";
  return CODES.find(([text]) => message.includes(text))?.[1] ?? "other";
}
