// Captures each screen in screens.js, light and dark, from the built Worker running locally: docs/scripts.md.
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { authSecret, seedUsers } from "../../e2e/seed-users.js";
import { OWNED_ORIGIN, ownedRouteUrl } from "../../e2e/owned-route-url.js";
import { buildRow } from "../../server/api/entries.js";
import { hardestBetaMovements, movementRow } from "../../server/lib/hardest-beta.js";
import { D1_OPTIONS, portAnswers, spawnBuiltWorker } from "../../scripts/lib/built-worker.mjs";
import {
  applyMigrations,
  d1ExecuteBatch,
  DEV_USER,
  parseSetCookie,
  resetDatabase,
} from "../../scripts/lib/dev-session.mjs";
import { headlessChrome } from "../../scripts/lib/headless-chrome.mjs";
import { CLIMBER, CLIMBS, LOCATIONS, PLACES } from "./logbook.js";
import { SCREENS } from "./screens.js";

const OUTPUT_DIR = "output/brand/screens";
const VIEWPORT = { width: 390, height: 844, devicePixelRatio: 2 };
const NOW = Date.parse("2026-11-30T12:00:00Z");
const THEMES = [
  { theme: "light", suffix: "" },
  { theme: "dark", suffix: "-dark" },
];

const sql = value =>
  value === null ? "NULL" : typeof value === "number" ? value : `'${String(value).replace(/'/g, "''")}'`;

const insert = (table, row) =>
  `INSERT INTO ${table} (${Object.keys(row).join(", ")}) VALUES (${Object.values(row).map(sql).join(", ")});`;

// Rows sync in creation order, so each one needs its own time.
function timestamps(createdAt) {
  return { created_at: createdAt, updated_at: createdAt, sync_cursor: Date.parse(`${createdAt.replace(" ", "T")}Z`) };
}

function climberSql(userId) {
  return [
    `UPDATE settings SET athlete_mode = 1 WHERE user_id = ${sql(userId)};`,
    ...LOCATIONS.map(({ id, name, country, createdAt }) =>
      insert("locations", { id, user_id: userId, name, country, ...timestamps(createdAt) }),
    ),
    ...PLACES.map(({ id, locationId, area, createdAt }) =>
      insert("places", { id, user_id: userId, location_id: locationId, area, ...timestamps(createdAt) }),
    ),
    ...CLIMBS.flatMap(climb => [
      insert("entries", { ...buildRow(climb, climb.id, userId), ...timestamps(climb.createdAt) }),
      ...hardestBetaMovements(climb.hardestBeta).map((movement, i) =>
        insert("entry_movements", {
          ...movementRow(movement, `${climb.id}-movement-${i}`, climb.id),
          created_at: climb.createdAt,
        }),
      ),
    ]),
  ].join("\n");
}

async function seedClimber() {
  applyMigrations(D1_OPTIONS);
  resetDatabase(D1_OPTIONS);
  const [setCookie] = await seedUsers([{ ...CLIMBER, password: DEV_USER.password }], {
    ...D1_OPTIONS,
    secret: authSecret(),
  });
  const session = parseSetCookie(setCookie, OWNED_ORIGIN);
  const res = await fetch(`${OWNED_ORIGIN}/-/api/auth/get-session`, {
    headers: { cookie: `${session.name}=${session.value}` },
  });
  const userId = (await res.json())?.user?.id;
  if (!userId) throw new Error("The seeded climber's session isn't accepted");
  d1ExecuteBatch(climberSql(userId), D1_OPTIONS);
  return session;
}

// Runs in the page before its own scripts: pins only Date, so timers keep working, and sets the theme.
function preparePage(now, theme) {
  const RealDate = Date;
  globalThis.Date = new Proxy(RealDate, {
    construct: (target, args, newTarget) => Reflect.construct(target, args.length ? args : [now], newTarget),
    apply: () => new RealDate(now).toString(),
    get: (target, key) => (key === "now" ? () => now : Reflect.get(target, key)),
  });
  try {
    localStorage.setItem("logbook_theme", theme);
  } catch {}
}

