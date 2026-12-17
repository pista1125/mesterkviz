import { describe, it, expect } from 'vitest';
import { getQuestionIntroMs, getQuestionPhase, QUESTION_SLIDE_MS } from '@/lib/questionIntro';
import { getPodiumTimeline, PODIUM_CEREMONY_MS } from '@/lib/podiumTimeline';

describe('Kérdés-bevezető', () => {
  const reading = (text: string, imageUrl?: string) => getQuestionIntroMs({ text, imageUrl }) - QUESTION_SLIDE_MS;

  it('a kérdés hosszával nő, 1,25 és 3,5 mp között', () => {
    expect(reading('2 + 2 = ?')).toBe(1250);
    expect(reading('a'.repeat(60))).toBe(2550);
    expect(reading('a'.repeat(500))).toBe(3500);
  });

  it('ábránál fél mp-cel hosszabb', () => {
    expect(reading('a'.repeat(60), 'x.svg')).toBe(3050);
  });

  it('a LaTeX- és HTML-jelölés nem számít bele', () => {
    expect(reading('<b>' + 'a'.repeat(40) + '</b>$\\frac{1}{2}$')).toBeLessThan(reading('a'.repeat(50)));
  });

  it('szakaszok: olvasás → felcsúszás → válaszok', () => {
    expect(getQuestionPhase(null, 0)).toBe('reading');
    expect(getQuestionPhase(10_000, 10_000 - QUESTION_SLIDE_MS - 1)).toBe('reading');
    expect(getQuestionPhase(10_000, 10_000 - QUESTION_SLIDE_MS)).toBe('moving');
    expect(getQuestionPhase(10_000, 10_000)).toBe('answers');
  });
});

describe('Eredményhirdetés menetrendje', () => {
  it('három helyezettnél 3 mp szünet van a győztes előtt', () => {
    const t = getPodiumTimeline(3, true);
    expect([t.third, t.second, t.drumrollStart, t.first]).toEqual([0.5, 3.5, 5.5, 8.5]);
  });

  it('kevesebb játékosnál nem várunk a hiányzó helyekre', () => {
    expect(getPodiumTimeline(2, true).second).toBe(0.5);
    expect(getPodiumTimeline(1, true).first).toBe(3.5);
  });

  it('a ranglista gomb csak a győztes neve után jelenik meg', () => {
    const t = getPodiumTimeline(3, true);
    expect(PODIUM_CEREMONY_MS / 1000).toBeGreaterThan(t.first + t.labelOffset);
  });
});
