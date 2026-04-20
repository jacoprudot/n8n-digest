/**
 * Pre-Claude heuristics. If we can decide a thread is reply-only from
 * cheap pattern-matching, we skip the expensive LLM call. See spec 002.
 */
import type { ThreadRaw } from '../gmail/types.js';

/**
 * Returns true if the first message in the thread appears to be a reply from
 * another freelancer rather than the original job poster. Signals:
 * - Body is very short (<80 chars of real content)
 * - Body contains only contact-information patterns (emails, phone, "DM me")
 * - Body is a one-line "I can help" style reply
 */
export function isReplyOnly(thread: ThreadRaw): boolean {
  const first = thread.messages[0];
  if (!first) return true;

  const body = first.bodyText.trim();
  if (body.length === 0) return true;

  // Very short bodies are almost always replies
  if (body.length < 80) {
    const lowered = body.toLowerCase();
    const replyMarkers = [
      'i can help',
      'i am available',
      "i'm available",
      'let me know',
      "let's discuss",
      'let us discuss',
      'interested',
      'dm me',
      'send you a dm',
      'my email',
      'my telegram',
      'happy to help',
    ];
    if (replyMarkers.some((m) => lowered.includes(m))) return true;
  }

  // Body that is mostly just an email address + short phrase
  const emailOnly = /^[^\s@]+@[^\s@]+\.[^\s@]+\s*$/.test(body);
  if (emailOnly) return true;

  return false;
}

/**
 * Best-effort language detection. Returns 'en' as default for ambiguous cases.
 * Good enough for routing digest output language; not used for parsing.
 */
export function detectLanguage(text: string): string {
  if (!text || text.length < 30) return 'en';

  const sample = text.toLowerCase().slice(0, 500);

  // Spanish markers
  if (/\b(hola|buenos|gracias|saludos|proyecto|automatización)\b/.test(sample)) {
    return 'es';
  }
  // Portuguese markers
  if (/\b(olá|obrigad|saudações|projecto|automação|empresa)\b/.test(sample)) {
    return 'pt';
  }
  // French markers
  if (/\b(bonjour|merci|recherche|besoin|entreprise|cordialement)\b/.test(sample)) {
    return 'fr';
  }
  // Russian (Cyrillic presence)
  if (/[\u0400-\u04FF]/.test(sample)) return 'ru';
  // German markers
  if (/\b(hallo|suche|brauche|unternehmen|grüße)\b/.test(sample)) return 'de';

  return 'en';
}
