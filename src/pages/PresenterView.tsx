import { useEffect, useState, useCallback, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';
import { motion, AnimatePresence } from 'framer-motion';
import { Play, Square, SkipForward, Maximize, Minimize, Users, Trophy, BarChart3, Clock, UserCircle, Infinity as LucideInfinity } from 'lucide-react';
import { type Room, type Quiz, type QuizQuestion, type RoomParticipant, type QuizAnswer, type AvatarData, MATCHING_PAIR_COLORS, ANSWER_COLORS, isRoomUnlimitedTime, getQuestionEffectiveTimeLimit } from '@/types/quiz';
import { Avatar } from '@/components/quiz/Avatar';
import { Podium } from '@/components/quiz/Podium';
import { ReactionDisplay } from '@/components/quiz/ReactionDisplay';
import { MathRenderer } from '@/components/quiz/MathRenderer';
import { SubmarineGame } from '@/components/quiz/SubmarineGame';
import { QuestionResultsChart } from '@/components/quiz/QuestionResultsChart';
import { QRCodeDisplay } from '@/components/quiz/QRCodeDisplay';
import { cn } from '@/lib/utils';
import {
  getRoomById,
  getQuizById,
  getRoomParticipants,
  getRoomAnswers,
  subscribeToRoom,
  subscribeToParticipants,
  subscribeToAnswers,
  updateRoom,
  kickParticipant,
  startRoomQuiz,
  goToQuestion,
} from '@/services/db';
import { useRoomAuthority } from '@/hooks/useRoomAuthority';
import { syncServerClock, isServerClockSynced } from '@/lib/serverClock';
import { getQuestionStartLocal, useNow } from '@/lib/questionTimer';
import { getQuestionIntroMs, QUESTION_SLIDE_MS, useQuestionPhase, usePreloadImage } from '@/lib/questionIntro';
import { PODIUM_CEREMONY_MS } from '@/lib/podiumTimeline';
import { ConnectionBanner } from '@/components/quiz/ConnectionBanner';
import { CorrectMark } from '@/components/quiz/AnswerMarks';
import { AnimatedLeaderboard } from '@/components/quiz/AnimatedLeaderboard';
import { shuffleMatchingColumns, seededRandom } from '@/lib/matchingShuffle';

const COLORS = ANSWER_COLORS;

const PresenterView = () => {
  const { id } = useParams();
  const { user, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const [room, setRoom] = useState<Room | null>(null);
  const [quiz, setQuiz] = useState<Quiz | null>(null);
  const [participants, setParticipants] = useState<RoomParticipant[]>([]);
  const [answers, setAnswers] = useState<QuizAnswer[]>([]);
  const [loading, setLoading] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showLeaderboard, setShowLeaderboard] = useState(false);
  const [showRanglistaCompleted, setShowRanglistaCompleted] = useState(false);
  const [showStartCountdown, setShowStartCountdown] = useState(false);
  const [countdownValue, setCountdownValue] = useState(3);
  const [fromCache, setFromCache] = useState(false);
  const [clockSynced, setClockSynced] = useState(isServerClockSynced());

  const fetchRoomData = useCallback(async () => {
    if (!id || !user) return;
    try {
      const roomData = await getRoomById(id);
      if (!roomData) { navigate('/dashboard'); return; }

      setRoom(roomData);

      const [quizData, partData, ansData] = await Promise.all([
        getQuizById(roomData.quiz_id),
        getRoomParticipants(id),
        getRoomAnswers(id, roomData.session_number),
      ]);

      if (quizData) setQuiz(quizData);
      if (partData) setParticipants(partData.filter((p) => p.is_active));
      if (ansData) setAnswers(ansData);
    } catch (err: any) {
      console.error('Error fetching presenter view data:', err);
    } finally {
      setLoading(false);
    }
  }, [id, user, navigate]);

  useEffect(() => {
    if (!authLoading && !user) navigate('/auth');
  }, [user, authLoading, navigate]);

  useEffect(() => { fetchRoomData(); }, [fetchRoomData]);

  // Szerveridő-szinkron (a kérdés lejárta szerveridőhöz kötött)
  useEffect(() => {
    if (!user) return;
    const sync = () => syncServerClock().then(() => setClockSynced(isServerClockSynced()));
    sync();
    const onVis = () => { if (document.visibilityState === 'visible') sync(); };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [user]);

  // Real-time
  useEffect(() => {
    if (!id) return;
    const unsubRoom = subscribeToRoom(id, (updatedRoom) => {
      if (updatedRoom) {
        setRoom((prev) => {
          // Csak kérdésváltáskor / állapotváltáskor zárjuk be a ranglistát,
          // ne minden szoba-frissítésnél (az összesítők is a szobába íródnak)
          if (!prev || prev.current_question_index !== updatedRoom.current_question_index || prev.status !== updatedRoom.status) {
            setShowLeaderboard(false);
          }
          return updatedRoom;
        });
      }
    }, setFromCache);

    const unsubParts = subscribeToParticipants(id, (updatedParts) => {
      setParticipants(updatedParts.filter((p) => p.is_active));
    });

    const unsubAnswers = subscribeToAnswers(id, room?.session_number, (updatedAnswers) => {
      setAnswers(updatedAnswers);
    });

    return () => {
      unsubRoom();
      unsubParts();
      unsubAnswers();
    };
  }, [id, room?.session_number]);

  const answersForCurrentQ = answers.filter(
    (a) => a.question_index === room?.current_question_index && (a.session_number || 1) === (room?.session_number || 1)
  );
  // "Hány diák válaszolt / mindenki válaszolt-e" – csak az online diákokat számolva,
  // és az eredményt a szobába is beírja a diákok telefonjai számára.
  const authority = useRoomAuthority(room, participants, answers, !!user && room?.status !== 'completed');
  const totalParticipants = participants.length;
  const allAnswered = room?.status === 'active' && authority.allAnswered;

  // Időzítő: a szerveren rögzített kérdésindulásból számolva (mindenkinél ugyanaz)
  const [localStart, setLocalStart] = useState<{ key: string; at: number } | null>(null);
  const questionKey = `${room?.session_number || 1}:${room?.current_question_index ?? 0}`;
  const timerActive = room?.status === 'active' && !showStartCountdown && room?.game_mode !== 'submarine';
  const introMs = room?.question_intro_ms || 0;
  useEffect(() => {
    if (timerActive) setLocalStart({ key: questionKey, at: Date.now() + introMs });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timerActive, questionKey]);
  const hasTimeLimitNow = !isRoomUnlimitedTime(room);
  const currentQ = quiz?.questions[room?.current_question_index ?? 0];
  const timeLimitSec = currentQ ? getQuestionEffectiveTimeLimit(room, currentQ) : 15;
  const startAt = (clockSynced ? getQuestionStartLocal(room) : null) ?? (localStart?.key === questionKey ? localStart.at : null);
  // Bevezető: előbb csak a kérdés középen, aztán felcsúszik, végül jönnek a válaszok
  const introPhase = useQuestionPhase(startAt);
  usePreloadImage(quiz?.questions[room?.status === 'active' ? room.current_question_index + 1 : 0]?.imageUrl);
  const nowMs = useNow(500, !!timerActive && hasTimeLimitNow);
  const timer = !hasTimeLimitNow
    ? 999
    : allAnswered
      ? 0
      : startAt === null
        ? timeLimitSec
        : Math.min(timeLimitSec, Math.max(0, Math.ceil((startAt + timeLimitSec * 1000 - nowMs) / 1000)));

  // Párosítás: a kivetítőn is keverten jelenjenek meg az elemek (különben a megoldás leolvasható).
  // A mag a szobához és a kérdéshez kötött, így frissítéskor sem ugrál a sorrend.
  const matchingColumns = useMemo(() => {
    if (currentQ?.type !== 'matching' || !currentQ.pairs?.length) return null;
    const seed = `${room?.id}:${room?.session_number || 1}:${room?.current_question_index ?? 0}:${currentQ.id}`;
    return shuffleMatchingColumns(currentQ.pairs, seededRandom(seed));
  }, [currentQ, room?.id, room?.session_number, room?.current_question_index]);

  // Show Ranglista button after podium animation when completed
  useEffect(() => {
    if (!room || room.status !== 'completed') return;
    setShowRanglistaCompleted(false);
    const t = setTimeout(() => setShowRanglistaCompleted(true), PODIUM_CEREMONY_MS);
    return () => clearTimeout(t);
  }, [room?.status]);

  const toggleFullscreen = async () => {
    if (!document.fullscreenElement) {
      await document.documentElement.requestFullscreen();
      setIsFullscreen(true);
    } else {
      await document.exitFullscreen();
      setIsFullscreen(false);
    }
  };

  useEffect(() => {
    const handler = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', handler);
    return () => document.removeEventListener('fullscreenchange', handler);
  }, []);

  const startQuiz = async () => {
    if (!room) return;
    setShowStartCountdown(true);
    setCountdownValue(3);
    
    // Start countdown timer onscreen
    const cdInterval = setInterval(() => {
      setCountdownValue(prev => {
        if (prev <= 1) {
          clearInterval(cdInterval);
          setTimeout(() => setShowStartCountdown(false), 1000);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    try {
      await startRoomQuiz(room.id, room.game_mode === 'submarine' ? 0 : getQuestionIntroMs(quiz?.questions[0]));
      toast.success('Kvíz elindítva!');
    } catch (err: any) {
      toast.error('Hiba az indításkor: ' + err.message);
    }
  };

  const nextQuestion = async () => {
    if (!room || !quiz) return;
    const nextIndex = room.current_question_index + 1;
    try {
      if (nextIndex >= quiz.questions.length) {
        await updateRoom(room.id, { status: 'completed', ended_at: new Date().toISOString() });
        toast.success('Kvíz befejezve!');
        return;
      }
      await goToQuestion(room.id, nextIndex, getQuestionIntroMs(quiz.questions[nextIndex]));
      setShowLeaderboard(false);
    } catch (err: any) {
      toast.error('Hiba a kérdésváltáskor: ' + err.message);
    }
  };

  const endQuiz = async () => {
    if (!room) return;
    try {
      await updateRoom(room.id, { status: 'completed', ended_at: new Date().toISOString() });
      toast.success('Kvíz befejezve!');
    } catch (err: any) {
      toast.error('Hiba a leállításkor: ' + err.message);
    }
  };

  const handleKickParticipant = async (participantId: string) => {
    try {
      await kickParticipant(participantId);
      toast.success('Résztvevő eltávolítva');
      setParticipants(prev => prev.filter(p => p.id !== participantId));
    } catch (error: any) {
      toast.error('Hiba a résztvevő kitiltásakor');
    }
  };

  const getLeaderboard = () => {
    const sessionAnswers = answers.filter((a) => (a as any).session_number === (room?.session_number || 1));
    return participants.map((p) => {
      const sa = sessionAnswers.filter((a) => a.participant_id === p.id);
      const totalScore = sa.reduce((sum, a) => sum + ((a as any).score || 0), 0);
      const correctCount = sa.filter((a) => a.is_correct).length;
      return { ...p, totalScore, correctCount };
    }).sort((a, b) => b.totalScore - a.totalScore);
  };

  if (authLoading || loading || !room || !quiz) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <p className="text-muted-foreground">Betöltés...</p>
      </div>
    );
  }

  const currentQuestion: QuizQuestion | undefined = quiz.questions[room.current_question_index];
  const leaderboard = getLeaderboard();
  const hasTimeLimit = !isRoomUnlimitedTime(room);
  const showResults = (hasTimeLimit && timer === 0) || allAnswered;
  const phase = showResults || (introMs === 0 && startAt === null) ? 'answers' : introPhase;
  const compactQuestion = showResults && !!currentQuestion?.imageUrl;

  return (
    <div className="flex min-h-screen flex-col bg-background relative overflow-hidden bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-blue-900/40 via-background to-[#030712]">
      {/* Ambient glowing blobs for premium game show aesthetic */}
      <div className="pointer-events-none absolute -top-40 left-1/2 -translate-x-1/2 w-[800px] h-[500px] bg-blue-500/15 blur-[140px] rounded-full" />
      <div className="pointer-events-none absolute -bottom-32 -right-32 w-[600px] h-[450px] bg-indigo-600/10 blur-[130px] rounded-full" />

      {/* Top bar */}
      <div className="flex items-center justify-between border-b border-border/70 bg-card/85 backdrop-blur-md px-4 py-2.5 z-10 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="font-display text-2xl font-black tracking-widest text-primary drop-shadow-[0_0_15px_rgba(37,99,235,0.4)]">{room.code}</div>
          <Badge variant={room.status === 'active' ? 'default' : 'outline'}>
            {room.status === 'waiting' ? 'Várakozik' : room.status === 'active' ? 'Aktív' : 'Befejezett'}
          </Badge>
          <div className="flex items-center gap-1.5 text-sm text-muted-foreground font-semibold">
            <Users className="h-4 w-4 text-secondary" />
            {totalParticipants}
          </div>
        </div>
        <div className="flex items-center gap-2">
          {room.status === 'waiting' && (
            <Button onClick={startQuiz} disabled={totalParticipants === 0}>
              <Play className="mr-2 h-4 w-4" /> Indítás
            </Button>
          )}
          {room.status === 'active' && (
            <>
              <Button variant="outline" onClick={() => setShowLeaderboard(!showLeaderboard)}>
                <BarChart3 className="mr-2 h-4 w-4" />
                {showLeaderboard ? 'Kérdés' : 'Ranglista'}
              </Button>
              <Button onClick={nextQuestion}>
                <SkipForward className="mr-2 h-4 w-4" />
                {room.current_question_index + 1 >= quiz.questions.length ? 'Befejezés' : 'Következő'}
              </Button>
              <Button variant="destructive" size="sm" onClick={endQuiz}>
                <Square className="h-4 w-4" />
              </Button>
            </>
          )}
          <Button variant="ghost" size="sm" onClick={toggleFullscreen}>
            {isFullscreen ? <Minimize className="h-4 w-4" /> : <Maximize className="h-4 w-4" />}
          </Button>
        </div>
      </div>

      {/* Main content */}
      <div className="flex flex-1 items-center justify-center p-4">
        <AnimatePresence mode="wait">
          {room.status === 'waiting' && (
            <motion.div key="waiting" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="w-full max-w-5xl self-start">
              {/* Kompakt csatlakozási sáv: a hely nagy része a belépő diákoké. A QR-kódra kattintva kinagyítható. */}
              <div className="mx-auto mb-6 flex w-fit flex-col sm:flex-row items-center justify-center gap-4 sm:gap-8 bg-card/60 backdrop-blur-md px-6 py-3 rounded-2xl border border-primary/20 shadow-xl">
                <div className="text-center sm:text-left space-y-0.5">
                  <span className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Csatlakozási Szobakód</span>
                  <div className="font-display text-4xl md:text-5xl font-black tracking-widest text-primary drop-shadow-[0_0_15px_rgba(37,99,235,0.35)]">
                    {room.code}
                  </div>
                  <p className="text-sm text-muted-foreground font-semibold">
                    Várakozás a diákokra... ({participants.length} csatlakozott)
                  </p>
                </div>

                <div className="shrink-0 flex flex-col items-center">
                  <QRCodeDisplay code={room.code} size={72} className="gap-1.5" />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 pl-4 pr-4">
                <AnimatePresence>
                  {participants.map((p, i) => (
                    <motion.div
                      key={p.id}
                      initial={{ opacity: 0, scale: 0.5, y: 20 }}
                      animate={{ opacity: 1, scale: 1, y: 0 }}
                      exit={{ opacity: 0, scale: 0.5 }}
                      transition={{ delay: i * 0.05 }}
                      className="flex flex-col items-center gap-2 rounded-xl bg-card p-4 shadow-sm border border-border/50"
                    >
                      <div className="relative group">
                        <Avatar avatar={p.avatar as AvatarData} size="md" />
                        <Button
                          variant="destructive"
                          size="icon"
                          className="absolute -top-2 -right-2 h-6 w-6 rounded-full opacity-0 group-hover:opacity-100 transition-opacity"
                          onClick={() => handleKickParticipant(p.id)}
                        >
                          <span className="text-xs">✕</span>
                        </Button>
                      </div>
                      <span className="font-display font-bold text-sm truncate w-full text-center">
                        {p.student_name}
                      </span>
                    </motion.div>
                  ))}
                </AnimatePresence>
              </div>

              {participants.length === 0 && (
                <div className="flex flex-col items-center justify-center py-20 text-muted-foreground gap-4">
                  <UserCircle className="h-16 w-16 opacity-20" />
                  <p>Még nem csatlakozott senki</p>
                </div>
              )}
            </motion.div>
          )}

          {room.status === 'active' && showLeaderboard && (
            <motion.div key="leaderboard" initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} className="w-full max-w-2xl">
              <AnimatedLeaderboard
                participants={participants}
                answers={answers}
                sessionNumber={room.session_number || 1}
                questionIndex={room.current_question_index}
              />
            </motion.div>
          )}

          {room.status === 'active' && showStartCountdown && (
            <motion.div
              key="countdown"
              initial={{ opacity: 0, scale: 0.8 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 1.2 }}
              className="flex flex-col items-center justify-center text-center"
            >
              <h2 className="text-4xl md:text-6xl font-black mb-12 text-primary">{quiz.title}</h2>
              <div className="relative">
                <AnimatePresence mode="wait">
                  <motion.div
                    key={countdownValue}
                    initial={{ opacity: 0, scale: 2 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0 }}
                    className="text-[12rem] md:text-[18rem] font-black leading-none text-primary"
                  >
                    {countdownValue > 0 ? countdownValue : 'RAJT!'}
                  </motion.div>
                </AnimatePresence>
              </div>
            </motion.div>
          )}

          {room.status === 'active' && !showLeaderboard && !showStartCountdown && (
            room.game_mode === 'submarine' ? (
              <motion.div key="submarine-game" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="w-full h-full max-w-6xl">
                <SubmarineGame 
                  room={room} 
                  participants={participants} 
                  onEnd={endQuiz}
                />
              </motion.div>
            ) : currentQuestion ? (
              <motion.div key={`q-${room.current_question_index}`} initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className={cn('w-full max-w-4xl', phase !== 'reading' && 'self-start pt-2')}>
              {/* Bevezető alatt nagyobb, és mivel a válaszok még nincsenek kirakva, középen áll */}
              <motion.div
                layout="position"
                layoutDependency={phase}
                initial={false}
                animate={{ scale: phase === 'reading' ? 1.12 : 1 }}
                transition={{ duration: QUESTION_SLIDE_MS / 1000, ease: 'easeInOut' }}
              >
              {/* Timer and progress */}
              <div className="mb-4 flex items-center justify-between">
                <span className="font-display text-lg text-blue-200/90 font-bold">
                  {room.current_question_index + 1} / {quiz.questions.length}
                </span>
                <div className={`flex items-center gap-2 font-display text-3xl font-black ${hasTimeLimit && timer <= 5 ? 'text-destructive animate-pulse' : 'text-foreground'}`}>
                  <Clock className="h-7 w-7 text-secondary" />
                  {hasTimeLimit ? `${timer}s` : <LucideInfinity className="h-7 w-7 text-primary" />}
                </div>
                <span className="text-sm text-blue-200/80 font-semibold">
                  {authority.answered}/{authority.total} válaszolt
                </span>
              </div>

              {/* Question – az eredmény mutatásakor képes kérdésnél összehúzzuk (kép a szöveg mellé,
                  kisebben), hogy a diagram és a válaszok is kiférjenek egy képernyőre */}
              <div
                className={cn(
                  'rounded-2xl bg-card/95 backdrop-blur-md shadow-2xl border border-primary/20 transition-all duration-500',
                  compactQuestion ? 'mb-3 p-4 flex items-center gap-5 text-left' : 'mb-6 p-6 text-center'
                )}
              >
                <h2
                  className={cn(
                    'font-display text-xl font-bold text-card-foreground leading-snug',
                    compactQuestion ? 'flex-1 md:text-2xl' : 'md:text-3xl'
                  )}
                >
                  <MathRenderer text={currentQuestion.text} />
                </h2>
                {currentQuestion.imageUrl && (
                  <img
                    src={currentQuestion.imageUrl}
                    alt="Kérdés kép"
                    className={cn(
                      'rounded-xl object-contain shadow-md transition-all duration-500',
                      compactQuestion ? 'max-h-32 max-w-[35%] shrink-0' : 'mx-auto mt-6 max-h-64'
                    )}
                  />
                )}
              </div>

              </motion.div>

              {/* Felcsúszás közben a válaszok már foglalják a helyüket, de még nem látszanak */}
              {phase !== 'reading' && (
              <motion.div
                className={cn(phase === 'moving' && 'invisible')}
                initial={false}
                animate={phase === 'answers' ? { opacity: 1, y: 0 } : { opacity: 0, y: 20 }}
                transition={{ duration: 0.35 }}
              >
              {/* Results Chart */}
              <QuestionResultsChart
                question={currentQuestion}
                answers={answersForCurrentQ}
                showResults={showResults}
                compact={compactQuestion}
              />

              {/* Multiple Choice Answers */}
              {currentQuestion.type === 'multiple-choice' && (
                <div className="grid gap-4 sm:grid-cols-2">
                  {currentQuestion.options.map((opt, i) => {
                    const color = COLORS[i % COLORS.length];
                    const isCorrect = opt.isCorrect;
                    const showCorrect = showResults;

                    return (
                      <motion.div
                        key={opt.id}
                        initial={false}
                        animate={{
                          scale: showCorrect && isCorrect ? 1.04 : 1,
                          boxShadow: showCorrect && isCorrect ? '0 0 20px rgba(34, 197, 94, 0.5)' : 'none'
                        }}
                        className={cn(
                          'flex items-center justify-between rounded-xl text-primary-foreground transition-all',
                          compactQuestion ? 'p-3' : 'p-4',
                          // Felfedéskor is a saját színén marad, a helyes kiemelést és zöld pipát kap
                          showCorrect
                            ? isCorrect ? `${color.bg} ring-4 ring-quiz-green z-10` : `${color.bg} opacity-30`
                            : color.bg
                        )}
                      >
                        <div className="flex items-center gap-3">
                          <span className="text-2xl">{color.icon}</span>
                          <span className="text-lg font-bold">
                            <MathRenderer text={opt.text || `Válasz ${i + 1}`} />
                          </span>
                        </div>
                        {showCorrect && isCorrect && <CorrectMark />}
                      </motion.div>
                    );
                  })}
                </div>
              )}

              {/* Text Input Waiting State */}
              {currentQuestion.type === 'text-input' && !showResults && (
                <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
                  <div className="h-14 w-14 rounded-2xl bg-primary/10 flex items-center justify-center text-primary mb-3 shadow-inner">
                    <span className="text-2xl animate-pulse">✍️</span>
                  </div>
                  <p className="font-semibold text-lg text-foreground/80">A diákok válaszolnak...</p>
                  <p className="text-xs text-muted-foreground mt-1">A beküldött válaszok az idő lejárta után jelennek meg</p>
                </div>
              )}

              {/* Matching Answers – kérdés közben keverve (és egy helyes pár sem kerül egy sorba);
                  az eredménynél a párok animáltan egymás mellé rendeződnek, azonos színnel */}
              {currentQuestion.type === 'matching' && (() => {
                const pairs = currentQuestion.pairs || [];
                const pairIndex = new Map(pairs.map((p, idx) => [p.id, idx]));
                const leftItems = showResults || !matchingColumns
                  ? pairs.map((p) => ({ id: p.id, text: p.left }))
                  : matchingColumns.left;
                const rightItems = showResults || !matchingColumns
                  ? pairs.map((p) => ({ id: p.id, text: p.right }))
                  : matchingColumns.right;
                const renderItem = (item: { id: string; text: string }, side: 'left' | 'right') => {
                  const idx = pairIndex.get(item.id) ?? 0;
                  const color = MATCHING_PAIR_COLORS[idx % MATCHING_PAIR_COLORS.length];
                  return (
                    <motion.div
                      key={item.id}
                      layout
                      transition={{ layout: { type: 'spring', stiffness: 160, damping: 22 } }}
                      className={cn(
                        'relative rounded-xl border bg-card p-4 text-center font-bold shadow-sm transition-colors duration-500',
                        showResults && cn(color.bg, color.border, 'border-2')
                      )}
                    >
                      {showResults && (
                        <span
                          className={cn(
                            'absolute -top-2.5 px-2 py-0.5 rounded-full text-[11px] font-black uppercase tracking-wider shadow-sm',
                            side === 'left' ? '-left-2' : '-right-2',
                            color.badge
                          )}
                        >
                          {idx + 1}. pár
                        </span>
                      )}
                      <MathRenderer text={item.text} />
                    </motion.div>
                  );
                };
                return (
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-3">
                      <h3 className="text-center font-display font-bold text-muted-foreground">Bal oldal</h3>
                      {leftItems.map((item) => renderItem(item, 'left'))}
                    </div>
                    <div className="space-y-3">
                      <h3 className="text-center font-display font-bold text-muted-foreground">Jobb oldal</h3>
                      {rightItems.map((item) => renderItem(item, 'right'))}
                    </div>
                    {showResults && (
                      <div className="col-span-full text-center">
                        <p className="text-sm text-quiz-green font-bold">A helyes párok egymás mellett, azonos színnel és számozással láthatók</p>
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* True/False Answers */}
              {currentQuestion.type === 'true-false' && (
                <div className={cn('grid gap-4 sm:grid-cols-2', compactQuestion ? 'py-1' : 'py-4')}>
                  {['Igaz', 'Hamis'].map((text, i) => {
                    const opt = (currentQuestion.options || []).find(o => o.text === text);
                    const isCorrect = opt?.isCorrect;
                    const showCorrect = showResults;

                    return (
                      <motion.div
                        key={text}
                        initial={false}
                        animate={{
                          scale: showCorrect && isCorrect ? 1.05 : 1,
                          boxShadow: showCorrect && isCorrect ? '0 0 20px rgba(34, 197, 94, 0.5)' : 'none'
                        }}
                        className={cn(
                          'flex items-center justify-between rounded-2xl text-white transition-all',
                          compactQuestion ? 'p-4' : 'p-6',
                          text === 'Igaz' ? 'bg-quiz-blue' : 'bg-quiz-red',
                          showCorrect && (isCorrect ? 'ring-4 ring-quiz-green z-10' : 'opacity-30')
                        )}
                      >
                        <span className="text-3xl font-black">{text}</span>
                        {showCorrect && isCorrect && <CorrectMark size="lg" />}
                      </motion.div>
                    );
                  })}
                </div>
              )}
              </motion.div>
              )}
              </motion.div>
            ) : null
          )}

          {room.status === 'completed' && (
            <motion.div key="completed" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="w-full max-w-4xl mx-auto flex flex-col items-center justify-center py-1 sm:py-2">
              <div className="text-center mb-2 sm:mb-4">
                <h2 className="font-display text-2xl sm:text-3xl md:text-4xl font-black text-white drop-shadow-sm">
                  Kvíz befejezve!
                </h2>
              </div>
              {leaderboard.length > 0 ? (
                <Podium winners={leaderboard.slice(0, 3) as any} ceremony sound />
              ) : (
                <div className="text-center py-8">
                  <Trophy className="mx-auto mb-4 h-16 w-16 text-accent opacity-20" />
                  <p className="text-lg text-muted-foreground">Nincsenek eredmények</p>
                </div>
              )}
              <AnimatePresence>
                {showRanglistaCompleted && (
                  <motion.div
                    initial={{ opacity: 0, y: 15 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="mt-3 sm:mt-5 flex justify-center"
                  >
                    <Button size="lg" className="font-bold shadow-lg" onClick={() => navigate(`/results/${room.id}`)}>
                      <BarChart3 className="mr-2 h-5 w-5" />
                      Ranglista megtekintése
                    </Button>
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Real-time Reactions Overlay */}
      <ReactionDisplay roomId={id!} />

      <ConnectionBanner fromCache={fromCache} />
    </div>
  );
};

export default PresenterView;
