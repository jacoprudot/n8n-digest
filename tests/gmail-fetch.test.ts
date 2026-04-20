import { describe, expect, it, vi } from 'vitest';
import {
  fetchThreads,
  normaliseThread,
  type GmailClient,
} from '../src/gmail/fetch.js';
import { GmailAuthError, GmailQuotaError } from '../src/gmail/types.js';
import {
  threadMessagesOutOfOrder,
  threadWithMultipartBody,
  threadWithNoMessages,
  threadWithTwoMessages,
} from './fixtures/gmail-thread.js';

function buildMockClient(overrides: Partial<GmailClient['users']['threads']> = {}): GmailClient {
  return {
    users: {
      threads: {
        list: overrides.list ?? vi.fn().mockResolvedValue({ data: { threads: [] } }),
        get: overrides.get ?? vi.fn().mockResolvedValue({ data: threadWithTwoMessages }),
      },
    },
  };
}

describe('normaliseThread', () => {
  it('produces canonical ThreadRaw for a valid payload', () => {
    const result = normaliseThread(threadWithTwoMessages);
    expect(result).not.toBeNull();
    expect(result!.id).toBe('thread-1');
    expect(result!.subject).toBe('[n8n Community] [Jobs] Need automation');
    expect(result!.messageCount).toBe(2);
    expect(result!.messages[0]!.id).toBe('msg-1');
    expect(result!.messages[1]!.id).toBe('msg-2');
  });

  it('sorts messages ascending by date regardless of input order', () => {
    const result = normaliseThread(threadMessagesOutOfOrder);
    expect(result).not.toBeNull();
    expect(result!.messages.map((m) => m.id)).toEqual(['msg-older', 'msg-newer']);
    expect(result!.firstMessageDate < result!.lastMessageDate).toBe(true);
  });

  it('returns null for a thread with no messages', () => {
    expect(normaliseThread(threadWithNoMessages)).toBeNull();
  });

  it('returns null when thread id is missing', () => {
    expect(normaliseThread({ id: null, messages: [] })).toBeNull();
  });

  it('strips HTML and footers from message body', () => {
    const result = normaliseThread(threadWithTwoMessages);
    // `</p><br>` produces paragraph break + line break = double newline.
    expect(result!.messages[0]!.bodyText).toBe('First message body\n\nWith line break.');
    expect(result!.messages[1]!.bodyText).toBe('Reply body.');
  });

  it('parses sender name and lowercases email', () => {
    const result = normaliseThread(threadWithTwoMessages);
    expect(result!.messages[0]!.sender).toBe('richard@example.com');
    expect(result!.messages[0]!.senderName).toBe('Richard Healy');
    expect(result!.messages[1]!.senderName).toBeNull();
  });

  it('prefers text/plain part over text/html in multipart bodies', () => {
    const result = normaliseThread(threadWithMultipartBody);
    expect(result!.messages[0]!.bodyText).toBe('Plain text wins');
  });
});