// Runs in the page. An `error` can't recover; `waiting` names what hasn't happened yet.
function pageState(path, ready) {
  const shown = selector => document.querySelector(selector)?.checkVisibility() === true;
  const errors = {
    "the logbook failed to load": "climbing-entries-table[load-failed]",
    "the page needs a connection": "#performance-offline",
    "the page isn't available offline": "#not-available-offline",
  };
  for (const [error, selector] of Object.entries(errors)) if (shown(selector)) return { error };
  const syncState = document.querySelector("#header-menu-btn")?.getAttribute("data-sync-state");
  const waiting = [
    location.pathname !== path && `the address is ${location.pathname}, not ${path}`,
    !navigator.onLine && "the browser is offline",
    syncState && `the header sync state is ${syncState}`,
    !document.querySelector("climbing-tab-bar[ready]") && "the tab bar isn't ready",
    !shown(ready) && `${ready} isn't shown`,
    shown("[data-loading]") && "something is still loading",
    [...document.fonts].some(font => font.status === "loading") && "a font is still loading",
    [...document.fonts].some(font => font.status === "error") && "a font failed to load",
    ![...document.images].every(image => image.complete) && "an image is still loading",
  ].filter(Boolean);
  return { waiting: waiting.join("; ") };
}

async function settle(browser, path, ready) {
  let state;
  try {
    await browser.waitUntil(
      async () => {
        state = await browser.execute(pageState, path, ready);
        return Boolean(state.error) || state.waiting === "";
      },
      { timeout: 30000, interval: 100 },
    );
  } catch (error) {
    throw new Error(state?.waiting ? `Timed out: ${state.waiting}` : error.message);
  }
  if (state.error) throw new Error(state.error);
  await browser.execute(async () => {
    await document.fonts.ready;
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
}

// Clicked and scrolled from the page, so no pointer is left hovering over what was clicked.
function frame({ openSections = 0, scrollTo, headroom = 0 }) {
  for (let i = 0; i < openSections; i++) {
    document.querySelectorAll("climbing-entries-table .place-header")[i]?.click();
  }
  document.activeElement?.blur();
  const top = scrollTo ? document.querySelector(scrollTo).getBoundingClientRect().top + window.scrollY - headroom : 0;
  window.scrollTo({ top, behavior: "instant" });
}

function png(base64) {
  const data = Buffer.from(base64, "base64");
  const [width, height] = [data.readUInt32BE(16), data.readUInt32BE(20)];
  const { width: w, height: h, devicePixelRatio: ratio } = VIEWPORT;
  if (width !== w * ratio || height !== h * ratio)
    throw new Error(`The capture is ${width}x${height}, not ${w * ratio}x${h * ratio}`);
  return data;
}

async function capture(browser, screen, file) {
  const url = ownedRouteUrl(CLIMBER.username, `/${screen.path}`);
  await browser.url(url);
  const { pathname } = new URL(url);
  await settle(browser, pathname, screen.ready);
  await browser.execute(frame, screen.framing);
  await settle(browser, pathname, screen.shows);
  // Not takeScreenshot, which ignores the device pixel ratio.
  const { data } = await browser.browsingContextCaptureScreenshot({ context: await browser.getWindowHandle() });
  writeFileSync(file, png(data));
}

// A new browser, so a new profile, which has to sync the logbook before its pages show it.
async function openLogbook(theme, session) {
  const browser = await headlessChrome({ args: ["--no-sandbox", "--force-prefers-reduced-motion"] });
  try {
    await browser.setViewport(VIEWPORT);
    await browser.addInitScript(preparePage, NOW, theme);
    await browser.storageSetCookie({
      cookie: {
        name: session.name,
        value: { type: "string", value: session.value },
        domain: session.domain,
        path: session.path,
        httpOnly: session.httpOnly,
        sameSite: "lax",
      },
    });
    const log = `/${CLIMBER.username}/log`;
    await browser.url(ownedRouteUrl(CLIMBER.username, `/sync?returnTo=${encodeURIComponent(log)}`));
    await settle(browser, log, "climbing-entries-table .place-header");
    return browser;
  } catch (error) {
    await browser.deleteSession();
    throw new Error(`The ${theme} logbook didn't sync: ${error.message}`);
  }
}

async function captureAll(session) {
  const failures = [];
  for (const { theme, suffix } of THEMES) {
    const browser = await openLogbook(theme, session);
    try {
      for (const screen of SCREENS) {
        const file = `${OUTPUT_DIR}/${screen.name}${suffix}.png`;
        try {
          await capture(browser, screen, file);
          console.log(`Captured ${file}`);
        } catch (error) {
          failures.push(`${file}: ${error.message}`);
        }
      }
    } finally {
      await browser.deleteSession();
    }
  }
  if (failures.length) throw new Error(`Screens not captured:\n${failures.join("\n")}`);
}

if (await portAnswers()) throw new Error("Something is already serving port 8787; stop it first");
rmSync(OUTPUT_DIR, { recursive: true, force: true });
mkdirSync(OUTPUT_DIR, { recursive: true });

const worker = spawnBuiltWorker();
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) {
  process.once(signal, () => {
    worker.stop();
    process.exit(1);
  });
}
try {
  await worker.ready();
  await captureAll(await seedClimber());
} finally {
  worker.stop();
}
