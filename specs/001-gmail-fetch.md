# Spec 001 · Gmail fetch

**Status:** Draft
**Owner:** @jacoprudot
**Depends on:** Google OAuth credentials with Gmail read scope

## Problem

The n8n community forum emails users on every reply to subscribed threads. Most of these emails are from other freelancers responding — not the actual job poster. To find the real jobs, we need to pull raw thread data from Gmail, filter to threads with the `[Jobs]` subject prefix, and extract every message with enough fidelity that downstream classification has useful signal.

## Contract

### Input

- `query`: Gmail search string (defaults to `from:noreply@community.n8n.io subject:Jobs newer_than:7d`)
- `maxThreads`: integer cap (defaults to 50)
- Auth: OAuth2 credentials resolved from env (`GOOGLE_CREDENTIALS_JSON`)

### Output

Array of `ThreadRaw` objects:

```ts
type ThreadRaw = {
  id: string;
  subject: string;
  firstMessageDate: string;  // ISO-8601
  lastMessageDate: string;   // ISO-8601
  messageCount: number;
  messages: Array<{
    id: string;
    date: string;            // ISO-8601
    sender: string;          // email
    senderName: string | null;
    bodyText: string;        // plain text, HTML stripped
    snippet: string;         // Gmail snippet field
  }>;
};
```

### Guarantees

- Throws `GmailAuthError` if credentials are missing or invalid.
- Throws `GmailQuotaError` on 429.
- Returns empty array (not null) when no threads match.
- Messages within a thread are ordered oldest-first.
- `bodyText` has HTML tags and Gmail-injected "Visit Topic to respond" footers stripped.

## Test cases

1. **Happy path:** mock Gmail API returns 3 threads with 2 messages each → returns 3 `ThreadRaw`, messages ordered by date ascending.
2. **Empty feed:** Gmail returns `{threads: []}` → returns `[]`.
3. **HTML stripping:** message body `<p>Hello</p><br>` becomes `Hello`.
4. **Footer stripping:** body ends with "Visit Topic to respond. To unsubscribe..." — stripped from output.
5. **Auth error:** no credentials → throws `GmailAuthError`.
6. **Quota error:** Gmail returns 429 → throws `GmailQuotaError` with retry-after header surfaced.
7. **Thread ordering:** each thread's `messages` array sorted ascending by date regardless of Gmail return order.

## Out of scope for this spec

- Classification (spec 002)
- Pagination beyond `maxThreads` cap (deferred to spec 006)
- Automatic label application (never — read-only scope)
