/**
 * Raw Gmail thread after normalisation — the contract documented in
 * specs/001-gmail-fetch.md. Downstream modules (classify, score) consume
 * this shape and must never reach into Gmail-specific payloads directly.
 */
export type ThreadMessage = {
  id: string;
  date: string; // ISO-8601
  sender: string; // email address
  senderName: string | null; // display name if present, null otherwise
  bodyText: string; // HTML-stripped, footer-stripped plain text
  snippet: string; // Gmail-generated preview
};

export type ThreadRaw = {
  id: string;
  subject: string;
  firstMessageDate: string; // ISO-8601
  lastMessageDate: string; // ISO-8601
  messageCount: number;
  messages: ThreadMessage[]; // sorted ascending by date
};

export class GmailAuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'GmailAuthError';
  }
}

export class GmailQuotaError extends Error {
  readonly retryAfterSeconds: number | null;
  constructor(message: string, retryAfterSeconds: number | null = null) {
    super(message);
    this.name = 'GmailQuotaError';
    this.retryAfterSeconds = retryAfterSeconds;
  }
}
