// A missing font file fails silently: the page falls back to the device's own font.
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const inStyles = [...readFileSync("styles/tailwind.css", "utf8").matchAll(/url\("(\/-\/fonts\/[^"]+)"\)/g)].map(
  ([, url]) => url,
);

describe("web fonts", () => {
  it("has a file for every font the styles load", () => {
    expect(inStyles).toContain("/-/fonts/AtkinsonHyperlegibleNext-latin.woff2");
    expect(inStyles.filter(url => !existsSync(`static${url}`))).toEqual([]);
  });

  it("preloads only fonts the styles load", () => {
    const pages = ["app-layout", "admin-layout"].map(name => `views/_includes/${name}.njk`);
    for (const page of [
      ...pages,
      ...["index", "login/index", "register/index", "reset-password/index"].map(name => `views/${name}.njk`),
    ]) {
      const preloaded = [...readFileSync(page, "utf8").matchAll(/as="font"[^>]*href="([^"]+)"/g)].map(([, url]) => url);
      expect(preloaded, page).toContain("/-/fonts/AtkinsonHyperlegibleNext-latin.woff2");
      expect(
        preloaded.filter(url => !inStyles.includes(url)),
        page,
      ).toEqual([]);
    }
  });
});
