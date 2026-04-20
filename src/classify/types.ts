/**
 * Types for the classification layer. See specs/002-claude-classification.md.
 */

export type PostType = 'hire' | 'seeking-work' | 'discussion' | 'unknown';

export type BudgetKind = 'fixed' | 'hourly' | 'range' | 'unstated';

export interface Budget {
  kind: BudgetKind;
  amount: string | null; // raw string preserved
}

export interface Classification {
  threadId: string;
  isJobPost: boolean;
  postType: PostType;
  stack: string[];
  budget: Budget;
  language: string; // ISO code
  greenFlags: string[];
  redFlags: string[];
  summary: string;
  confidence: number; // 0.0 - 1.0
}

/**
 * Minimal interface we need from the Anthropic SDK. Defined locally so
 * tests can mock without importing the full SDK types.
 */
export interface AnthropicClient {
  messages: {
    create: (params: {
      model: string;
      max_tokens: number;
      messages: Array<{ role: 'user' | 'assistant'; content: string }>;
    }) => Promise<{
      content: Array<{ type: string; text?: string }>;
    }>;
  };
}

export const DEFAULT_MODEL = 'claude-sonnet-4-6';
export const DEFAULT_MAX_TOKENS = 1024;
export const CONFIDENCE_UNKNOWN_THRESHOLD = 0.4;

export const EMPTY_CLASSIFICATION = (threadId: string): Classification => ({
  threadId,
  isJobPost: false,
  postType: 'unknown',
  stack: [],
  budget: { kind: 'unstated', amount: null },
  language: 'en',
  greenFlags: [],
  redFlags: [],
  summary: '',
  confidence: 0,
});
