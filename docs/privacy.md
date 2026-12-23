# Privacy

Rules for handling personal data while building this project. What is
processed, why, and by whom is recorded in [data protection](data-protection.md);
the assessment of the risks is in the DPIA (in the vault). This page does not
restate either.

- **Collect the minimum.** Every piece of personal data has a stated purpose
  in [data protection](data-protection.md) before it's collected.
- **No personal data in logs**, URLs or query strings, analytics events,
  error reports, test fixtures or the repository.
- **No email addresses published** in the repository, the site or DNS
  records. Scrapers harvest them.
- **No provider or supplier names, and no detailed architecture, in
  user-facing copy.** Name what a feature does, not what it runs on.
- **One person's raw data is never exposed to another.** Features that
  combine data across people use anonymised aggregates only.
- **Test setup never reaches real external services.** Local secrets files
  can hold real keys, so bulk test setup uses fakes or test modes.
- **Telemetry is aggregate and minimal.** Prefer approaches that collect
  nothing personal.
- **A new processor** (any third party that receives personal data) is added
  to [data protection](data-protection.md) and the
  threat model (in the vault) in the same PR.

## Operational telemetry

What the project's own code may write to logs and metrics. They exist to run
the service and keep it secure, and the lawful basis is Legitimate interests,
backed by keeping them minimal. A product can tighten these rules, never
loosen them.

- **Allowed:** the request's ray id, method, route template (`/:id/edit`,
  never the raw path), status, duration, release version and environment;
  the country, and nothing finer; for an error, its error class and stack;
  whether the request came from a signed-in account, one that exists to run
  the service, or neither, but never which account.
- **Never logged:** request or response bodies; credentials, tokens and
  cookies, including `Authorization` and `Cookie` headers; email addresses
  and names; IP addresses; raw paths and query strings; user ids or any
  other identifier for a person; error messages, unless the message is a
  fixed string the code wrote; and anything the product treats as sensitive.
- **The host's request logs:** the hosting platform keeps its own record of
  each request, including the URL without its query string, within the same
  short window. That is part of hosting the service rather than something the
  code writes, so the rules above don't cover it; it is why a URL never
  carries a secret.
- **Retention:** per-request logs stay within the platform's own short
  window. Anything kept longer is aggregate only: counts and rates, never a
  row per request or per person.
- **Enforced in code:** logs go through the logging module's allowlist, which
  drops any field not on it, and a test fails if a sensitive key reaches the
  log. To find one person's error, give them the error's reference id rather
  than logging who they are.
