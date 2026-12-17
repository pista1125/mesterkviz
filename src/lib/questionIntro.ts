import { useEffect, useState } from 'react';
import type { QuizQuestion } from '@/types/quiz';

/**
 * Kérdés-bevezető: a kérdés először egyedül, középen látszik (olvasási idő), aztán felcsúszik
 * a helyére, és csak ezután jelennek meg a válaszok. Az óra a válaszok megjelenésekor indul.
 *
 * A bevezető hosszát a tanári gép számolja ki és írja a szobába, így minden eszköz ugyanakkor
 * vált, és a szerveres pontozás is le tudja vonni a válaszidőből.
 */

/** A felcsúszás hossza – a bevezető utolsó szakasza */
export const QUESTION_SLIDE_MS = 600;

const READ_BASE_MS = 1500;
const READ_PER_CHAR_MS = 60;
const READ_IMAGE_MS = 1000;
const READ_MIN_MS = 2500;
const READ_MAX_MS = 7000;

/** A kérdés olvasható hossza: HTML-jelölés és LaTeX-parancsok nélkül */
const readableLength = (text: string): number =>
  text
    .replace(/<[^>]*>/g, ' ')
    .replace(/\\[a-zA-Z]+/g, ' ')
    .replace(/[$\\{}^_]/g, '')
    .replace(/\s+/g, ' ')
    .trim().length;

/** A teljes bevezető hossza (olvasás + felcsúszás) ms-ban */
export const getQuestionIntroMs = (question: Pick<QuizQuestion, 'text' | 'imageUrl'> | null | undefined): number => {
  if (!question) return 0;
  const reading =
    READ_BASE_MS + readableLength(question.text || '') * READ_PER_CHAR_MS + (question.imageUrl ? READ_IMAGE_MS : 0);
  return Math.round(Math.min(READ_MAX_MS, Math.max(READ_MIN_MS, reading))) + QUESTION_SLIDE_MS;
};

/** reading: csak a kérdés, középen · moving: felcsúszik · answers: látszanak a válaszok, megy az óra */
export type QuestionPhase = 'reading' | 'moving' | 'answers';

export const getQuestionPhase = (startAt: number | null, now: number): QuestionPhase => {
  if (startAt === null) return 'reading';
  if (now >= startAt) return 'answers';
  return now >= startAt - QUESTION_SLIDE_MS ? 'moving' : 'reading';
};

/** Az aktuális szakasz; a váltások pillanatában magától újrarajzol (időkorlát nélküli kvíznél is). */
export const useQuestionPhase = (startAt: number | null): QuestionPhase => {
  const [, rerender] = useState(0);
  useEffect(() => {
    if (startAt === null) return;
    const timers = [startAt - QUESTION_SLIDE_MS, startAt]
      .map((at) => at - Date.now())
      .filter((ms) => ms > 0)
      // +15 ms: az időzítő ne tüzelhessen egy hajszállal a váltás előtt
      .map((ms) => setTimeout(() => rerender((n) => n + 1), ms + 15));
    return () => timers.forEach(clearTimeout);
  }, [startAt]);
  return getQuestionPhase(startAt, Date.now());
};

/** A következő kérdés ábrájának előtöltése, hogy a bevezető elején már látsszon */
export const usePreloadImage = (url: string | null | undefined) => {
  useEffect(() => {
    if (!url) return;
    const img = new Image();
    img.src = url;
  }, [url]);
};
