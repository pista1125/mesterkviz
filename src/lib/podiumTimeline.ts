/** Az eredményhirdetés menetrendje (minden érték másodperc, a dobogó megjelenésétől). */
export interface PodiumTimeline {
  third: number;
  second: number;
  first: number;
  /** Egy helyezetten belül: a dobogó emelkedésének hossza, majd az avatár és a név késleltetése */
  riseDuration: number;
  avatarOffset: number;
  labelOffset: number;
  /** Dobpergés kezdete; null, ha nincs (gyors változat) */
  drumrollStart: number | null;
  /** A győztes felfedése (avatár) – eddig tart a dobpergés */
  winnerReveal: number;
}

const FIRST_STEP = 0.5;
const STEP = 3;
/** Ennyi ideig áll minden az 1. hely előtt (dobpergés) */
const SUSPENSE = 3;

export const getPodiumTimeline = (winnerCount: number, ceremony: boolean): PodiumTimeline => {
  if (!ceremony) {
    const first = winnerCount > 1 ? 2 : 0.2;
    return {
      third: 0, second: 1, first,
      riseDuration: 0.7, avatarOffset: 0.35, labelOffset: 0.55,
      drumrollStart: null, winnerReveal: first + 0.35,
    };
  }
  const avatarOffset = 1;
  const third = FIRST_STEP;
  const second = winnerCount > 2 ? third + STEP : FIRST_STEP;
  // A 2. helyezett felfedése után (2 mp) jön a szünet; egyetlen játékosnál rögtön az elején
  const drumrollStart = winnerCount > 1 ? second + 2 : FIRST_STEP;
  const first = drumrollStart + SUSPENSE;
  return {
    third, second, first,
    riseDuration: 2, avatarOffset, labelOffset: 1.5,
    drumrollStart, winnerReveal: first + avatarOffset,
  };
};

/** Ennyi idő után jelenik meg a „Ranglista megtekintése” gomb */
export const PODIUM_CEREMONY_MS = 12000;
