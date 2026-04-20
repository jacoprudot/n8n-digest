# Spec 002 · Claude classification

**Status:** Draft
**Owner:** @jacoprudot
**Depends on:** Spec 001 (Gmail fetch)

## Problem

A raw Gmail thread from the n8n community forum has a subject, a body, and a sender — but downstream scoring needs structured signal: is this actually a job post or a reply from a competing freelancer, what stack is requested, what budget signals are present, what are red/green flags. Classifying this by hand across 30+ threads/week is the problem n8n-digest exists to solve.

## Contract

### Input

```ts
type ClassifyInput = {
  thread: ThreadRaw;           // from spec 001
  model?: string;              // defaults to claude-sonnet-4-6
  maxOutputTokens?: number;    // defaults to 1024
};
```

### Output

```ts
type Classification = {
  threadId: string;                              // mirror of thread.id
  isJobPost: boolean;                            // false if thread is only replies
  postType: 'hire' | 'seeking-work' | 'discussion' | 'unknown';
  stack: string[];                               // e.g. ['n8n', 'Claude', 'Supabase']
  budget: {
    kind: 'fixed' | 'hourly' | 'range' | 'unstated';
    amount: string | null;                       // raw string, e.g. "$2-4K/mo" or "$75/hr"
  };
  language: string;                              // ISO code: 'en', 'es', 'pt', 'ru'...
  greenFlags: string[];                          // e.g. ['clear spec', 'existing infra']
  redFlags: string[];                            // e.g. ['unverified payment', '$10/hr ceiling']
  summary: string;                               // 1-2 sentence plain-English summary
  confidence: number;                            // 0.0 - 1.0
};
```

### Guarantees

- Deterministic output shape even if Claude returns malformed JSON (retry once; fall back to `{isJobPost: false, confidence: 0}` rather than throw).
- Never invokes Claude for threads where the first message is not from the original job poster (heuristic: sender matches `noreply@community.n8n.io` forwarded pattern, or body contains only "Visit Topic" / reply-only markers).
- Budget extraction preserves raw string — do not normalise to USD cents. The raw string is more useful to humans reading the digest than a parsed number that may have lost context.
- `stack` list uses canonical casing from the job post, not lowercased.
- Confidence below 0.4 routes to `postType: 'unknown'` regardless of classifier output.

## Test cases

1. **Happy path — clear job post:** thread body contains "[Jobs] Hiring n8n developer for $2K fixed, 3 weeks" → `isJobPost: true`, `postType: 'hire'`, `budget.kind: 'fixed'`.
2. **Reply-only thread:** body is "Hey, let's discuss. Email me at x@y.com" → `isJobPost: false`, skips Claude call, confidence 0.
3. **Malformed JSON response:** Claude returns text that is not valid JSON → one retry, then fallback to `{isJobPost: false, confidence: 0}`.
4. **Hourly range:** body mentions "$15-35/hr" → `budget.kind: 'hourly'` with `amount: '$15-35/hr'`.
5. **Spanish post:** body in Spanish → `language: 'es'`, summary in English regardless.
6. **Low confidence:** classifier returns confidence 0.3 → `postType: 'unknown'` even if classifier guessed 'hire'.
7. **Token budget respected:** model is called with `maxOutputTokens` from options.

## Out of scope for this spec

- Scoring (apply/borderline/skip) — spec 003
- Learning from historical classifications — deferred
- Multi-model ensemble — deferred; single-model classification only for v1
