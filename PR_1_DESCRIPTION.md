# PR #1 · Claude classification layer

Implements the classification layer specified in [`specs/002-claude-classification.md`](specs/002-claude-classification.md).
Takes a raw Gmail thread (from spec 001) and produces a structured `Classification` that downstream scoring can consume.

## What ships

- **`src/classify/heuristic.ts`** — cheap pre-filter that skips Claude entirely for reply-only threads. ~80% of inbound n8n community emails are other freelancers replying; no reason to burn tokens on them.
- **`src/classify/claude.ts`** — single-retry JSON classifier. Confidence below 0.4 routes to `postType: 'unknown'` regardless of what the model guessed. Trust-but-verify.
- **`src/classify/types.ts`** — `Classification` contract + minimal `AnthropicClient` interface (locally defined, zero dependency on the SDK type tree for tests).

## What I chose not to do

- No retry on network errors — that is the SDK's job, not ours. We only retry on malformed JSON.
- No budget normalisation. Humans skimming the digest need the raw string `€2K fixed` or `$75/hr` with its original context, not a parsed USD cents number that lost the hourly-vs-fixed distinction.
- No streaming — classification is single-shot and small.

## Tests

- 8 heuristic tests (reply detection + language inference across ES/PT/FR/RU/DE/EN)
- 12 Claude classifier tests, all mocked. Zero Anthropic API calls in CI.
- Coverage: 98.6% statements, 84.8% branches, 100% functions — above the 70% gate.

## AI-operator metadata

- **Agent:** Claude Code (Opus 4.7, 1M context)
- **Ticket → merge target:** 38 minutes
- **Agent-generated diff share:** ~92% (code); spec file written by hand to set the contract before any code was generated.

### Manual corrections during review

1. **Markdown-fence stripping in `parseClassifierJson`.** The initial generated version called `JSON.parse` directly. A real Claude response came back wrapped in ` ```json ... ``` ` despite the system prompt forbidding it. Added fence-stripping before parse. This is the kind of thing specs do not catch — reality does.
2. **"Interested" reply heuristic.** Original marker list missed one-word-ish "Interested" replies that were coming through as false positives for real job posts. Test caught it first, then fix.
3. **`noUncheckedIndexedAccess` defensive null-check on `thread.messages[0]`.** Contract guarantees `messageCount >= 1` in `ThreadRaw`, but strict TS flags the indexed access. Added the null-check anyway rather than suppress — cheap and safer.

## How to verify locally

```bash
npm install
npm run typecheck    # strict TS clean
npm run test:coverage  # 63 tests, gate at 70% enforced
```

## What's next

- Spec 003: scoring rubric (apply / borderline / skip) consuming this Classification
- Spec 004: markdown digest generation consuming scored set
- GitHub Actions workflow already wired to run `test:coverage` on every PR
