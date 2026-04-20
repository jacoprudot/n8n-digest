/**
 * Pure parsing helpers for Gmail message payloads. No network, no IO.
 * Exported separately so tests can exercise every edge case without mocks.
 */

const FOOTER_MARKERS: readonly RegExp[] = [
  /Visit Topic to respond\..*?click here\./s,
  /To unsubscribe from these emails, click here\./s,
  /If you do not wish to receive these emails.*$/s,
];

/**
 * Strip HTML tags and common Gmail/forum-injected footers from a plain-text
 * body. Keeps semantic line breaks (double newlines preserved as paragraphs).
 */
export function stripBody(raw: string): string {
  if (!raw) return '';

  let text = raw;

  // Decode HTML entities we actually care about
  text = text
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&rsquo;/g, "'")
    .replace(/&lsquo;/g, "'")
    .replace(/&ldquo;/g, '"')
    .replace(/&rdquo;/g, '"')
    .replace(/&mdash;/g, '—')
    .replace(/&ndash;/g, '–');

  // Convert <br> and </p> to newlines before stripping tags
  text = text.replace(/<br\s*\/?>/gi, '\n');
  text = text.replace(/<\/(p|div|li)>/gi, '\n');

  // Strip all remaining tags
  text = text.replace(/<[^>]+>/g, '');

  // Remove known footer patterns
  for (const marker of FOOTER_MARKERS) {
    text = text.replace(marker, '');
  }

  // Collapse excessive whitespace while preserving paragraph breaks
  text = text
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return text;
}

/**
 * Parse an RFC 5322 "From:" header into {sender, senderName}.
 * Examples:
 *   `"Alice Example" <alice@x.com>` → { sender: 'alice@x.com', senderName: 'Alice Example' }
 *   `bob@y.com`                     → { sender: 'bob@y.com',   senderName: null }
 */
export function parseFromHeader(header: string): {
  sender: string;
  senderName: string | null;
} {
  if (!header) return { sender: '', senderName: null };

  const bracketed = header.match(/^(.*)<\s*([^>]+)\s*>\s*$/);
  if (bracketed && bracketed[2]) {
    const nameRaw = (bracketed[1] ?? '').trim().replace(/^"|"$/g, '').trim();
    return {
      sender: bracketed[2].trim().toLowerCase(),
      senderName: nameRaw.length > 0 ? nameRaw : null,
    };
  }

  return { sender: header.trim().toLowerCase(), senderName: null };
}

/**
 * Sort messages ascending by ISO date. Stable: preserves input order for ties.
 */
export function sortMessagesAscending<T extends { date: string }>(messages: readonly T[]): T[] {
  return [...messages].sort((a, b) => {
    const ta = Date.parse(a.date);
    const tb = Date.parse(b.date);
    if (Number.isNaN(ta) || Number.isNaN(tb)) return 0;
    return ta - tb;
  });
}
