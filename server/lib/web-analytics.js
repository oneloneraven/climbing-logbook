import { matchOwnerRoute } from "../../shared/owner-routes.js";
import { isAdminHost } from "../api/admin.js";

const TOKEN = /^[0-9a-f]{32}$/;

const RESET_PAGE = /^\/reset-password(\/|$)/;

const optedOut = request => request.headers.get("Sec-GPC") === "1" || request.headers.get("DNT") === "1";

// The beacon reports the address and the referrer: an owner's pages name them, query strings can carry a username, and the reset page's holds a token.
const revealing = ({ hostname, pathname, search }) =>
  Boolean(search) || isAdminHost(hostname) || RESET_PAGE.test(pathname) || Boolean(matchOwnerRoute(pathname));

function counted(request) {
  const referrer = URL.parse(request.headers.get("Referer") ?? "");
  return !revealing(new URL(request.url)) && !(referrer && revealing(referrer));
}

// Added here, not by the platform's automatic injection, so browsers that ask not to be tracked aren't counted (#1784).
export function withBeacon(request, env, response) {
  if (response.status !== 200 || !response.headers.get("Content-Type")?.includes("text/html")) return response;
  const varied = new Response(response.body, response);
  varied.headers.append("Vary", "Sec-GPC, DNT");
  const token = env.WEB_ANALYTICS_TOKEN;
  if (!TOKEN.test(token ?? "") || optedOut(request) || !counted(request)) return varied;
  varied.headers.delete("ETag");
  const beacon = `<script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='{"token":"${token}"}'></script>`;
  return new HTMLRewriter()
    .on("body", {
      element(body) {
        body.append(beacon, { html: true });
      },
    })
    .transform(varied);
}
