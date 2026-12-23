import { describe, expect, it } from "vitest";
import { withBeacon } from "../server/lib/web-analytics.js";

const TOKEN = "0123456789abcdef0123456789abcdef";
const PAGE = "<html><body><main>Log</main></body></html>";

const page = (headers = {}) =>
  new Response(PAGE, { headers: { "Content-Type": "text/html; charset=utf-8", ETag: '"abc"', ...headers } });
const visit = (headers = {}) => new Request("https://climbinglogbook.com/help/", { headers });

describe("the visit-statistics beacon (#1784)", () => {
  it("is added at the end of the page, which then varies by the opt-out signals and drops the asset's ETag", async () => {
    const res = withBeacon(visit(), { WEB_ANALYTICS_TOKEN: TOKEN }, page());
    expect(await res.text()).toBe(
      `<html><body><main>Log</main><script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='{"token":"${TOKEN}"}'></script></body></html>`,
    );
    expect(res.headers.get("Vary")).toBe("Sec-GPC, DNT");
    expect(res.headers.get("ETag")).toBeNull();
  });

  it("keeps a Vary the page already had", () => {
    const res = withBeacon(visit(), { WEB_ANALYTICS_TOKEN: TOKEN }, page({ Vary: "Accept-Encoding" }));
    expect(res.headers.get("Vary")).toBe("Accept-Encoding, Sec-GPC, DNT");
  });

  for (const [signal, header] of [
    ["Global Privacy Control", { "Sec-GPC": "1" }],
    ["Do Not Track", { DNT: "1" }],
  ]) {
    it(`is left out when the browser sends ${signal}`, async () => {
      const res = withBeacon(visit(header), { WEB_ANALYTICS_TOKEN: TOKEN }, page());
      expect(await res.text()).toBe(PAGE);
      expect(res.headers.get("Vary")).toBe("Sec-GPC, DNT");
      expect(res.headers.get("ETag")).toBe('"abc"');
    });
  }

  it("still counts a browser that sends the signals switched off", async () => {
    const res = withBeacon(visit({ "Sec-GPC": "0", DNT: "0" }), { WEB_ANALYTICS_TOKEN: TOKEN }, page());
    expect(await res.text()).toContain("beacon.min.js");
  });

  it("is left out where no valid token is set, as on previews and in tests", async () => {
    for (const env of [{}, { WEB_ANALYTICS_TOKEN: "not-a-token" }]) {
      const res = withBeacon(visit(), env, page());
      expect(await res.text()).toBe(PAGE);
      expect(res.headers.get("Vary")).toBe("Sec-GPC, DNT");
    }
  });

  it("is left out of an owner's own pages, the admin host, the reset page and any address with a query string, and stays on public profiles", async () => {
    const env = { WEB_ANALYTICS_TOKEN: TOKEN };
    const beaconOn = async url => (await withBeacon(new Request(url), env, page()).text()).includes("beacon.min.js");
    expect(await beaconOn("https://my.climbinglogbook.com/climber/log")).toBe(false);
    expect(await beaconOn("https://beta.climbinglogbook.com/climber/account/health/")).toBe(false);
    expect(await beaconOn("https://admin.climbinglogbook.com/users")).toBe(false);
    expect(await beaconOn("https://climbinglogbook.com/reset-password/")).toBe(false);
    expect(await beaconOn("https://my.climbinglogbook.com/-/login/?returnTo=%2Fclimber%2Flog")).toBe(false);
    expect(await beaconOn("https://my.climbinglogbook.com/climber")).toBe(true);
    expect(await beaconOn("https://climbinglogbook.com/")).toBe(true);
  });

  it("is left out when the visitor came from a page whose address the beacon mustn't report as the referrer", async () => {
    const env = { WEB_ANALYTICS_TOKEN: TOKEN };
    const from = async referrer =>
      (await withBeacon(visit({ Referer: referrer }), env, page()).text()).includes("beacon.min.js");
    expect(await from("https://my.climbinglogbook.com/climber/log")).toBe(false);
    expect(await from("https://climbinglogbook.com/login/?returnTo=%2Fclimber%2Flog")).toBe(false);
    expect(await from("https://admin.climbinglogbook.com/users")).toBe(false);
    expect(await from("https://climbinglogbook.com/help/")).toBe(true);
    expect(await from("https://my.climbinglogbook.com/")).toBe(true);
    expect(await from("not a url")).toBe(true);
  });

  it("leaves anything that isn't a successful page alone", () => {
    const env = { WEB_ANALYTICS_TOKEN: TOKEN };
    const json = Response.json({ ok: true });
    const notModified = new Response(null, { status: 304, headers: { "Content-Type": "text/html", ETag: '"abc"' } });
    const missing = new Response(PAGE, { status: 404, headers: { "Content-Type": "text/html" } });
    for (const res of [json, notModified, missing]) expect(withBeacon(visit(), env, res)).toBe(res);
  });
});
