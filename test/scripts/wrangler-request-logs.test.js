import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { unstable_readConfig } from "wrangler";

describe("wrangler.jsonc request logs (#1806)", () => {
  for (const env of [undefined, "production", "beta", "preview", "e2e"]) {
    it(`leave out query strings, which can carry a username, in ${env ?? "local dev"}`, () => {
      const { observability } = unstable_readConfig({ config: join(process.cwd(), "wrangler.jsonc"), env });
      expect(observability?.redact_query_string).toBe(true);
    });
  }
});
