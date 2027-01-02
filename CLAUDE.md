# Working in this repo

This file is an index. Each line is a rule; the linked doc has the detail.
Read a doc when the work touches it, not up front.

## Process

- Every change starts as a GitHub issue, then a branch, then a PR. Never commit to `main`: [workflow](docs/workflow.md).
- Branches are named by what the change does for users: `feature/`, `fix/`, `ci/`, `spike/`, `docs/`: [workflow](docs/workflow.md#branches).
- Open every PR as a draft with its `release:` label set at creation, then mark it ready: [versioning](docs/versioning.md).
- `release: none` is only for changes that never reach users; merging `infra/` or `migrations/` releases to production: [versioning](docs/versioning.md).
- Work through the definition of done before marking a PR ready: [definition of done](docs/definition-of-done.md).
- Never force-push without asking first, every time. Update a pushed branch by merging `main`, not rebasing: [workflow](docs/workflow.md#git).
- Pace GitHub API mutations and never retry into a rate limit: [workflow](docs/workflow.md#github-api).
- Start each piece of work by checking dependencies: [workflow](docs/workflow.md#dependencies).
- Propose before building when there's an open design question; concrete fixes with clear direction go straight ahead: [workflow](docs/workflow.md#ways-of-working).
- Change only what was asked. Flag wider improvements and wait for an answer.

## Standards

- Code is reviewed against [coding standards](docs/coding-standards.md); hold it to the [engineering standards](.claude/skills/engineering-standards/SKILL.md).
- No comments by default, and don't match the surrounding density; one line for a "why" the code can't express: [coding standards](docs/coding-standards.md).
- Follow the [editorial guide](docs/editorial-guide.md) for all user-facing copy, and add settled terms to it.
- Verify before claiming anything works; for user-facing changes, drive it in a browser: [workflow](docs/workflow.md#ways-of-working).
- ADRs, specs, plans, runbooks, the threat model and architecture docs are written in `oneloneraven-vault/climbing-logbook/`, never here. Keep the threat model current whenever a trust boundary moves.
- Raise security-sensitive issues in `oneloneraven-vault`, not here. Never copy vault content into this repository, its issues, PRs or commits.

## Working with Claude

- An Opus-class main session plans, decides and verifies; substantial work goes to at most one Sonnet-class subagent at a time, small fixes stay in the main session: [working with Claude](docs/working-with-claude.md).
- Memory is one fact per file with `MEMORY.md` as the index: [working with Claude](docs/working-with-claude.md#memory).
