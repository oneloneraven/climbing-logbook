import { spawn } from "node:child_process";

export const BASE_URL = "http://localhost:8787";
// env.e2e names the same database as env.preview, so wrangler calls can target the latter.
export const D1_OPTIONS = { database: "climbing-logbook-preview", env: "preview" };
const START_TIMEOUT_MS = 180000;

async function answers(url) {
  try {
    return (await fetch(url)).ok;
  } catch {
    return false;
  }
}

export async function waitFor(url, timeoutMs, server) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (server && server.exitCode !== null) throw new Error(`The server exited with code ${server.exitCode}`);
    if (await answers(url)) return;
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  throw new Error(`${url} didn't answer within ${timeoutMs / 1000}s`);
}

export const serverAnswers = () => answers(`${BASE_URL}/login/`);
// Any reply at all, healthy or not, means the port is taken.
export const portAnswers = () =>
  fetch(BASE_URL).then(
    () => true,
    () => false,
  );

export function spawnBuiltWorker({ beforeDeployBuild = [] } = {}) {
  const command = [
    "pnpm run html:build",
    "pnpm run tailwind:build",
    ...beforeDeployBuild,
    "pnpm run deploy:build",
    "vite preview --config vite.deploy.config.js",
  ].join(" && ");
  const server = spawn("sh", ["-c", command], {
    stdio: "inherit",
    detached: true,
    env: { ...process.env, CLOUDFLARE_ENV: "e2e" },
  });
  return {
    ready: () => waitFor(`${BASE_URL}/login/`, START_TIMEOUT_MS, server),
    stop() {
      try {
        process.kill(-server.pid);
      } catch {}
    },
  };
}
