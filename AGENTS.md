# Agent stack and discipline

This repo is maintained by AI agents with human review. Public for transparency about how the work actually gets done.

## Stack

| Layer | Tool | Version | Role |
|---|---|---|---|
| **Coding** | Claude Code | v2.x (Opus 4.7, 1M context) | Primary agent. Every feature is spec-first, then agent-generated, then reviewed. |
| **Testing** | Vitest + v8 coverage | 2.x | Gate at 70% branches in CI. Agent must write tests alongside implementation. |
| **Typecheck** | TypeScript | 5.6 strict + `noUncheckedIndexedAccess` | Zero warnings policy on main. |
| **Review** | Human (Jacobo) | — | Every PR reviewed line-by-line before merge. Agent-generated code is starting point, not shipping line. |
| **CI** | GitHub Actions | — | typecheck + coverage gate on every PR. Red CI blocks merge. |

## Rules

1. **No code before spec.** `specs/NNN-name.md` goes in before any implementation. Problem, contract, test cases, out-of-scope.
2. **No merge without tests.** PR must include unit tests and pass the 70% coverage gate on `src/` business logic (barrel `index.ts` and `types.ts` excluded).
3. **Every PR documents the agent.** Header: agent name/version, ticket-to-merge time, manual corrections with reasons. The corrections section is where real learning lives.
4. **Dependency injection at IO boundaries.** Gmail client, Anthropic client, filesystem — all injected, never imported in business logic. Makes tests hermetic.
5. **Types are contracts, not suggestions.** `strict` + `noUncheckedIndexedAccess` both on. Defensive null-checks stay even when contracts guarantee the value; costs nothing, prevents future pain.
6. **Async on GitHub.** All state lives in issues, PRs, specs folder, CI output. No Slack threads the repo does not remember.

## Custom Claude Code slash command used regularly

The team uses this command to enforce the spec-first workflow. Agent-invocable, paste-ready:

````markdown
---
description: Start a new feature spec-first. Creates the markdown spec file, stubs the test file, and lists the DI boundaries before any implementation begins.
allowed-tools: Write, Read, Bash(ls:*), Bash(mkdir:*)
---

## Context

- Current spec count: !`ls specs/ 2>/dev/null | grep -c '^[0-9]' || echo 0`
- Staged branches: !`git branch --show-current`

## Your task

You are starting a new feature in this repo. The feature is: $ARGUMENTS

Before any implementation:

1. Create `specs/NNN-short-name.md` (next number, kebab-case). Populate the template:
   - Problem (one paragraph)
   - Contract (typed input, typed output, guarantees)
   - Test cases (numbered, concrete)
   - Out of scope (what this spec does NOT cover)

2. List the dependency-injection boundaries this feature will need (external SDKs, filesystem, network, time). Do not import them in business logic — they must be parameters.

3. Stub the test file at `tests/<feature>.test.ts` with `describe` blocks matching each test case. Every stub body is `it.todo('...')` — forces implementation order.

4. Output the full spec content, DI boundary list, and test stub file paths. Do NOT write implementation code yet.

The point is to force the thinking BEFORE the code.
````

Saved to `.claude/commands/new-feature.md` in developer environments.

## Why any of this

Because the alternative — vibe-coding a feature, writing tests after, patching bugs in review — produces code that works locally and breaks in production when the schema drifts, the API rate-limits, or the input gets weirder than the happy path. Spec-driven agent development is slower for the first 20 minutes and faster for the next six months.
