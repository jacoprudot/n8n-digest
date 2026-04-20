import { describe, expect, it } from 'vitest';
import { detectLanguage, isReplyOnly } from '../src/classify/heuristic.js';
import type { ThreadRaw } from '../src/gmail/types.js';

function buildThread(body: string): ThreadRaw {
  return {
    id: 'test-thread',
    subject: 'Test',
    firstMessageDate: '2026-04-20T10:00:00Z',
    lastMessageDate: '2026-04-20T10:00:00Z',
    messageCount: 1,
    messages: [
      {
        id: 'm1',
        date: '2026-04-20T10:00:00Z',
        sender: 'user@example.com',
        senderName: null,
        bodyText: body,
        snippet: body.slice(0, 50),
      },
    ],
  };
}

describe('isReplyOnly', () => {
  it('returns true for empty body', () => {
    expect(isReplyOnly(buildThread(''))).toBe(true);
  });

  it('returns true for body containing only an email address', () => {
    expect(isReplyOnly(buildThread('alice@example.com'))).toBe(true);
  });

  it('returns true for short "I can help" style reply', () => {
    expect(isReplyOnly(buildThread('I can help with this. DM me.'))).toBe(true);
  });

  it('returns true for short "interested" reply', () => {
    expect(isReplyOnly(buildThread("I'm interested. Let's discuss."))).toBe(true);
  });

  it('returns false for a substantial job description', () => {
    const body =
      'We are a recruitment agency based in the Netherlands. We need an automation engineer to build n8n workflows for our internal tooling. Budget is $75-125/hr, 20h/week, ongoing.';
    expect(isReplyOnly(buildThread(body))).toBe(false);
  });

  it('returns false for short but non-reply body', () => {
    // Short but looks like a real (if terse) job
    const body = 'Need n8n developer for 3-week contract. $3K fixed. Remote.';
    expect(isReplyOnly(buildThread(body))).toBe(false);
  });

  it('returns true when thread has no messages at all', () => {
    const empty: ThreadRaw = {
      id: 'empty',
      subject: 'Nothing',
      firstMessageDate: '2026-04-20T10:00:00Z',
      lastMessageDate: '2026-04-20T10:00:00Z',
      messageCount: 0,
      messages: [],
    };
    expect(isReplyOnly(empty)).toBe(true);
  });
});

describe('detectLanguage', () => {
  it('returns en as default for short or ambiguous input', () => {
    expect(detectLanguage('')).toBe('en');
    expect(detectLanguage('hello')).toBe('en');
    expect(detectLanguage('short text')).toBe('en');
  });

  it('detects Spanish via common markers', () => {
    expect(
      detectLanguage(
        'Hola, estamos buscando un desarrollador para un proyecto de automatización de procesos internos en nuestra empresa.'
      )
    ).toBe('es');
  });

  it('detects Portuguese via common markers', () => {
    expect(
      detectLanguage(
        'Olá, estamos a procura de um desenvolvedor para nosso projecto de automação dentro da empresa.'
      )
    ).toBe('pt');
  });

  it('detects French via common markers', () => {
    expect(
      detectLanguage(
        'Bonjour, nous sommes une entreprise qui recherche un développeur pour un besoin urgent. Cordialement.'
      )
    ).toBe('fr');
  });

  it('detects Russian via Cyrillic characters', () => {
    expect(
      detectLanguage(
        'Привет, нам нужен разработчик на n8n для долгосрочного проекта. Опыт с API обязателен.'
      )
    ).toBe('ru');
  });

  it('detects German via common markers', () => {
    expect(
      detectLanguage(
        'Hallo, wir suchen einen Entwickler für unser Unternehmen. Wir brauchen jemanden mit n8n Erfahrung. Grüße.'
      )
    ).toBe('de');
  });

  it('falls through to en when no marker matches', () => {
    expect(
      detectLanguage(
        'This is a long text in English with various words and no special language markers present.'
      )
    ).toBe('en');
  });
});
