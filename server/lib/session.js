import { createAuth } from "./auth.js";

export async function resolveUser(request, env) {
  const { hostname } = new URL(request.url);
  // request covers Host-less test requests; passing it flips the default to a Response.
  const session = await createAuth(env, hostname).api.getSession({
    headers: request.headers,
    request,
    asResponse: false,
  });
  return session?.user ?? null;
}

export async function resolveUserId(request, env) {
  return (await resolveUser(request, env))?.id ?? null;
}

/**
 * Whether an account is someone's own, or one that exists to run the service, such as the synthetic monitor.
 * @returns {Promise<"user" | "internal">}
 */
export async function callerKind(env, userId) {
  const row = await env.LOGBOOK_DB.prepare(`SELECT is_internal FROM settings WHERE user_id = ?`).bind(userId).first();
  return row?.is_internal ? "internal" : "user";
}
