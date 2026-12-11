import type { MatchingPair } from '@/types/quiz';

export interface MatchingItem {
  id: string;
  text: string;
}

/** Determinisztikus véletlenszám-generátor szövegből (ugyanaz a mag → ugyanaz a sorrend). */
export const seededRandom = (seed: string): (() => number) => {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) {
    h = Math.imul(h ^ seed.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let a = h >>> 0;
  return () => {
    // mulberry32
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

const shuffle = <T,>(items: T[], rand: () => number): T[] => {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
};

/**
 * A párosítás két oszlopának összekeverése úgy, hogy egyetlen helyes pár se kerüljön
 * egymás mellé (egy sorba) – különben a kivetítőre vagy a szomszéd képernyőjére
 * felnézve leolvasható lenne a megoldás.
 */
export const shuffleMatchingColumns = (
  pairs: MatchingPair[],
  rand: () => number = Math.random
): { left: MatchingItem[]; right: MatchingItem[] } => {
  const left = shuffle(pairs.map((p) => ({ id: p.id, text: p.left })), rand);
  const rightItems = pairs.map((p) => ({ id: p.id, text: p.right }));
  let right = shuffle(rightItems, rand);
  if (pairs.length >= 2) {
    const aligned = () => right.some((r, i) => r.id === left[i].id);
    for (let tries = 0; tries < 100 && aligned(); tries++) right = shuffle(rightItems, rand);
    // Biztos ami biztos: ha a véletlen nem hozott jó sorrendet, eggyel elforgatjuk a bal oldalhoz képest
    if (aligned()) right = left.map((_, i) => rightItems.find((r) => r.id === left[(i + 1) % left.length].id)!);
  }
  return { left, right };
};
