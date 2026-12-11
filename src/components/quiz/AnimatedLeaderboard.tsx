import { useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence, animate, useMotionValue, useTransform } from 'framer-motion';
import { Trophy, ChevronUp, ChevronDown } from 'lucide-react';
import { Avatar } from '@/components/quiz/Avatar';
import { cn } from '@/lib/utils';
import type { AvatarData, QuizAnswer, RoomParticipant } from '@/types/quiz';

interface AnimatedLeaderboardProps {
  participants: RoomParticipant[];
  answers: QuizAnswer[];
  sessionNumber: number;
  /** Az éppen lezárt kérdés indexe: ennek a pontjait "kapják meg" animáltan a diákok */
  questionIndex: number;
  limit?: number;
}

/**
 * Ranglista kérdés után, három lépésben:
 *  1. 'before'   – az előző kérdés utáni állás (a mostani kérdés pontjai nélkül)
 *  2. 'counting' – felugrik a most szerzett pont (+X), és a pontszám felpörög
 *  3. 'sorted'   – a sorok animáltan átrendeződnek az új állás szerint (▲/▼ jelzéssel)
 */
type Phase = 'before' | 'counting' | 'sorted';

const BEFORE_MS = 1400;
const COUNT_MS = 1300;

const AnimatedNumber = ({ value }: { value: number }) => {
  const mv = useMotionValue(value);
  const rounded = useTransform(mv, (v) => Math.round(v).toLocaleString('hu-HU'));
  useEffect(() => {
    const controls = animate(mv, value, { duration: COUNT_MS / 1000, ease: 'easeOut' });
    return () => controls.stop();
  }, [mv, value]);
  return <motion.span>{rounded}</motion.span>;
};

