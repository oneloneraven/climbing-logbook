import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { unstable_readConfig } from "wrangler";

describe("wrangler.jsonc request logs (#1806)", () => {
  const read = env => unstable_readConfig({ config: join(process.cwd(), "wrangler.jsonc"), env });

  for (const env of [undefined, "production", "beta", "preview", "e2e"]) {
    it(`leave out query strings, which can carry a username, in ${env ?? "local dev"}`, () => {
      expect(read(env).observability?.redact_query_string).toBe(true);
    });
  }

  it("leave them out of each PR's preview too, which inherits nothing", () => {
    const { previews, observability } = read("preview");
    expect(previews?.observability).toEqual(observability);
  });
});
