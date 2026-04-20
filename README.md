# n8n-digest

Weekly triage tool for the n8n community job feed.

Reads new job threads from `noreply@community.n8n.io` emails over Gmail, classifies each one with Claude (stack match, budget signals, red/green flags, application window), and outputs a ranked markdown digest: **apply · borderline · skip** with reasons.

Built as an **AI-operator demonstration**: every feature lands via spec → test → Claude Code implementation → review → PR. No hand-typed code where an agent can ship it; every PR documents the agent version, the corrections made, and the ticket-to-merge time.

## Why this exists

As a freelancer subscribing to the n8n community jobs category, you get 20-40 notification emails per week, most of them replies from other applicants. Opening each thread to find the real opportunity is a 30-minute weekly chore. This tool collapses that to 2 minutes of reading a ranked digest.

## Architecture

```
Gmail API          →  fetch.ts       →  raw thread JSON
raw thread JSON    →  parse.ts       →  normalised thread model
normalised thread  →  classify.ts    →  {stack, budget, flags, signals} via Claude
classification     →  score.ts       →  apply | borderline | skip + reasons
scored set         →  markdown.ts    →  digest.md (ranked, linked)
```

Each step has a spec file, unit tests, and a typed contract. Vitest + GitHub Actions CI with a coverage gate of 70% on `src/`.

## Agent discipline

This repo is maintained by AI agents with human review. Rules:

1. **Every feature starts with a markdown spec.** `specs/NNN-short-name.md` — problem, contract, test cases. No code before spec.
2. **Every PR has tests.** No PR merged without passing Vitest + coverage gate above 70% for `src/` business logic.
3. **Every PR documents the agent.** Header: agent name/version, ticket-to-merge time, manual corrections.
4. **Async on GitHub.** All state lives in issues, PRs, and the specs folder. No Slack threads the repo does not remember.

## Status

Scaffold — implementation in progress.

## Stack

- Node.js + TypeScript
- Gmail API via `googleapis` + OAuth2
- `@anthropic-ai/sdk` for classification
- Vitest + `@vitest/coverage-v8`
- GitHub Actions CI

## Author

Jacobo Prudot · [leongael.xyz](https://leongael.xyz) · Leon Gael LLC

Built in public as AI-operator proof-of-work.
