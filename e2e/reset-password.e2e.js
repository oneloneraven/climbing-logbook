import { $, browser, expect } from "@wdio/globals";
import { d1Execute } from "../scripts/lib/dev-session.mjs";
import { claimOwner } from "./wdio-owner.js";

const D1 = { database: "climbing-logbook-preview", env: "preview" };

describe("reset password", () => {
  it("shows the expired/invalid state when there's no token in the URL", async () => {
    await browser.url("/reset-password/");

    await expect($("#reset-form")).not.toBeDisplayed();
    await expect($("#reset-invalid")).toBeDisplayed();
  });

  it("keeps the form when the skip link is used, and shows the expired state when the token is refused", async () => {
    await browser.url("/reset-password/#token=not-a-real-token");

    await expect($("#reset-form")).toBeDisplayed();
    await browser.execute(() => document.querySelector('a[href="#main"]').click());
    await browser.waitUntil(() => browser.execute(() => location.hash === "#main"));
    await $("#password").setValue("a-brand-new-password");
    await $("#reset-submit-btn").click();

    await expect($("#reset-invalid")).toBeDisplayed();
    await expect($("#reset-form")).not.toBeDisplayed();
  });

  it("sets a new password from an emailed link, without sending the token in any address", async () => {
    const owner = await claimOwner();
    await browser.url(owner.url("/account"));
    const { user } = await browser.execute(() => fetch("/-/api/auth/get-session").then(r => r.json()));
    const token = crypto.randomUUID().replaceAll("-", "").slice(0, 24);
    const now = new Date();
    d1Execute(
      `INSERT INTO verification (id, identifier, value, expiresAt, createdAt, updatedAt) VALUES ('${crypto.randomUUID()}', 'reset-password:${token}', '${user.id}', '${new Date(now.getTime() + 3_600_000).toISOString()}', '${now.toISOString()}', '${now.toISOString()}')`,
      D1,
    );

    await browser.url(`/reset-password/#token=${token}`);
    await $("#password").setValue("a-brand-new-password");
    await $("#reset-submit-btn").click();
    await expect($("#reset-success")).toBeDisplayed();

    const requested = await browser.execute(() =>
      performance
        .getEntries()
        .filter(({ entryType }) => entryType === "resource")
        .map(({ name }) => name),
    );
    expect(requested.length).toBeGreaterThan(0);
    expect(requested.filter(address => address.includes(token))).toEqual([]);
  });
});
