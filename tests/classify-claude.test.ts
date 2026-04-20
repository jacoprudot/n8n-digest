import { describe, expect, it, vi } from 'vitest';
import { classifyThread, parseClassifierJson } from '../src/classify/claude.js';
import type { AnthropicClient } from '../src/classify/types.js';
import type { ThreadRaw } from '../src/gmail/types.js';

function buildThread(body: string, id = 'thread-x', subject = '[Jobs] Test'): ThreadRaw {
  return {
    id,
    subject,
    firstMessageDate: '2026-04-20T10:00:00Z',
    lastMessageDate: '2026-04-20T10:00:00Z',
    messageCount: 1,
    messages: [
      {
        id: 'm1',
        date: '2026-04-20T10:00:00Z',
        sender: 'poster@example.com',
        senderName: 'The Poster',
        bodyText: body,
        snippet: body.slice(0, 50),
      },
    ],
  };
}

function mockClient(responseText: string): AnthropicClient {
  return {
    messages: {
      create: vi
        .fn()
        .mockResolvedValue({ content: [{ type: 'text', text: responseText }] }),
    },
  };
}

describe('parseClassifierJson', () => {
  it('parses a clean JSON object', () => {
    const parsed = parseClassifierJson('{"isJobPost": true, "confidence": 0.9}');
    expect(parsed).toEqual({ isJobPost: true, confidence: 0.9 });
  });

  it('strips markdown fences', () => {
    const input = '```json\n{"isJobPost": false}\n```';
    expect(parseClassifierJson(input)).toEqual({ isJobPost: false });
  });

  it('strips bare fences without language', () => {
    const input = '```\n{"confidence": 0.5}\n```';
    expect(parseClassifierJson(input)).toEqual({ confidence: 0.5 });
  });

  it('returns null for empty input', () => {
    expect(parseClassifierJson('')).toBeNull();
  });

  it('returns null for invalid JSON', () => {
    expect(parseClassifierJson('not json at all')).toBeNull();
  });

  it('returns null for JSON array (must be object)', () => {
    expect(parseClassifierJson('[1,2,3]')).toBeNull();
  });

  it('returns null for JSON null literal', () => {
    expect(parseClassifierJson('null')).toBeNull();
  });
});

