/**
 * Shared Gmail API response fixtures for tests.
 * These mirror the shape returned by googleapis v144 for threads.get(format:'full').
 */
import type { GmailThreadPayload } from '../../src/gmail/fetch.js';

export function b64url(s: string): string {
  return Buffer.from(s, 'utf-8')
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

export const threadWithTwoMessages: GmailThreadPayload = {
  id: 'thread-1',
  messages: [
    {
      id: 'msg-1',
      internalDate: '1745064000000', // 2025-04-19T12:00:00Z - older
      snippet: 'First message snippet',
      payload: {
        headers: [
          { name: 'From', value: '"Richard Healy" <richard@example.com>' },
          { name: 'Subject', value: '[n8n Community] [Jobs] Need automation' },
          { name: 'Date', value: 'Sat, 19 Apr 2025 12:00:00 +0000' },
        ],
        body: { data: b64url('<p>First message body</p><br>With line break.') },
      },
    },
    {
      id: 'msg-2',
      internalDate: '1745150400000', // 2025-04-20T12:00:00Z - newer
      snippet: 'Second message snippet',
      payload: {
        headers: [
          { name: 'From', value: 'bob@example.com' },
          { name: 'Subject', value: '[n8n Community] [Jobs] Need automation' },
        ],
        body: {
          data: b64url(
            'Reply body. Visit Topic to respond. To unsubscribe, click here.'
          ),
        },
      },
    },
  ],
};

export const threadWithNoMessages: GmailThreadPayload = {
  id: 'thread-empty',
  messages: [],
};

export const threadWithMultipartBody: GmailThreadPayload = {
  id: 'thread-multipart',
  messages: [
    {
      id: 'msg-multipart',
      internalDate: '1745064000000',
      snippet: 'Multipart snippet',
      payload: {
        headers: [
          { name: 'From', value: 'alice@example.com' },
          { name: 'Subject', value: '[n8n Community] [Jobs] Multipart test' },
        ],
        parts: [
          {
            mimeType: 'text/plain',
            body: { data: b64url('Plain text wins') },
          },
          {
            mimeType: 'text/html',
            body: { data: b64url('<p>HTML backup</p>') },
          },
        ],
      },
    },
  ],
};

export const threadMessagesOutOfOrder: GmailThreadPayload = {
  id: 'thread-ooo',
  messages: [
    {
      id: 'msg-newer',
      internalDate: '1745150400000',
      snippet: 'newer',
      payload: {
        headers: [
          { name: 'From', value: 'x@example.com' },
          { name: 'Subject', value: '[n8n Community] [Jobs] Ordering' },
        ],
        body: { data: b64url('newer body') },
      },
    },
    {
      id: 'msg-older',
      internalDate: '1745064000000',
      snippet: 'older',
      payload: {
        headers: [{ name: 'From', value: 'y@example.com' }],
        body: { data: b64url('older body') },
      },
    },
  ],
};
