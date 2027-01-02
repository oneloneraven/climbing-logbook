import { describe, expect, it } from "vitest";
import { d1ErrorCode } from "../server/lib/d1-error.js";

describe("d1ErrorCode (#1814)", () => {
  it.each([
    ["Internal error in D1 DB storage caused object to be reset.", "storage-reset"],
    ["Internal error while starting up D1 DB storage caused object to be reset.", "startup-reset"],
    ["D1 DB storage operation exceeded timeout which caused object to be reset.", "storage-timeout"],
    ["D1 DB reset because its code was updated.", "code-updated"],
    ["Cannot resolve D1 DB due to transient issue on remote node.", "unreachable"],
    ["Network connection lost.", "connection-lost"],
    ["D1 DB is overloaded. Requests queued for too long.", "queued-too-long"],
    ["D1 DB is overloaded. Too many requests queued.", "queue-full"],
    ["D1 DB is overloaded. Too many resources consumed within a 10 second window", "over-resources"],
    ["D1 DB's isolate exceeded its memory limit and was reset.", "over-memory"],
    ["D1 DB exceeded its CPU time limit and was reset.", "over-cpu"],
  ])("names %s", (message, code) => {
    expect(d1ErrorCode(new Error(`D1_ERROR: ${message}`))).toBe(code);
  });

  it("gives anything else one code, so no message reaches a log", () => {
    expect(d1ErrorCode(new Error("D1_ERROR: no such column: someone@example.com"))).toBe("other");
    expect(d1ErrorCode("not an error")).toBe("other");
  });
});
