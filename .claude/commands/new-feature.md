---
description: Start a new feature spec-first. Creates the markdown spec file, stubs the test file, and lists the DI boundaries before any implementation begins.
allowed-tools: Write, Read, Bash(ls:*), Bash(mkdir:*)
---

## Context

- Current spec count: !`ls specs/ 2>/dev/null | grep -c '^[0-9]' || echo 0`
- Current branch: !`git branch --show-current`

## Your task

You are starting a new feature in this repo. The feature is: $ARGUMENTS

Before any implementation:

1. Create `specs/NNN-short-name.md` (next number, kebab-case). Populate this template:
   - **Problem** (one paragraph)
   - **Contract** (typed input, typed output, guarantees)
   - **Test cases** (numbered, concrete)
   - **Out of scope** (what this spec does NOT cover)

2. List the **dependency-injection boundaries** this feature will need (external SDKs, filesystem, network, time). Do not import them in business logic — they must be parameters.

3. Stub the test file at `tests/<feature>.test.ts` with `describe` blocks matching each test case. Every stub body is `it.todo('...')` — forces implementation order.

4. Output the full spec content, DI boundary list, and test stub file paths. Do NOT write implementation code yet.

The point is to force the thinking BEFORE the code. Implementation happens in a subsequent turn, only after the spec is reviewed and approved.
