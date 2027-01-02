import { mkdirSync, writeFileSync } from "node:fs";
import { browser } from "@wdio/globals";
import {
  afterThisTest,
  cleanUpThisTest,
  currentContext,
  startInFreshWindow,
  waitUntilActionable,
} from "./wdio-browser.js";
import { signInDevUser } from "./wdio-owner.js";

const PAGE_REPLACED =
  /navigation canceled by concurrent navigation|Inspected target navigated or closed|Cannot find context with specified id|does not belong to the document|belongs to different document|in a document other than the one/;

// A mocha timeout doesn't say where a test stuck, so a failed test prints the last commands it sent.
const recentCommands = [];
function remember(line) {
  recentCommands.push(`${new Date().toISOString()} ${line}`);
  if (recentCommands.length > 30) recentCommands.shift();
}

// A command log can't show why a page never loaded (#1662), so a test can also keep its tab's page events.
const pageEvents = new Map();
const PAGE_EVENTS = [
  "browsingContext.navigationStarted",
  "browsingContext.navigationCommitted",
  "browsingContext.navigationFailed",
  "browsingContext.domContentLoaded",
  "browsingContext.load",
  "network.beforeRequestSent",
  "network.responseCompleted",
  "network.fetchError",
  "log.entryAdded",
];
export async function recordPageEvents() {
  const context = currentContext();
  const seen = [];
  pageEvents.set(context, seen);
  afterThisTest(() => pageEvents.delete(context));
  await browser.sessionSubscribe({ events: PAGE_EVENTS, contexts: [context] });
  for (const event of PAGE_EVENTS) {
    const listener = params => {
      if ((params.context ?? params.source?.context) !== context) return;
      const { navigation, url, request, response, errorText, text } = params;
      // Query strings can carry tokens, which shouldn't reach CI logs.
      const path = (url ?? request?.url)?.split("?")[0];
      const detail = { navigation, url: path, status: response?.status, errorText, text };
      seen.push(`${new Date().toISOString()} ${event} ${JSON.stringify(detail).slice(0, 300)}`);
    };
    browser.on(event, listener);
    afterThisTest(() => browser.off(event, listener));
  }
}

// Commands ride out the page's own redirects and reloads, which WebDriver BiDi reports as errors.
export function steadyCommands() {
  // Cookies and mocked session responses carry session tokens, which shouldn't reach CI logs.
  const secret = command => command.startsWith("storage") || command === "networkProvideResponse";
  const shown = (command, value) => (secret(command) ? "" : JSON.stringify(value ?? "").slice(0, 300));
  browser.on("command", ({ command, body }) => remember(`> ${command} ${shown(command, body)}`));
  browser.on("result", ({ command, result }) => remember(`< ${command} ${shown(command, result)}`));
  browser.overwriteCommand(
    "click",
    async function (click, options) {
      if (options) return click(options);
      const current = await waitUntilActionable(this);
      return current.elementId === this.elementId ? click() : current.click({ button: "left" });
    },
    { attachToElement: true },
  );
  // Firefox only turns keys like Enter into clicks in a focused window, and the next test's window takes focus.
  browser.overwriteCommand("keys", async (keys, value) => {
    await browser.browsingContextActivate({ context: currentContext() });
    return keys(value);
  });
  browser.overwriteCommand("url", async (url, path, options) => {
    try {
      return await url(path, options);
    } catch (error) {
      if (!PAGE_REPLACED.test(error.message)) throw error;
      await browser.waitUntil(() => browser.execute(() => document.readyState === "complete"));
    }
  });
  // Firefox checks every element under the start nodes, forcing a repaint for each hidden one.
  for (const command of ["$", "$$"]) {
    browser.overwriteCommand(command, (find, selector, ...rest) => {
      if (typeof selector === "string" && selector.startsWith("role/"))
        throw new Error(`Look up ${selector} inside the region it's in, not the whole page`);
      return find(selector, ...rest);
    });
  }
  browser.overwriteCommand("browsingContextLocateNodes", async (locateNodes, params) => {
    for (let attempt = 1; ; attempt++) {
      try {
        return await locateNodes(params);
      } catch (error) {
        if (attempt === 10 || !PAGE_REPLACED.test(error.message)) throw error;
        await new Promise(resolve => setTimeout(resolve, 100));
      }
    }
  });
}

export async function screenshotFailure(test) {
  if (test?.state !== "failed") return;
  const name = `${test.parent?.title} ${test.title} ${browser.capabilities.browserName} ${Date.now()}`.replace(
    /[^a-z0-9]+/gi,
    "-",
  );
  try {
    const { data } = await Promise.race([
      browser.browsingContextCaptureScreenshot({ context: currentContext() }),
      new Promise((_, reject) => setTimeout(() => reject(new Error("the page didn't paint within 5s")), 5000)),
    ]);
    mkdirSync("test-results/wdio", { recursive: true });
    writeFileSync(`test-results/wdio/${name.slice(0, 150)}.png`, Buffer.from(data, "base64"));
  } catch (error) {
    console.warn(`No screenshot of the failure: ${error.message}`);
  }
}

// A desktop viewport, and the shared specs run as the seeded dev user.
export const mochaHooks = {
  async beforeEach() {
    recentCommands.length = 0;
    if (process.env.E2E_PROJECT === "classic") await startInFreshWindow();
    await browser.setViewport({ width: 1280, height: 720 });
    if (process.env.E2E_PROJECT === "shared") await signInDevUser();
  },
  async afterEach() {
    const test = this.currentTest ?? this.test;
    if (test?.state === "failed") console.log(`Last commands before the failure:\n${recentCommands.join("\n")}`);
    const events = pageEvents.get(currentContext());
    if (test?.state === "failed" && events) console.log(`Page events in this test:\n${events.join("\n")}`);
    await screenshotFailure(test);
    await cleanUpThisTest();
  },
};
