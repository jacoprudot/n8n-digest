/**
 * Gmail fetch orchestrator. Dependency-injected Gmail client keeps this
 * module testable without real API calls. See specs/001-gmail-fetch.md
 * for the contract.
 */
import {
  GmailAuthError,
  GmailQuotaError,
  type ThreadMessage,
  type ThreadRaw,
} from './types.js';
import { parseFromHeader, sortMessagesAscending, stripBody } from './parse.js';

/**
 * Minimal shape of the googleapis Gmail client we need. Defined locally so
 * tests can mock it without depending on the full `googleapis` type tree.
 */
export interface GmailClient {
  users: {
    threads: {
      list: (params: {
        userId: string;
        q?: string;
        maxResults?: number;
      }) => Promise<{ data: { threads?: Array<{ id?: string | null }> } }>;
      get: (params: {
        userId: string;
        id: string;
        format?: string;
      }) => Promise<{ data: GmailThreadPayload }>;
    };
  };
}

export interface GmailThreadPayload {
  id?: string | null;
  messages?: GmailMessagePayload[];
}

export interface GmailMessagePayload {
  id?: string | null;
  internalDate?: string | null;
  snippet?: string | null;
  payload?: {
    headers?: Array<{ name?: string | null; value?: string | null }>;
    body?: { data?: string | null };
    parts?: GmailMessagePart[];
  };
}

interface GmailMessagePart {
  mimeType?: string | null;
  body?: { data?: string | null };
  parts?: GmailMessagePart[];
}

export interface FetchOptions {
  query?: string;
  maxThreads?: number;
  userId?: string;
}

const DEFAULT_QUERY = 'from:noreply@community.n8n.io subject:Jobs newer_than:7d';
const DEFAULT_MAX_THREADS = 50;
const DEFAULT_USER = 'me';

/**
 * Fetch and normalise Gmail threads matching the given search query.
 * Contract: returns ThreadRaw[] sorted by first-message-date ascending.
 * See specs/001-gmail-fetch.md.
 */
export async function fetchThreads(
  client: GmailClient,
  opts: FetchOptions = {}
): Promise<ThreadRaw[]> {
  const query = opts.query ?? DEFAULT_QUERY;
  const maxThreads = opts.maxThreads ?? DEFAULT_MAX_THREADS;
  const userId = opts.userId ?? DEFAULT_USER;

  let listResp;
  try {
    listResp = await client.users.threads.list({
      userId,
      q: query,
      maxResults: maxThreads,
    });
  } catch (err) {
    throw translateGmailError(err);
  }

  const threadIds = (listResp.data.threads ?? [])
    .map((t) => t.id ?? null)
    .filter((id): id is string => id !== null);

  if (threadIds.length === 0) return [];

  const results: ThreadRaw[] = [];
  for (const threadId of threadIds) {
    let threadResp;
    try {
      threadResp = await client.users.threads.get({
        userId,
        id: threadId,
        format: 'full',
      });
    } catch (err) {
      throw translateGmailError(err);
    }

    const normalised = normaliseThread(threadResp.data);
    if (normalised) results.push(normalised);
  }

  return results.sort(
    (a, b) => Date.parse(a.firstMessageDate) - Date.parse(b.firstMessageDate)
  );
}

/**
 * Convert a Gmail thread payload into our ThreadRaw contract.
 * Returns null for threads with zero usable messages.
 */
export function normaliseThread(payload: GmailThreadPayload): ThreadRaw | null {
  const threadId = payload.id ?? null;
  if (!threadId) return null;

  const messages: ThreadMessage[] = [];
  for (const msg of payload.messages ?? []) {
    const normalised = normaliseMessage(msg);
    if (normalised) messages.push(normalised);
  }

  if (messages.length === 0) return null;

  const sorted = sortMessagesAscending(messages);
  const subject = getHeader(payload.messages?.[0], 'Subject') ?? '(no subject)';
  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  if (!first || !last) return null;

  return {
    id: threadId,
    subject,
    firstMessageDate: first.date,
    lastMessageDate: last.date,
    messageCount: sorted.length,
    messages: sorted,
  };
}

function normaliseMessage(msg: GmailMessagePayload): ThreadMessage | null {
  const id = msg.id ?? null;
  if (!id) return null;

  const dateIso = parseInternalDate(msg.internalDate);
  if (!dateIso) return null;

  const fromHeader = getHeader(msg, 'From') ?? '';
  const { sender, senderName } = parseFromHeader(fromHeader);

  const bodyRaw = extractBody(msg);
  const bodyText = stripBody(bodyRaw);

  return {
    id,
    date: dateIso,
    sender,
    senderName,
    bodyText,
    snippet: msg.snippet ?? '',
  };
}

function getHeader(
  msg: GmailMessagePayload | undefined,
  name: string
): string | null {
  if (!msg?.payload?.headers) return null;
  const target = name.toLowerCase();
  for (const h of msg.payload.headers) {
    if ((h.name ?? '').toLowerCase() === target) {
      return h.value ?? null;
    }
  }
  return null;
}

function parseInternalDate(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const ms = Number.parseInt(raw, 10);
  if (!Number.isFinite(ms)) return null;
  return new Date(ms).toISOString();
}

/**
 * Recursively find the first text/plain or text/html part body and return
 * its decoded content. Prefers text/plain when available.
 */
function extractBody(msg: GmailMessagePayload): string {
  const payload = msg.payload;
  if (!payload) return '';

  // Inline body first
  if (payload.body?.data) return decodeBase64Url(payload.body.data);

  // Walk parts
  if (payload.parts) {
    const plain = findPartByMime(payload.parts, 'text/plain');
    if (plain?.body?.data) return decodeBase64Url(plain.body.data);
    const html = findPartByMime(payload.parts, 'text/html');
    if (html?.body?.data) return decodeBase64Url(html.body.data);
  }

  return '';
}

function findPartByMime(
  parts: GmailMessagePart[],
  mime: string
): GmailMessagePart | null {
  for (const p of parts) {
    if (p.mimeType === mime && p.body?.data) return p;
    if (p.parts) {
      const nested = findPartByMime(p.parts, mime);
      if (nested) return nested;
    }
  }
  return null;
}

function decodeBase64Url(data: string): string {
  const b64 = data.replace(/-/g, '+').replace(/_/g, '/');
  return Buffer.from(b64, 'base64').toString('utf-8');
}

function translateGmailError(err: unknown): Error {
  const anyErr = err as {
    code?: number;
    status?: number;
    message?: string;
    response?: { status?: number; headers?: Record<string, string> };
  };
  const status = anyErr.code ?? anyErr.status ?? anyErr.response?.status;
  const message = anyErr.message ?? 'Gmail request failed';

  if (status === 401 || status === 403) {
    return new GmailAuthError(`Gmail auth error: ${message}`);
  }
  if (status === 429) {
    const retry = anyErr.response?.headers?.['retry-after'];
    const retrySec = retry ? Number.parseInt(retry, 10) : null;
    return new GmailQuotaError(
      `Gmail quota exceeded: ${message}`,
      Number.isFinite(retrySec) ? retrySec : null
    );
  }
  return err instanceof Error ? err : new Error(message);
}
