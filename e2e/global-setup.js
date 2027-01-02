import { mkdirSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { dirname } from "node:path";
import { BASE_URL, D1_OPTIONS, waitFor } from "../scripts/lib/built-worker.mjs";
import { applyMigrations, DEV_USER, resetDatabase, parseSetCookie } from "../scripts/lib/dev-session.mjs";
import { seedLogbookData } from "../scripts/lib/seed-data.mjs";
import { authSecret, seedUsers } from "./seed-users.js";
import { NEW_OWNER_POOL_SIZE, newOwnerPoolUser, OWNER_POOL_SIZE, ownerPoolUser, resetOwnerPool } from "./owner.js";

export const STORAGE_STATE_PATH = "e2e/.auth/dev-session.json";

// Reset every run: seeding only adds missing rows, so a drifted setting would persist.

// The pools are per browser: one run of WebdriverIO can run every spec in several.
export default async function globalSetup(_config, options) {
  const browsers = options?.browsers ?? 1;
  await waitFor(`${BASE_URL}/-/api/auth/get-session`, 60_000);

  applyMigrations(D1_OPTIONS);
  resetDatabase(D1_OPTIONS);
  execFileSync("node", ["scripts/seed-demo-accounts.mjs", "--env", "preview"], { stdio: "inherit" });

  const owners = Array.from({ length: OWNER_POOL_SIZE * browsers }, (_, i) => ownerPoolUser(i));
  const newOwners = Array.from({ length: NEW_OWNER_POOL_SIZE * browsers }, (_, i) => ({
    ...newOwnerPoolUser(i),
    onboarded: false,
  }));
  const [devCookie, ...cookies] = await seedUsers([DEV_USER, ...owners, ...newOwners], {
    ...D1_OPTIONS,
    secret: authSecret(),
  });

  mkdirSync(dirname(STORAGE_STATE_PATH), { recursive: true });
  writeFileSync(STORAGE_STATE_PATH, JSON.stringify({ cookies: [parseSetCookie(devCookie, BASE_URL)], origins: [] }));

  if ((await seedLogbookData(BASE_URL, devCookie.split(";")[0])) > 0) throw new Error("Seeding the dev user failed");

  const pool = (users, userCookies) =>
    users.map((owner, i) => ({ username: owner.username, cookie: parseSetCookie(userCookies[i], BASE_URL) }));
  resetOwnerPool(pool(owners, cookies.slice(0, owners.length)), pool(newOwners, cookies.slice(owners.length)));
}