describe('fetchThreads', () => {
  it('returns empty array when Gmail reports no threads', async () => {
    const client = buildMockClient({
      list: vi.fn().mockResolvedValue({ data: { threads: [] } }),
    });
    const out = await fetchThreads(client);
    expect(out).toEqual([]);
  });

  it('returns empty array when Gmail omits the threads field', async () => {
    const client = buildMockClient({
      list: vi.fn().mockResolvedValue({ data: {} }),
    });
    expect(await fetchThreads(client)).toEqual([]);
  });

  it('hydrates each thread listed via threads.get', async () => {
    const listMock = vi
      .fn()
      .mockResolvedValue({ data: { threads: [{ id: 'thread-1' }] } });
    const getMock = vi.fn().mockResolvedValue({ data: threadWithTwoMessages });
    const client = buildMockClient({ list: listMock, get: getMock });

    const out = await fetchThreads(client, { query: 'test', maxThreads: 10 });
    expect(listMock).toHaveBeenCalledWith({
      userId: 'me',
      q: 'test',
      maxResults: 10,
    });
    expect(getMock).toHaveBeenCalledWith({
      userId: 'me',
      id: 'thread-1',
      format: 'full',
    });
    expect(out).toHaveLength(1);
    expect(out[0]!.id).toBe('thread-1');
  });

  it('sorts returned threads ascending by first message date', async () => {
    const listMock = vi.fn().mockResolvedValue({
      data: {
        threads: [{ id: 'newer' }, { id: 'older' }],
      },
    });
    const getMock = vi.fn().mockImplementation((args: { id: string }) => {
      if (args.id === 'newer') {
        return Promise.resolve({
          data: {
            id: 'newer',
            messages: [
              {
                id: 'n1',
                internalDate: '1745150400000', // Apr 20
                payload: {
                  headers: [
                    { name: 'From', value: 'x@x.com' },
                    { name: 'Subject', value: 'newer' },
                  ],
                  body: { data: '' },
                },
              },
            ],
          },
        });
      }
      return Promise.resolve({
        data: {
          id: 'older',
          messages: [
            {
              id: 'o1',
              internalDate: '1745064000000', // Apr 19
              payload: {
                headers: [
                  { name: 'From', value: 'y@y.com' },
                  { name: 'Subject', value: 'older' },
                ],
                body: { data: '' },
              },
            },
          ],
        },
      });
    });
    const client = buildMockClient({ list: listMock, get: getMock });

    const out = await fetchThreads(client);
    expect(out.map((t) => t.id)).toEqual(['older', 'newer']);
  });

  it('throws GmailAuthError when list returns 401', async () => {
    const client = buildMockClient({
      list: vi.fn().mockRejectedValue({ code: 401, message: 'unauthorised' }),
    });
    await expect(fetchThreads(client)).rejects.toBeInstanceOf(GmailAuthError);
  });

  it('throws GmailAuthError when list returns 403', async () => {
    const client = buildMockClient({
      list: vi.fn().mockRejectedValue({ code: 403, message: 'forbidden' }),
    });
    await expect(fetchThreads(client)).rejects.toBeInstanceOf(GmailAuthError);
  });

  it('throws GmailQuotaError with retry-after on 429', async () => {
    const client = buildMockClient({
      list: vi.fn().mockRejectedValue({
        code: 429,
        message: 'rate limited',
        response: { headers: { 'retry-after': '42' } },
      }),
    });
    try {
      await fetchThreads(client);
      expect.fail('expected throw');
    } catch (err) {
      expect(err).toBeInstanceOf(GmailQuotaError);
      expect((err as GmailQuotaError).retryAfterSeconds).toBe(42);
    }
  });

  it('skips threads with no usable messages but keeps processing the rest', async () => {
    const listMock = vi.fn().mockResolvedValue({
      data: { threads: [{ id: 'thread-empty' }, { id: 'thread-1' }] },
    });
    const getMock = vi.fn().mockImplementation((args: { id: string }) => {
      if (args.id === 'thread-empty') {
        return Promise.resolve({ data: threadWithNoMessages });
      }
      return Promise.resolve({ data: threadWithTwoMessages });
    });
    const client = buildMockClient({ list: listMock, get: getMock });
    const out = await fetchThreads(client);
    expect(out).toHaveLength(1);
    expect(out[0]!.id).toBe('thread-1');
  });

  it('skips threads with null id in list response', async () => {
    const listMock = vi.fn().mockResolvedValue({
      data: { threads: [{ id: null }, { id: 'thread-1' }] },
    });
    const client = buildMockClient({
      list: listMock,
      get: vi.fn().mockResolvedValue({ data: threadWithTwoMessages }),
    });
    const out = await fetchThreads(client);
    expect(out).toHaveLength(1);
  });

  it('translates quota error without retry-after to null retryAfterSeconds', async () => {
    const client = buildMockClient({
      list: vi.fn().mockRejectedValue({ status: 429, message: 'limited' }),
    });
    try {
      await fetchThreads(client);
      expect.fail('expected throw');
    } catch (err) {
      expect(err).toBeInstanceOf(GmailQuotaError);
      expect((err as GmailQuotaError).retryAfterSeconds).toBeNull();
    }
  });

  it('passes through a generic error when status is not 401/403/429', async () => {
    const client = buildMockClient({
      list: vi.fn().mockRejectedValue(new Error('random failure')),
    });
    await expect(fetchThreads(client)).rejects.toThrow('random failure');
  });

  it('translates error thrown from threads.get (not just list)', async () => {
    const client = buildMockClient({
      list: vi
        .fn()
        .mockResolvedValue({ data: { threads: [{ id: 'thread-1' }] } }),
      get: vi.fn().mockRejectedValue({ code: 401, message: 'auth failed' }),
    });
    await expect(fetchThreads(client)).rejects.toBeInstanceOf(GmailAuthError);
  });

  it('falls back to text/html body when text/plain is absent', () => {
    const htmlOnlyPayload = {
      id: 'html-only',
      messages: [
        {
          id: 'm1',
          internalDate: '1745064000000',
          payload: {
            headers: [
              { name: 'From', value: 'a@b.com' },
              { name: 'Subject', value: 'HTML only' },
            ],
            parts: [
              {
                mimeType: 'text/html',
                body: {
                  data: Buffer.from('<p>HTML fallback</p>', 'utf-8')
                    .toString('base64')
                    .replace(/\+/g, '-')
                    .replace(/\//g, '_')
                    .replace(/=+$/, ''),
                },
              },
            ],
          },
        },
      ],
    };
    const result = normaliseThread(htmlOnlyPayload);
    expect(result!.messages[0]!.bodyText).toBe('HTML fallback');
  });

  it('returns empty bodyText when message has no body parts at all', () => {
    const noBodyPayload = {
      id: 'no-body',
      messages: [
        {
          id: 'm1',
          internalDate: '1745064000000',
          payload: {
            headers: [
              { name: 'From', value: 'a@b.com' },
              { name: 'Subject', value: 'No body' },
            ],
          },
        },
      ],
    };
    const result = normaliseThread(noBodyPayload);
    expect(result!.messages[0]!.bodyText).toBe('');
  });

  it('assigns default subject when Subject header is missing', () => {
    const noSubjectPayload = {
      id: 'no-subject',
      messages: [
        {
          id: 'm1',
          internalDate: '1745064000000',
          payload: {
            headers: [{ name: 'From', value: 'a@b.com' }],
            body: { data: '' },
          },
        },
      ],
    };
    const result = normaliseThread(noSubjectPayload);
    expect(result!.subject).toBe('(no subject)');
  });

  it('skips messages with missing or unparseable internalDate', () => {
    const mixedPayload = {
      id: 'mixed',
      messages: [
        {
          id: 'bad',
          internalDate: 'not-a-number',
          payload: {
            headers: [{ name: 'From', value: 'a@b.com' }],
            body: { data: '' },
          },
        },
        {
          id: 'good',
          internalDate: '1745064000000',
          payload: {
            headers: [
              { name: 'From', value: 'a@b.com' },
              { name: 'Subject', value: 'Mixed' },
            ],
            body: { data: '' },
          },
        },
      ],
    };
    const result = normaliseThread(mixedPayload);
    expect(result!.messageCount).toBe(1);
    expect(result!.messages[0]!.id).toBe('good');
  });
});
