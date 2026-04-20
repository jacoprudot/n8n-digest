import { describe, expect, it } from 'vitest';
import {
  parseFromHeader,
  sortMessagesAscending,
  stripBody,
} from '../src/gmail/parse.js';

describe('stripBody', () => {
  it('returns empty string for empty input', () => {
    expect(stripBody('')).toBe('');
  });

  it('strips basic HTML tags', () => {
    expect(stripBody('<p>Hello</p>')).toBe('Hello');
  });

  it('converts <br> to newlines', () => {
    expect(stripBody('a<br>b<br/>c')).toBe('a\nb\nc');
  });

  it('converts </p> and </div> to newlines', () => {
    expect(stripBody('<p>one</p><p>two</p>')).toBe('one\ntwo');
  });

  it('decodes common HTML entities', () => {
    expect(stripBody('A&nbsp;&amp;&nbsp;B')).toBe('A & B');
    expect(stripBody('&quot;hi&quot; &#39;there&#39;')).toBe('"hi" \'there\'');
    expect(stripBody('&mdash;')).toBe('—');
  });

  it('strips the "Visit Topic to respond" forum footer', () => {
    const input = 'Real message body. Visit Topic to respond. To unsubscribe click here.';
    const output = stripBody(input);
    expect(output).toContain('Real message body');
    expect(output).not.toContain('Visit Topic');
    expect(output).not.toContain('unsubscribe');
  });

  it('strips the "To unsubscribe" footer even when "Visit Topic" is absent', () => {
    expect(stripBody('Hello. To unsubscribe from these emails, click here.')).toBe(
      'Hello.'
    );
  });

  it('collapses whitespace without destroying paragraphs', () => {
    const input = 'Line one\n\n\n\nLine two   with   spaces';
    expect(stripBody(input)).toBe('Line one\n\nLine two with spaces');
  });

  it('trims leading and trailing whitespace', () => {
    expect(stripBody('   hello   ')).toBe('hello');
  });
});

describe('parseFromHeader', () => {
  it('handles bare email address', () => {
    expect(parseFromHeader('alice@example.com')).toEqual({
      sender: 'alice@example.com',
      senderName: null,
    });
  });

  it('handles quoted name with bracketed email', () => {
    expect(parseFromHeader('"Alice Example" <alice@example.com>')).toEqual({
      sender: 'alice@example.com',
      senderName: 'Alice Example',
    });
  });

  it('handles unquoted name with bracketed email', () => {
    expect(parseFromHeader('Alice Example <alice@example.com>')).toEqual({
      sender: 'alice@example.com',
      senderName: 'Alice Example',
    });
  });

  it('normalises sender to lowercase', () => {
    expect(parseFromHeader('<Alice@Example.COM>').sender).toBe('alice@example.com');
  });

  it('returns empty sender for empty input', () => {
    expect(parseFromHeader('')).toEqual({ sender: '', senderName: null });
  });

  it('returns null senderName when name portion is blank', () => {
    expect(parseFromHeader('<alice@example.com>').senderName).toBeNull();
  });
});

describe('sortMessagesAscending', () => {
  it('sorts ascending by ISO date', () => {
    const input = [
      { id: 'b', date: '2026-04-20T10:00:00Z' },
      { id: 'a', date: '2026-04-18T10:00:00Z' },
      { id: 'c', date: '2026-04-21T10:00:00Z' },
    ];
    expect(sortMessagesAscending(input).map((m) => m.id)).toEqual(['a', 'b', 'c']);
  });

  it('returns empty array for empty input', () => {
    expect(sortMessagesAscending([])).toEqual([]);
  });

  it('preserves input order for tied dates', () => {
    const input = [
      { id: 'first', date: '2026-04-20T10:00:00Z' },
      { id: 'second', date: '2026-04-20T10:00:00Z' },
    ];
    expect(sortMessagesAscending(input).map((m) => m.id)).toEqual([
      'first',
      'second',
    ]);
  });

  it('does not mutate input array', () => {
    const input = [
      { id: 'b', date: '2026-04-20T10:00:00Z' },
      { id: 'a', date: '2026-04-18T10:00:00Z' },
    ];
    const copy = [...input];
    sortMessagesAscending(input);
    expect(input).toEqual(copy);
  });

  it('handles malformed dates without throwing', () => {
    const input = [
      { id: 'a', date: 'not-a-date' },
      { id: 'b', date: '2026-04-20T10:00:00Z' },
    ];
    expect(() => sortMessagesAscending(input)).not.toThrow();
  });
});
