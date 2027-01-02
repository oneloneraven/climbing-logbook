import { SevereServiceError } from "webdriverio";
import globalSetup from "./e2e/global-setup.js";
import { CLASSIC_SPEC_NAMES, SHARED_SPEC_NAMES } from "./e2e/shared-specs.js";
import { pinned, resolveBrowsersOnce, selectedBrowsers } from "./e2e/wdio-browsers.js";
import { steadyCommands } from "./e2e/wdio-hooks.js";
import { BASE_URL, serverAnswers, spawnBuiltWorker } from "./scripts/lib/built-worker.mjs";

let worker;

const specPath = name => `./e2e/${name}.e2e.js`;
const sharedSpecs = SHARED_SPEC_NAMES.map(specPath);
const classicSpecs = CLASSIC_SPEC_NAMES.map(specPath);
const shared = process.env.E2E_PROJECT === "shared";
const classic = process.env.E2E_PROJECT === "classic";
const only = process.env.E2E_SPECS?.split(",").map(specPath);

const selected = selectedBrowsers();
const resolved = await resolveBrowsersOnce(selected);

export const config = {
  runner: "local",
  specs: only ?? (shared ? sharedSpecs : classic ? classicSpecs : ["./e2e/**/*.e2e.js"]),
  exclude: shared || classic ? [] : [...sharedSpecs, ...classicSpecs],
  maxInstances: shared || selected.includes("safari") ? 1 : Number(process.env.E2E_WORKERS ?? 4),
  capabilities: selected.map(name => pinned(name, resolved)),
  baseUrl: BASE_URL,
  logLevel: "warn",
  // Firefox in CI needs longer than the 5s default.
  waitforTimeout: 10000,
  framework: "mocha",
  reporters: ["spec"],
  mochaOpts: {
    timeout: 60000,
    require: ["./e2e/wdio-hooks.js", "./e2e/wdio-matchers.js"],
    // WebDriver Classic commands, such as the virtual authenticator, only work outside parallel mode.
    ...(!classic && { parallelMode: "userContexts" }),
    maxParallelContexts: shared ? 1 : Number(process.env.E2E_CONTEXTS ?? 1),
  },
  async onPrepare() {
    if (await serverAnswers()) {
      if (process.env.CI) throw new SevereServiceError(`Something is already serving ${BASE_URL}; stop it first`);
    } else {
      worker = spawnBuiltWorker({ beforeDeployBuild: ["pnpm run e2e:build-fixtures"] });
      try {
        await worker.ready();
      } catch (error) {
        worker.stop();
        throw new SevereServiceError(error.message);
      }
    }
    await globalSetup(undefined, { browsers: selected.length });
  },
  before: steadyCommands,
  onComplete() {
    worker?.stop();
  },
};