export const AnimatedLeaderboard = ({
  participants,
  answers,
  sessionNumber,
  questionIndex,
  limit = 10,
}: AnimatedLeaderboardProps) => {
  const [phase, setPhase] = useState<Phase>('before');

  useEffect(() => {
    setPhase('before');
    const t1 = setTimeout(() => setPhase('counting'), BEFORE_MS);
    const t2 = setTimeout(() => setPhase('sorted'), BEFORE_MS + COUNT_MS + 200);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [questionIndex, sessionNumber]);

  const rows = useMemo(() => {
    const sessionAnswers = answers.filter((a) => (a.session_number || 1) === sessionNumber);
    const base = participants.map((p) => {
      let prevScore = 0;
      let gain = 0;
      for (const a of sessionAnswers) {
        if (a.participant_id !== p.id) continue;
        if (a.question_index === questionIndex) gain += a.score || 0;
        else prevScore += a.score || 0;
      }
      return { participant: p, prevScore, gain, total: prevScore + gain };
    });
    const byName = (a: (typeof base)[number], b: (typeof base)[number]) =>
      a.participant.student_name.localeCompare(b.participant.student_name, 'hu');
    const prevOrder = [...base].sort((a, b) => b.prevScore - a.prevScore || byName(a, b));
    const newOrder = [...base].sort((a, b) => b.total - a.total || byName(a, b));
    const prevRank = new Map(prevOrder.map((r, i) => [r.participant.id, i]));
    const newRank = new Map(newOrder.map((r, i) => [r.participant.id, i]));
    return { prevOrder, newOrder, prevRank, newRank };
  }, [participants, answers, sessionNumber, questionIndex]);

  const sorted = phase === 'sorted';
  const visible = (sorted ? rows.newOrder : rows.prevOrder).slice(0, limit);

  return (
    <div className="w-full max-w-2xl">
      <h2 className="mb-1 text-center font-display text-3xl font-bold flex items-center justify-center gap-3">
        <Trophy className="h-8 w-8 text-accent" /> Ranglista
      </h2>
      <div className="mb-5 h-6 text-center">
        <AnimatePresence mode="wait">
          <motion.p
            key={phase === 'before' ? 'before' : 'after'}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            className="text-sm font-semibold uppercase tracking-wider text-muted-foreground"
          >
            {phase === 'before'
              ? questionIndex === 0 ? 'Kezdő állás' : `Állás a(z) ${questionIndex}. kérdés után`
              : `Állás a(z) ${questionIndex + 1}. kérdés után`}
          </motion.p>
        </AnimatePresence>
      </div>

      <div className="space-y-2.5">
        <AnimatePresence initial={false} mode="popLayout">
          {visible.map((row, i) => {
            const id = row.participant.id;
            const showGain = phase !== 'before';
            const moved = sorted ? (rows.prevRank.get(id) ?? 0) - (rows.newRank.get(id) ?? 0) : 0;
            return (
              <motion.div
                key={id}
                layout
                initial={{ opacity: 0, x: -20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, scale: 0.9 }}
                transition={{
                  layout: { type: 'spring', stiffness: 170, damping: 22 },
                  opacity: { duration: 0.3, delay: phase === 'before' ? i * 0.06 : 0 },
                  x: { duration: 0.3, delay: phase === 'before' ? i * 0.06 : 0 },
                }}
                // Átrendeződéskor a feljebb lépők csúsznak felül; a háttér átlátszatlan, hogy a
                // keresztező sorok ne mosódjanak egymásba (a színezés belső árnyékkal kerül rá)
                style={{ zIndex: moved > 0 ? 10 + moved : 1 }}
                className={cn(
                  'relative flex items-center justify-between rounded-xl border p-3 bg-card transition-colors duration-500',
                  i === 0
                    ? 'border-accent text-lg shadow-[inset_0_0_0_999px_hsl(var(--accent)/0.1)]'
                    : i < 3
                      ? 'border-primary/30 shadow-[inset_0_0_0_999px_hsl(var(--primary)/0.06)]'
                      : 'border-border/60',
                  moved > 0 && 'ring-2 ring-quiz-green/60'
                )}
              >
                <div className="flex items-center gap-4 min-w-0">
                  <span className="font-display text-2xl font-bold text-muted-foreground w-10 shrink-0">{i + 1}.</span>
                  <Avatar avatar={row.participant.avatar as AvatarData} size="sm" className="h-10 w-10 shrink-0" />
                  <span className="font-medium text-lg truncate">{row.participant.student_name}</span>
                  <AnimatePresence>
                    {moved !== 0 && (
                      <motion.span
                        initial={{ opacity: 0, scale: 0, y: moved > 0 ? 8 : -8 }}
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        transition={{ type: 'spring', stiffness: 400, damping: 15, delay: 0.35 }}
                        className={cn(
                          'flex items-center text-sm font-black shrink-0',
                          moved > 0 ? 'text-quiz-green' : 'text-destructive'
                        )}
                      >
                        {moved > 0 ? <ChevronUp className="h-5 w-5" strokeWidth={3} /> : <ChevronDown className="h-5 w-5" strokeWidth={3} />}
                        {Math.abs(moved)}
                      </motion.span>
                    )}
                  </AnimatePresence>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <AnimatePresence>
                    {showGain && row.gain > 0 && (
                      <motion.span
                        initial={{ opacity: 0, scale: 0.3, y: 12 }}
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        exit={{ opacity: 0 }}
                        transition={{ type: 'spring', stiffness: 500, damping: 14, delay: i * 0.05 }}
                        className="rounded-full bg-quiz-green px-2.5 py-0.5 font-display text-sm font-black text-white shadow-lg shadow-quiz-green/30"
                      >
                        +{row.gain.toLocaleString('hu-HU')}
                      </motion.span>
                    )}
                  </AnimatePresence>
                  <div className="flex items-center gap-2 font-display text-xl font-bold text-primary tabular-nums">
                    <Trophy className="h-5 w-5" />
                    <AnimatedNumber value={showGain ? row.total : row.prevScore} />
                  </div>
                </div>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>
    </div>
  );
};
