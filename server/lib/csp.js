export function contentSecurityPolicy(nonce) {
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' https://challenges.cloudflare.com https://static.cloudflareinsights.com`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    // Help > What's new reads beta's release list; the feedback and report forms post to Engage; the beacon reports visits.
    "connect-src 'self' https://beta.climbinglogbook.com https://engage-api.oneloneraven.com https://cloudflareinsights.com",
    "frame-src https://challenges.cloudflare.com",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "report-uri /-/csp-report",
    "report-to csp",
  ].join("; ");
}

// Report-only until the soak is clean, then "Content-Security-Policy".
export const CSP_HEADER = "Content-Security-Policy-Report-Only";

// Cloudflare only nonces its injected bot-detection script when the origin sends the CSP, so the Worker does.
export function withContentSecurityPolicy(response) {
  if (!response.headers.get("Content-Type")?.includes("text/html")) return response;
  const withHeader = new Response(response.body, response);
  withHeader.headers.set(CSP_HEADER, contentSecurityPolicy(crypto.randomUUID()));
  return withHeader;
}