describe('classifyThread', () => {
  it('skips Claude call when thread is reply-only', async () => {
    const createMock = vi.fn();
    const client: AnthropicClient = {
      messages: { create: createMock },
    };
    const thread = buildThread("I'm interested, DM me.");
    const result = await classifyThread(client, thread);
    expect(createMock).not.toHaveBeenCalled();
    expect(result.isJobPost).toBe(false);
    expect(result.confidence).toBe(0);
    expect(result.threadId).toBe(thread.id);
  });

  it('returns classification from a valid Claude response', async () => {
    const claudeJson = JSON.stringify({
      isJobPost: true,
      postType: 'hire',
      stack: ['n8n', 'Claude', 'Supabase'],
      budget: { kind: 'fixed', amount: '$2,000 fixed' },
      greenFlags: ['clear spec', 'existing infra'],
      redFlags: [],
      summary: 'Netherlands recruitment agency hiring n8n engineer.',
      confidence: 0.88,
    });
    const client = mockClient(claudeJson);
    const thread = buildThread(
      'We are a recruitment agency based in the Netherlands. Looking for an experienced n8n developer for a 3-week fixed-price project at $2,000. Existing Supabase infrastructure in place.'
    );
    const result = await classifyThread(client, thread);
    expect(result.isJobPost).toBe(true);
    expect(result.postType).toBe('hire');
    expect(result.stack).toEqual(['n8n', 'Claude', 'Supabase']);
    expect(result.budget).toEqual({ kind: 'fixed', amount: '$2,000 fixed' });
    expect(result.confidence).toBeCloseTo(0.88);
    expect(result.language).toBe('en');
  });

  it('routes low-confidence classifications to unknown postType', async () => {
    const claudeJson = JSON.stringify({
      isJobPost: true,
      postType: 'hire',
      stack: [],
      budget: { kind: 'unstated', amount: null },
      greenFlags: [],
      redFlags: [],
      summary: 'Hard to tell.',
      confidence: 0.3,
    });
    const client = mockClient(claudeJson);
    const thread = buildThread(
      'We need something automated for our business. Not sure what yet. Interested parties reach out.'
    );
    const result = await classifyThread(client, thread);
    expect(result.postType).toBe('unknown');
    expect(result.confidence).toBe(0.3);
  });

  it('retries once on malformed JSON, then falls back', async () => {
    const createMock = vi
      .fn()
      .mockResolvedValueOnce({ content: [{ type: 'text', text: 'not json' }] })
      .mockResolvedValueOnce({
        content: [{ type: 'text', text: 'still not json' }],
      });
    const client: AnthropicClient = { messages: { create: createMock } };
    const thread = buildThread(
      'Looking for a long-term automation partner for our B2B growth operations team running on HubSpot.'
    );
    const result = await classifyThread(client, thread);
    expect(createMock).toHaveBeenCalledTimes(2);
    expect(result.isJobPost).toBe(false);
    expect(result.redFlags).toContain('classifier returned non-JSON after retry');
  });

  it('succeeds on retry when second attempt returns valid JSON', async () => {
    const claudeJson = JSON.stringify({
      isJobPost: true,
      postType: 'hire',
      stack: ['n8n'],
      budget: { kind: 'hourly', amount: '$50/hr' },
      greenFlags: [],
      redFlags: [],
      summary: 'Valid on retry.',
      confidence: 0.7,
    });
    const createMock = vi
      .fn()
      .mockResolvedValueOnce({ content: [{ type: 'text', text: 'garbage' }] })
      .mockResolvedValueOnce({
        content: [{ type: 'text', text: claudeJson }],
      });
    const client: AnthropicClient = { messages: { create: createMock } };
    const thread = buildThread(
      'We need an n8n developer for an ongoing hourly engagement at $50/hr. Long-term work available for the right person.'
    );
    const result = await classifyThread(client, thread);
    expect(createMock).toHaveBeenCalledTimes(2);
    expect(result.isJobPost).toBe(true);
    expect(result.postType).toBe('hire');
    expect(result.budget.amount).toBe('$50/hr');
  });

  it('captures error message as redFlag when client throws', async () => {
    const createMock = vi.fn().mockRejectedValue(new Error('quota exceeded'));
    const client: AnthropicClient = { messages: { create: createMock } };
    const thread = buildThread(
      'A real job post with enough length to pass the reply-only heuristic check and reach the classifier.'
    );
    const result = await classifyThread(client, thread);
    expect(result.isJobPost).toBe(false);
    expect(result.redFlags[0]).toContain('quota exceeded');
  });

  it('passes custom model and max_tokens to Claude client', async () => {
    const claudeJson = JSON.stringify({
      isJobPost: true,
      postType: 'hire',
      stack: [],
      budget: { kind: 'unstated', amount: null },
      greenFlags: [],
      redFlags: [],
      summary: '',
      confidence: 0.6,
    });
    const createMock = vi
      .fn()
      .mockResolvedValue({ content: [{ type: 'text', text: claudeJson }] });
    const client: AnthropicClient = { messages: { create: createMock } };
    const thread = buildThread(
      'We need a long-term n8n partner for our growing B2B SaaS operations platform deployment.'
    );
    await classifyThread(client, thread, {
      model: 'claude-opus-4-7',
      maxOutputTokens: 2048,
    });
    expect(createMock).toHaveBeenCalledWith(
      expect.objectContaining({ model: 'claude-opus-4-7', max_tokens: 2048 })
    );
  });

  it('detects language from thread body independent of classifier output', async () => {
    const claudeJson = JSON.stringify({
      isJobPost: true,
      postType: 'hire',
      stack: ['n8n'],
      budget: { kind: 'fixed', amount: '€2000' },
      greenFlags: [],
      redFlags: [],
      summary: 'Spanish post, English summary.',
      confidence: 0.8,
    });
    const client = mockClient(claudeJson);
    const thread = buildThread(
      'Hola, estamos buscando un desarrollador n8n para nuestra empresa en Madrid. Proyecto de automatización de procesos.'
    );
    const result = await classifyThread(client, thread);
    expect(result.language).toBe('es');
    expect(result.summary).toBe('Spanish post, English summary.');
  });

  it('coerces unknown postType strings from classifier to unknown', async () => {
    const claudeJson = JSON.stringify({
      isJobPost: true,
      postType: 'invalid-category',
      stack: [],
      budget: { kind: 'unstated', amount: null },
      greenFlags: [],
      redFlags: [],
      summary: '',
      confidence: 0.9,
    });
    const client = mockClient(claudeJson);
    const thread = buildThread(
      'A real job post with adequate length to bypass the reply-only heuristic filter.'
    );
    const result = await classifyThread(client, thread);
    expect(result.postType).toBe('unknown');
  });

  it('coerces unknown budget kind to unstated', async () => {
    const claudeJson = JSON.stringify({
      isJobPost: true,
      postType: 'hire',
      stack: [],
      budget: { kind: 'weird-kind', amount: 'something' },
      greenFlags: [],
      redFlags: [],
      summary: '',
      confidence: 0.8,
    });
    const client = mockClient(claudeJson);
    const thread = buildThread(
      'A real job post with adequate length to bypass the reply-only heuristic filter.'
    );
    const result = await classifyThread(client, thread);
    expect(result.budget.kind).toBe('unstated');
    expect(result.budget.amount).toBe('something');
  });

  it('filters non-string elements from stack/greenFlags/redFlags arrays', async () => {
    const claudeJson = JSON.stringify({
      isJobPost: true,
      postType: 'hire',
      stack: ['n8n', 123, null, 'Claude'],
      budget: { kind: 'hourly', amount: '$50/hr' },
      greenFlags: ['clear', 42],
      redFlags: [{ nested: 'object' }, 'real flag'],
      summary: 'Test',
      confidence: 0.7,
    });
    const client = mockClient(claudeJson);
    const thread = buildThread(
      'A real job post with adequate length to bypass the reply-only heuristic filter.'
    );
    const result = await classifyThread(client, thread);
    expect(result.stack).toEqual(['n8n', 'Claude']);
    expect(result.greenFlags).toEqual(['clear']);
    expect(result.redFlags).toEqual(['real flag']);
  });
});
