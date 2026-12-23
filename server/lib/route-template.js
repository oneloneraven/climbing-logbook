import { matchOwnerRoute } from "../../shared/owner-routes.js";

export const PUBLIC_DATA_PATH =
  /^\/-\/api\/public\/([^/]+)\/(entries\/counts|entries|places|locations|map\/counts|performance\/(?:pyramid|injury|strengths|volume|gap|rpe))$/;

const FIXED_PATHS = new Set([
  "/",
  "/-/login",
  "/-/login/",
  "/-/csp-report",
  "/-/api/health",
  "/-/api/health/ready",
  "/-/test/throw",
  "/-/api/test/throw",
  "/-/manifest.json",
  "/-/apple-touch-icon.png",
  "/-/admin-app.js",
]);
const ADMIN_PATHS = /^\/(users|usage|invites|activity|-\/api\/admin\/(users|audit|usage|invites|test\/throw))?$/;

function adminTemplate(pathname) {
  if (ADMIN_PATHS.test(pathname)) return `admin ${pathname}`;
  if (/^\/entries\/[^/]+$/.test(pathname)) return "admin /entries/:id";
  const action = pathname.match(/^\/-\/api\/admin\/(users|entries)\/[^/]+\/([a-z]+)$/);
  if (action) return `admin /-/api/admin/${action[1]}/:id/${action[2]}`;
  return "admin other";
}

// Templates only: a raw path can carry a username, an id or a token.
export function routeTemplate({ hostname, pathname }, resourcePaths) {
  if (hostname.startsWith("admin.")) {
    return adminTemplate(pathname);
  }
  if (resourcePaths.includes(pathname)) return pathname;
  const auth = pathname.match(/^\/-\/api\/auth\/([a-z-]+)(\/.*)?$/);
  if (auth) return `/-/api/auth/${auth[1]}${auth[2] ? "/:param" : ""}`;
  const publicData = pathname.match(PUBLIC_DATA_PATH);
  if (publicData) return `/-/api/public/:username/${publicData[2]}`;
  const owner = matchOwnerRoute(pathname);
  if (owner) return `/:username/${owner.page}`;
  if (hostname.startsWith("my.") && /^\/[^/]+\/?$/.test(pathname)) return "/:username";
  if (FIXED_PATHS.has(pathname)) return pathname;
  if (pathname.startsWith("/-/launch/")) return "/-/launch/:file";
  return "other";
}
