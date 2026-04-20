/**
 * Claude-powered classification of an n8n community thread.
 * See specs/002-claude-classification.md for the full contract.
 */
import type { ThreadRaw } from '../gmail/types.js';
import {
  type AnthropicClient,
  type Classification,
  CONFIDENCE_UNKNOWN_THRESHOLD,
  DEFAULT_MAX_TOKENS,
  DEFAULT_MODEL,
  EMPTY_CLASSIFICATION,
} from './types.js';
import { detectLanguage, isReplyOnly } from './heuristic.js';

export interface ClassifyOptions {
  model?: string;
  maxOutputTokens?: number;
}

const CLASSIFIER_PROMPT = `You are a classifier for freelance job threads from the n8n community forum.

Given a thread subject and first message body, produce a JSON object with this exact shape:

{
  "isJobPost": boolean,
  "postType": "hire" | "seeking-work" | "discussion" | "unknown",
  "stack": string[],
  "budget": { "kind": "fixed" | "hourly" | "range" | "unstated", "amount": string | null },
  "greenFlags": string[],
  "redFlags": string[],
  "summary": string,
  "confidence": number
}

Rules:
- isJobPost: true if body describes a real hiring need with scope. False for replies, service offerings, or discussion.
- postType: 'hire' = client looking to hire. 'seeking-work' = freelancer advertising. 'discussion' = neither. 'unknown' when unclear.
- stack: list of named technologies/tools mentioned (canonical casing).
- budget.amount: preserve the raw string from the post (e.g. "$75/hr", "$2K fixed", "€3-5K/mo"). null if unstated.
- greenFlags: specific positive signals (clear spec, budget stated, existing infra, long-term intent).
- redFlags: specific negative signals (vague scope, budget absurd, unverified, language issues).
- summary: 1-2 plain English sentences for a human skimming a digest.
- confidence: 0.0-1.0 self-assessment.

Respond with ONLY the JSON object, no markdown fences, no preamble.`;

/**
 * Classify a single thread. Uses cheap heuristics to skip reply-only threads
 * before calling Claude.
 */
export async function classifyThread(
  client: AnthropicClient,
  thread: ThreadRaw,
  opts: ClassifyOptions = {}
): Promise<Classification> {
  // Heuristic skip: no Claude call for reply-only threads
  if (isReplyOnly(thread)) {
    return {
      ...EMPTY_CLASSIFICATION(thread.id),
      language: detectLanguage(thread.messages[0]?.bodyText ?? ''),
    };
  }

  const model = opts.model ?? DEFAULT_MODEL;
  const maxTokens = opts.maxOutputTokens ?? DEFAULT_MAX_TOKENS;
  const body = thread.messages[0]?.bodyText ?? '';
  const userContent = `Subject: ${thread.subject}\n\nFirst message:\n${body}`;

  // Single retry on malformed JSON
  let attempts = 0;
  while (attempts < 2) {
    attempts++;
    try {
      const resp = await client.messages.create({
        model,
        max_tokens: maxTokens,
        messages: [
          { role: 'user', content: `${CLASSIFIER_PROMPT}\n\n${userContent}` },
        ],
      });
      const text = extractText(resp);
      const parsed = parseClassifierJson(text);
      if (parsed) {
        return finaliseClassification(parsed, thread);
      }
    } catch (err) {
      if (attempts >= 2) {
        return {
          ...EMPTY_CLASSIFICATION(thread.id),
          language: detectLanguage(body),
          redFlags: [
            `classifier error: ${err instanceof Error ? err.message : 'unknown'}`,
          ],
        };
      }
    }
  }

  // Both attempts returned unparseable — fallback
  return {
    ...EMPTY_CLASSIFICATION(thread.id),
    language: detectLanguage(body),
    redFlags: ['classifier returned non-JSON after retry'],
  };
}

function extractText(resp: { content: Array<{ type: string; text?: string }> }): string {
  for (const block of resp.content) {
    if (block.type === 'text' && typeof block.text === 'string') {
      return block.text;
    }
  }
  return '';
}

interface RawClassification {
  isJobPost?: unknown;
  postType?: unknown;
  stack?: unknown;
  budget?: unknown;
  greenFlags?: unknown;
  redFlags?: unknown;
  summary?: unknown;
  confidence?: unknown;
}

export function parseClassifierJson(text: string): RawClassification | null {
  if (!text) return null;

  // Strip markdown fences if the model ignored instructions
  const cleaned = text
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  try {
    const parsed = JSON.parse(cleaned);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as RawClassification;
    }
    return null;
  } catch {
    return null;
  }
}

function finaliseClassification(
  raw: RawClassification,
  thread: ThreadRaw
): Classification {
  const body = thread.messages[0]?.bodyText ?? '';
  const confidence = typeof raw.confidence === 'number' ? raw.confidence : 0;
  const rawPostType = typeof raw.postType === 'string' ? raw.postType : 'unknown';
  const postType =
    confidence < CONFIDENCE_UNKNOWN_THRESHOLD
      ? 'unknown'
      : (['hire', 'seeking-work', 'discussion', 'unknown'].includes(rawPostType)
          ? (rawPostType as Classification['postType'])
          : 'unknown');

  const rawBudget = (raw.budget ?? {}) as { kind?: unknown; amount?: unknown };
  const budgetKind = typeof rawBudget.kind === 'string' ? rawBudget.kind : 'unstated';
  const budget: Classification['budget'] = {
    kind: (['fixed', 'hourly', 'range', 'unstated'].includes(budgetKind)
      ? budgetKind
      : 'unstated') as Classification['budget']['kind'],
    amount: typeof rawBudget.amount === 'string' ? rawBudget.amount : null,
  };

  return {
    threadId: thread.id,
    isJobPost: Boolean(raw.isJobPost),
    postType,
    stack: asStringArray(raw.stack),
    budget,
    language: detectLanguage(body),
    greenFlags: asStringArray(raw.greenFlags),
    redFlags: asStringArray(raw.redFlags),
    summary: typeof raw.summary === 'string' ? raw.summary : '',
    confidence,
  };
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((v): v is string => typeof v === 'string');
}
