import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  Brain,
  Flame,
  Grid3x3,
  Heart,
  HelpCircle,
  Loader2,
  Play,
  RotateCcw,
  Timer,
  Trophy,
  Zap,
} from "lucide-react";
import { COURSES, getCourseQuestions500, getVocabByCourse } from "../data/courses";
import type { Course, CourseId, Exercise } from "../types/learning";
import { playSoundEffect } from "../utils/audio";

interface PuzzleGamesViewProps {
  course: Course;
  soundEnabled: boolean;
  onSelectCourse: (id: CourseId) => void;
  onAwardXp: (xp: number) => void;
  onAskBot: (prompt: string) => void;
}

type GameId = "level_rush" | "word_blitz" | "memory_pairs" | "tile_slide" | "clue_rush";
type Phase = "TITLE_MENU" | "PLAYING" | "ROUND_SUMMARY";
type Difficulty = "starter" | "challenger" | "master";

interface PuzzleRating {
  skillScore: number;
  skillMax: number;
  tierLabel: string;
  tierConfidence: number;
  readyForHarder: number;
  recommendedNext: string;
  recommendedConfidence: number;
}

interface ClueItem {
  clue: string;
  expected: string;
  hint: string;
}

const ROUND_SECONDS = 20;
const BEST_KEY = "lingopath_puzzle_bests_v2";

const DIFFICULTY_META: Record<
  Difficulty,
  { label: string; mult: number; levelSlice: [number, number] }
> = {
  starter: { label: "Starter", mult: 1, levelSlice: [0, 150] },
  challenger: { label: "Challenger", mult: 1.5, levelSlice: [150, 350] },
  master: { label: "Master", mult: 2, levelSlice: [350, 500] },
};

const GAME_META: Record<
  GameId,
  { title: string; subtitle: string; badge: string; icon: typeof Zap; color: string; btnClass: string }
> = {
  level_rush: {
    title: "Level-Up Rush",
    subtitle: "Progressive 500-question marathon with 3 lives, combo multipliers, and level-up speed boosts.",
    badge: "Next Level · 500 Qs",
    icon: Flame,
    color: "text-[#d97d00]",
    btnClass: "btn-leaf",
  },
  word_blitz: {
    title: "Word Blitz",
    subtitle: "Match as many meanings as possible in 20 seconds across the full 500-question bank.",
    badge: "20s Sprint",
    icon: Zap,
    color: "text-[#3d8c02]",
    btnClass: "btn-sky",
  },
  memory_pairs: {
    title: "Memory Pairs",
    subtitle: "Flip and match all 6 vocabulary pairs before the 20-second timer runs out.",
    badge: "20s Grid",
    icon: Brain,
    color: "text-[#0e7ab0]",
    btnClass: "btn-sky",
  },
  tile_slide: {
    title: "Tile Slide",
    subtitle: "Slide numbered tiles into 1–8 order before time hits zero.",
    badge: "20s Spatial",
    icon: Grid3x3,
    color: "text-[#c47200]",
    btnClass: "btn-leaf",
  },
  clue_rush: {
    title: "Clue Rush",
    subtitle: "Type fast answers to short word clues scored by AI.",
    badge: "20s AI Judge",
    icon: HelpCircle,
    color: "text-[#0e7ab0]",
    btnClass: "btn-sky",
  },
};

const CLUE_BANK: ClueItem[] = [
  { clue: "The first meal of the day eaten in the morning.", expected: "breakfast", hint: "Starts with B" },
  { clue: "A hot caffeinated drink made from roasted beans.", expected: "coffee", hint: "Served at cafés" },
  { clue: "You read this bound collection of printed pages.", expected: "book", hint: "Found in a library" },
  { clue: "Clear liquid essential for life and hydration.", expected: "water", hint: "H2O" },
  { clue: "A building where trains stop for passengers.", expected: "station", hint: "Travel hub" },
  { clue: "The opposite of 'cold'.", expected: "hot", hint: "3 letters" },
  { clue: "The polite word you say when receiving a gift.", expected: "thanks", hint: "Shows gratitude" },
  { clue: "A baked golden crescent pastry popular in France.", expected: "croissant", hint: "Flaky bakery item" },
];

function loadBests(): Record<string, number> {
  try {
    const raw = localStorage.getItem(BEST_KEY);
    return raw ? (JSON.parse(raw) as Record<string, number>) : {};
  } catch {
    return {};
  }
}

function saveBest(gameId: GameId, score: number, prev: Record<string, number>) {
  if (score <= (prev[gameId] ?? 0)) return prev;
  const next = { ...prev, [gameId]: score };
  try {
    localStorage.setItem(BEST_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
  return next;
}

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function generateSolvableBoard(shuffles = 12): number[] {
  const board = [1, 2, 3, 4, 5, 6, 7, 8, 0];
  let emptyIdx = 8;
  let lastEmpty = -1;
  for (let s = 0; s < shuffles; s++) {
    const row = Math.floor(emptyIdx / 3);
    const col = emptyIdx % 3;
    const neighbors: number[] = [];
    if (row > 0) neighbors.push(emptyIdx - 3);
    if (row < 2) neighbors.push(emptyIdx + 3);
    if (col > 0) neighbors.push(emptyIdx - 1);
    if (col < 2) neighbors.push(emptyIdx + 1);
    const filtered = neighbors.filter((n) => n !== lastEmpty);
    const pick = filtered[Math.floor(Math.random() * filtered.length)] ?? neighbors[0];
    [board[emptyIdx], board[pick]] = [board[pick], board[emptyIdx]];
    lastEmpty = emptyIdx;
    emptyIdx = pick;
  }
  if (board.every((v, i) => (i === 8 ? v === 0 : v === i + 1))) {
    [board[7], board[8]] = [board[8], board[7]];
  }
  return board;
}

function isBoardSolved(board: number[]): boolean {
  return board.every((val, idx) => (idx === 8 ? val === 0 : val === idx + 1));
}

export function PuzzleGamesView({
  course,
  soundEnabled,
  onSelectCourse,
  onAwardXp,
  onAskBot,
}: PuzzleGamesViewProps) {
  const [selectedGame, setSelectedGame] = useState<GameId>("level_rush");
  const [difficulty, setDifficulty] = useState<Difficulty>("starter");
  const [phase, setPhase] = useState<Phase>("TITLE_MENU");
  const [timeLeft, setTimeLeft] = useState(ROUND_SECONDS);
  const [score, setScore] = useState(0);
  const [correct, setCorrect] = useState(0);
  const [mistakes, setMistakes] = useState(0);
  const [moves, setMoves] = useState(0);
  const [combo, setCombo] = useState(0);
  const [maxCombo, setMaxCombo] = useState(0);
  const [rushLevel, setRushLevel] = useState(1);
  const [lives, setLives] = useState(3);
  const [levelUpBanner, setLevelUpBanner] = useState(false);
  const [bests, setBests] = useState<Record<string, number>>(() => loadBests());
  const [earnedXp, setEarnedXp] = useState(0);
  const [lastFlash, setLastFlash] = useState<"ok" | "bad" | null>(null);

  // Pull from full 500-question pool for the active language!
  const all500 = useMemo(() => getCourseQuestions500(course.id), [course.id]);
  const mcPool = useMemo(() => {
    const [start, end] = DIFFICULTY_META[difficulty].levelSlice;
    const sliced = all500
      .slice(start, end)
      .filter((q) => (q.type === "multiple-choice" || q.type === "fill-blank") && q.options && q.answer);
    return sliced.length >= 10
      ? sliced
      : all500.filter((q) => q.type === "multiple-choice" && q.options && q.answer);
  }, [all500, difficulty]);

  const vocabPool = useMemo(() => getVocabByCourse(course.id), [course.id]);

  const [activeQ, setActiveQ] = useState<Exercise | null>(null);

  // Memory Pairs state
  const [memoryCards, setMemoryCards] = useState<
    { uid: string; pairId: number; label: string }[]
  >([]);
  const [flippedIndices, setFlippedIndices] = useState<number[]>([]);
  const [matchedPairs, setMatchedPairs] = useState<number[]>([]);
  const lockFlipRef = useRef(false);

  // Tile Slide state
  const [board, setBoard] = useState<number[]>([1, 2, 3, 4, 5, 6, 7, 8, 0]);

  // Clue Rush state
  const [clueIdx, setClueIdx] = useState(0);
  const [clueGuess, setClueGuess] = useState("");
  const [clueChecking, setClueChecking] = useState(false);
  const [clueResult, setClueResult] = useState<{
    accepted: boolean;
    probability: number;
  } | null>(null);
  const [clueError, setClueError] = useState<string | null>(null);

  // Gemini Decision 2 post-round rating state
  const [ratingLoading, setRatingLoading] = useState(false);
  const [rating, setRating] = useState<PuzzleRating | null>(null);
  const [ratingError, setRatingError] = useState<string | null>(null);

  const timerRef = useRef<number | null>(null);
  const finishedRef = useRef(false);
  const scoreRef = useRef(0);
  const selectedGameRef = useRef<GameId>(selectedGame);

  useEffect(() => {
    scoreRef.current = score;
  }, [score]);
  useEffect(() => {
    selectedGameRef.current = selectedGame;
  }, [selectedGame]);

  const stopTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const endRound = useCallback(
    (finalScore: number, gameId: GameId) => {
      if (finishedRef.current) return;
      finishedRef.current = true;
      stopTimer();
      playSoundEffect("complete", soundEnabled);
      setBests((prev) => saveBest(gameId, finalScore, prev));
      const xp = Math.max(10, Math.min(50, Math.round(finalScore / 25) + 8));
      setEarnedXp(xp);
      onAwardXp(xp);
      setPhase("ROUND_SUMMARY");
    },
    [onAwardXp, soundEnabled, stopTimer]
  );

  const pickNextQuestion = useCallback(() => {
    if (mcPool.length === 0) return;
    setActiveQ(mcPool[Math.floor(Math.random() * mcPool.length)]);
  }, [mcPool]);

  const startGame = useCallback(
    (gameId: GameId) => {
      stopTimer();
      finishedRef.current = false;
      setSelectedGame(gameId);
      setScore(0);
      scoreRef.current = 0;
      setCorrect(0);
      setMistakes(0);
      setMoves(0);
      setCombo(0);
      setMaxCombo(0);
      setRushLevel(1);
      setLives(3);
      setLevelUpBanner(false);
      setEarnedXp(0);
      setRating(null);
      setRatingError(null);
      setClueResult(null);
      setClueError(null);
      setClueGuess("");
      setLastFlash(null);

      if (gameId === "word_blitz" || gameId === "level_rush") {
        pickNextQuestion();
      } else if (gameId === "memory_pairs") {
        const chosen = shuffle(vocabPool).slice(0, 6);
        const cards = shuffle(
          chosen.flatMap((p, idx) => [
            { uid: `t-${idx}`, pairId: idx, label: p.t },
            { uid: `e-${idx}`, pairId: idx, label: p.e },
          ])
        );
        setMemoryCards(cards);
        setFlippedIndices([]);
        setMatchedPairs([]);
        lockFlipRef.current = false;
      } else if (gameId === "tile_slide") {
        const shuffles = difficulty === "master" ? 18 : difficulty === "challenger" ? 14 : 10;
        setBoard(generateSolvableBoard(shuffles));
      } else if (gameId === "clue_rush") {
        setClueIdx(Math.floor(Math.random() * CLUE_BANK.length));
      }

      setPhase("PLAYING");
      const duration = gameId === "level_rush" ? 30 : ROUND_SECONDS;
      setTimeLeft(duration);

      if (gameId !== "level_rush") {
        const startedAt = Date.now();
        timerRef.current = window.setInterval(() => {
          const elapsed = (Date.now() - startedAt) / 1000;
          const left = Math.max(0, ROUND_SECONDS - elapsed);
          setTimeLeft(left);
          if (left <= 0) {
            endRound(scoreRef.current, selectedGameRef.current);
          }
        }, 100);
      } else {
        // Level-Up Rush gives +2s bonus per right answer!
        timerRef.current = window.setInterval(() => {
          setTimeLeft((prev) => {
            const next = Math.max(0, prev - 0.1);
            if (next <= 0) {
              endRound(scoreRef.current, "level_rush");
            }
            return next;
          });
        }, 100);
      }
    },
    [difficulty, endRound, pickNextQuestion, stopTimer, vocabPool]
  );

  useEffect(() => {
    return () => stopTimer();
  }, [stopTimer]);

  const handleQuestionAnswer = (opt: string) => {
    if (!activeQ || phase !== "PLAYING") return;
    const isCorrect = opt === activeQ.answer;
    const mult = DIFFICULTY_META[difficulty].mult;

    if (isCorrect) {
      playSoundEffect("correct", soundEnabled);
      const nextCombo = combo + 1;
      const nextCorrect = correct + 1;
      const pts = Math.round((20 + Math.min(nextCombo, 6) * 6 + rushLevel * 5) * mult);
      setCombo(nextCombo);
      setMaxCombo((m) => Math.max(m, nextCombo));
      setCorrect(nextCorrect);
      setScore((s) => {
        const total = s + pts;
        scoreRef.current = total;
        return total;
      });
      setLastFlash("ok");
      setTimeout(() => setLastFlash(null), 180);

      if (selectedGame === "level_rush") {
        setTimeLeft((t) => Math.min(30, t + 2.2));
        if (nextCorrect % 5 === 0) {
          setRushLevel((lv) => lv + 1);
          setLevelUpBanner(true);
          playSoundEffect("complete", soundEnabled);
          setTimeout(() => setLevelUpBanner(false), 1200);
        }
      }
      pickNextQuestion();
    } else {
      playSoundEffect("wrong", soundEnabled);
      setCombo(0);
      setMistakes((m) => m + 1);
      setLastFlash("bad");
      setTimeout(() => setLastFlash(null), 220);

      if (selectedGame === "level_rush") {
        const nextLives = lives - 1;
        setLives(nextLives);
        if (nextLives <= 0) {
          endRound(scoreRef.current, "level_rush");
          return;
        }
      }
    }
  };

  const handleMemoryFlip = (idx: number) => {
    if (phase !== "PLAYING" || lockFlipRef.current) return;
    const card = memoryCards[idx];
    if (!card || flippedIndices.includes(idx) || matchedPairs.includes(card.pairId)) return;
    playSoundEffect("tap", soundEnabled);

    const nextFlipped = [...flippedIndices, idx];
    setFlippedIndices(nextFlipped);
    if (nextFlipped.length === 2) {
      setMoves((m) => m + 1);
      const first = memoryCards[nextFlipped[0]];
      const second = memoryCards[nextFlipped[1]];
      if (first.pairId === second.pairId) {
        playSoundEffect("correct", soundEnabled);
        const nextMatched = [...matchedPairs, first.pairId];
        setMatchedPairs(nextMatched);
        setCorrect((c) => c + 1);
        const nextScore = score + Math.round(35 * DIFFICULTY_META[difficulty].mult);
        setScore(nextScore);
        scoreRef.current = nextScore;
        setFlippedIndices([]);
        if (nextMatched.length >= 6) {
          const bonus = Math.round(timeLeft * 12);
          setScore(nextScore + bonus);
          scoreRef.current = nextScore + bonus;
          endRound(nextScore + bonus, "memory_pairs");
        }
      } else {
        playSoundEffect("wrong", soundEnabled);
        setMistakes((m) => m + 1);
        lockFlipRef.current = true;
        setTimeout(() => {
          setFlippedIndices([]);
          lockFlipRef.current = false;
        }, 460);
      }
    }
  };

  const handleTileMove = useCallback(
    (tileIdx: number) => {
      if (phase !== "PLAYING") return;
      const emptyIdx = board.indexOf(0);
      const rowA = Math.floor(tileIdx / 3);
      const colA = tileIdx % 3;
      const rowB = Math.floor(emptyIdx / 3);
      const colB = emptyIdx % 3;
      if (Math.abs(rowA - rowB) + Math.abs(colA - colB) !== 1) return;

      playSoundEffect("tap", soundEnabled);
      const next = [...board];
      [next[emptyIdx], next[tileIdx]] = [next[tileIdx], next[emptyIdx]];
      setBoard(next);
      setMoves((m) => m + 1);
      const aligned = next.filter((v, i) => (i === 8 ? v === 0 : v === i + 1)).length;
      const currentPts = aligned * 12;
      setScore(currentPts);
      scoreRef.current = currentPts;

      if (isBoardSolved(next)) {
        const finalScore = Math.round((150 + timeLeft * 14) * DIFFICULTY_META[difficulty].mult);
        setCorrect(1);
        setScore(finalScore);
        scoreRef.current = finalScore;
        endRound(finalScore, "tile_slide");
      }
    },
    [board, difficulty, endRound, phase, soundEnabled, timeLeft]
  );

  useEffect(() => {
    if (phase !== "PLAYING" || selectedGame !== "tile_slide") return;
    const onKey = (e: KeyboardEvent) => {
      const emptyIdx = board.indexOf(0);
      const r = Math.floor(emptyIdx / 3);
      const c = emptyIdx % 3;
      let target = -1;
      if (e.key === "ArrowUp" && r < 2) target = emptyIdx + 3;
      if (e.key === "ArrowDown" && r > 0) target = emptyIdx - 3;
      if (e.key === "ArrowLeft" && c < 2) target = emptyIdx + 1;
      if (e.key === "ArrowRight" && c > 0) target = emptyIdx - 1;
      if (target >= 0) {
        e.preventDefault();
        handleTileMove(target);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [board, handleTileMove, phase, selectedGame]);

  const handleClueSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (clueChecking || !clueGuess.trim() || phase !== "PLAYING") return;
    const currentClue = CLUE_BANK[clueIdx % CLUE_BANK.length];
    setClueChecking(true);
    setClueError(null);
    try {
      const res = await fetch("/api/puzzle/check-clue", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clue: currentClue.clue,
          expected: currentClue.expected,
          guess: clueGuess.trim(),
          language: "English",
        }),
      });
      const data = (await res.json()) as {
        accepted?: boolean;
        probability?: number;
        error?: string;
      };
      if (!res.ok) {
        setClueError(data.error || "Could not check answer.");
      } else {
        const accepted = Boolean(data.accepted);
        setClueResult({ accepted, probability: data.probability ?? 0 });
        if (accepted) {
          playSoundEffect("correct", soundEnabled);
          setCorrect((c) => c + 1);
          const pts = Math.round(50 * DIFFICULTY_META[difficulty].mult);
          setScore((s) => {
            scoreRef.current = s + pts;
            return s + pts;
          });
          setClueGuess("");
          setClueIdx((i) => (i + 1) % CLUE_BANK.length);
        } else {
          playSoundEffect("wrong", soundEnabled);
          setMistakes((m) => m + 1);
        }
      }
    } catch {
      setClueError("Network error while checking guess.");
    } finally {
      setClueChecking(false);
    }
  };

  const handleJudgeRound = async () => {
    if (ratingLoading) return;
    setRatingLoading(true);
    setRatingError(null);
    try {
      const res = await fetch("/api/puzzle/judge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          gameType: selectedGame,
          score,
          correct,
          mistakes,
          moves,
          timeLeftSec: Math.round(timeLeft * 10) / 10,
        }),
      });
      const data = (await res.json()) as PuzzleRating & { error?: string };
      if (!res.ok || data.error) {
        setRatingError(data.error || "Could not score this round.");
      } else {
        setRating(data);
      }
    } catch {
      setRatingError("Network error while scoring round.");
    } finally {
      setRatingLoading(false);
    }
  };

  const maxSec = selectedGame === "level_rush" ? 30 : ROUND_SECONDS;
  const timePct = Math.max(0, Math.min(100, (timeLeft / maxSec) * 100));
  const activeMeta = GAME_META[selectedGame];
  const currentClue = CLUE_BANK[clueIdx % CLUE_BANK.length];
  const recommendedKey = (rating && rating.recommendedNext in GAME_META
    ? rating.recommendedNext
    : "word_blitz") as GameId;

  return (
    <div className="space-y-6 pb-12">
      {/* Header Banner + 20-Language & Difficulty Switcher */}
      <div className="rounded-2xl bg-white border border-[#e3eae6] p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[#18221e] tracking-tight">
              Interactive Game Arena
            </h1>
            <p className="text-sm text-[#586a61] mt-1 tabular-nums">
              {all500.length} {course.name} questions · 20 languages · 20s sprints & Level-Up Rush
            </p>
          </div>
          <div className="inline-flex items-center gap-2 text-sm font-bold text-[#c47200] tabular-nums shrink-0">
            <Timer className="w-5 h-5" />
            <span>10,000 Questions</span>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-4 border-t border-[#ebf0ed]">
          <select
            value={course.id}
            disabled={phase === "PLAYING"}
            onChange={(e) => onSelectCourse(e.target.value as CourseId)}
            aria-label="Choose game language"
            className="rounded-xl border border-[#d6e0db] bg-[#f9fbfa] px-3.5 py-2 text-sm font-bold text-[#18221e] focus:outline-none focus:ring-2 focus:ring-[#1cb0f6] disabled:opacity-60"
          >
            {COURSES.map((c) => (
              <option key={c.id} value={c.id}>
                {c.shortTag} · {c.name} ({c.nativeName}) — 500 Qs
              </option>
            ))}
          </select>

          <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#ebf1ee]" role="tablist" aria-label="Difficulty">
            {(["starter", "challenger", "master"] as Difficulty[]).map((d) => (
              <button
                key={d}
                type="button"
                disabled={phase === "PLAYING"}
                onClick={() => setDifficulty(d)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap cursor-pointer ${
                  difficulty === d ? "bg-white text-[#18221e] shadow-sm" : "text-[#586a61]"
                }`}
              >
                {DIFFICULTY_META[d].label} ({DIFFICULTY_META[d].mult}×)
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Game Selector Grid (Title Menu) */}
      {phase === "TITLE_MENU" && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {(Object.keys(GAME_META) as GameId[]).map((id) => {
            const meta = GAME_META[id];
            const Icon = meta.icon;
            const best = bests[id] ?? 0;
            const isHero = id === "level_rush";
            return (
              <div
                key={id}
                className={`rounded-2xl bg-white border border-[#e3eae6] p-6 flex flex-col justify-between gap-5 hover:border-[#c8d8cf] transition-colors ${
                  isHero ? "sm:col-span-2 bg-gradient-to-br from-[#fffdf8] to-white border-[#f0dfc0]" : ""
                }`}
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-3">
                      <div className="w-11 h-11 rounded-xl bg-[#f3f7f5] flex items-center justify-center shrink-0">
                        <Icon className={`w-6 h-6 ${meta.color}`} />
                      </div>
                      <span className="text-xs font-bold text-[#61736a]">
                        {meta.badge}
                      </span>
                    </div>
                    <span className="text-xs font-bold text-[#64756d] tabular-nums">
                      Best: {best} pts
                    </span>
                  </div>
                  <h2 className="font-display text-xl font-bold text-[#18221e]">
                    {meta.title}
                  </h2>
                  <p className="text-sm text-[#5d6f66] leading-relaxed">
                    {meta.subtitle}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => startGame(id)}
                  className={`btn-tactile ${meta.btnClass} ${isHero ? "sm:w-56" : "w-full"} py-3 px-4 rounded-xl text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer`}
                >
                  <Play className="w-4 h-4 fill-current" />
                  {id === "level_rush" ? "Start Level-Up Rush" : "Play 20s Round"}
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Active Playing Stage */}
      {phase === "PLAYING" && (
        <div className="rounded-2xl bg-white border border-[#e3eae6] p-5 sm:p-6 space-y-6 animate-pop-in relative overflow-hidden">
          {levelUpBanner && (
            <div className="rounded-xl bg-[#fff3d6] border border-[#f5d07a] px-4 py-2 text-center font-display text-base font-extrabold text-[#b86700] animate-pop-in">
              Level Up! Now Level {rushLevel}
            </div>
          )}

          {/* HUD Bar */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3">
                <h2 className="font-display text-lg font-bold text-[#18221e]">
                  {activeMeta.title}
                </h2>
                <span className="text-sm font-bold text-[#3d8c02] tabular-nums">
                  {score} pts
                </span>
                {selectedGame === "level_rush" && (
                  <>
                    <span className="text-xs font-bold text-[#b86700] tabular-nums">
                      Lv.{rushLevel}
                    </span>
                    <span className="inline-flex items-center gap-1 text-xs font-bold text-[#d93535] tabular-nums">
                      <Heart className="w-4 h-4 fill-[#ff4b4b] text-[#ff4b4b]" />
                      {lives}
                    </span>
                  </>
                )}
                {combo >= 2 && (selectedGame === "word_blitz" || selectedGame === "level_rush") && (
                  <span className="text-xs font-bold text-[#d97d00] tabular-nums">
                    ×{combo} combo
                  </span>
                )}
              </div>
              <div className="flex items-center gap-3">
                <span
                  className={`font-display text-xl font-extrabold tabular-nums ${
                    timeLeft <= 5 ? "text-[#d93535]" : "text-[#18221e]"
                  }`}
                >
                  {timeLeft.toFixed(1)}s
                </span>
                <button
                  type="button"
                  onClick={() => {
                    stopTimer();
                    setPhase("TITLE_MENU");
                  }}
                  className="text-xs font-bold text-[#64756d] hover:text-[#18221e] px-2.5 py-1.5 rounded-lg hover:bg-[#f2f6f4] cursor-pointer"
                >
                  Quit
                </button>
              </div>
            </div>

            <div className="h-3 rounded-full bg-[#e9efec] overflow-hidden">
              <div
                className={`h-full rounded-full transition-transform duration-100 origin-left ${
                  timeLeft <= 5 ? "bg-[#ff4b4b]" : selectedGame === "level_rush" ? "bg-[#58cc02]" : "bg-[#1cb0f6]"
                }`}
                style={{ transform: `scaleX(${timePct / 100})` }}
              />
            </div>
          </div>

          {/* 1. Level-Up Rush & Word Blitz (powered by full 500-question bank) */}
          {(selectedGame === "word_blitz" || selectedGame === "level_rush") && activeQ && (
            <div className="space-y-5 py-2">
              <div
                className={`rounded-2xl border-2 p-8 text-center transition-colors ${
                  lastFlash === "ok"
                    ? "bg-[#eef9e4] border-[#58cc02]"
                    : lastFlash === "bad"
                      ? "bg-[#ffebeb] border-[#ff4b4b]"
                      : "bg-[#f8fbf9] border-[#e3eae6]"
                }`}
              >
                <div className="text-xs font-bold text-[#64756d] mb-2">
                  {activeQ.instruction}
                </div>
                <div className="font-display text-3xl sm:text-4xl font-extrabold text-[#18221e]">
                  {activeQ.type === "fill-blank" ? activeQ.blankSentence : activeQ.prompt}
                </div>
                {activeQ.romanization && (
                  <div className="text-sm text-[#5d7066] mt-2">{activeQ.romanization}</div>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {(activeQ.options ?? []).map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => handleQuestionAnswer(opt)}
                    className="btn-tactile btn-neutral py-4 px-5 rounded-2xl text-base font-bold text-[#18221e] cursor-pointer"
                  >
                    {opt}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* 2. Memory Pairs */}
          {selectedGame === "memory_pairs" && (
            <div className="grid grid-cols-3 sm:grid-cols-4 gap-3">
              {memoryCards.map((card, idx) => {
                const isMatched = matchedPairs.includes(card.pairId);
                const isFlipped = flippedIndices.includes(idx) || isMatched;
                return (
                  <button
                    key={card.uid}
                    type="button"
                    onClick={() => handleMemoryFlip(idx)}
                    disabled={isMatched}
                    className={`btn-tactile min-h-24 rounded-2xl border-2 p-3 text-center text-sm font-bold flex items-center justify-center cursor-pointer ${
                      isMatched
                        ? "bg-[#eef9e4] border-[#9edb6e] text-[#357a02] opacity-80 cursor-default"
                        : isFlipped
                          ? "bg-[#e7f7ff] border-[#1cb0f6] text-[#096491]"
                          : "bg-[#f2f6f4] border-[#d6e0db] text-[#7a8c83] hover:bg-[#e8efeb]"
                    }`}
                  >
                    {isFlipped ? card.label : "?"}
                  </button>
                );
              })}
            </div>
          )}

          {/* 3. Tile Slide */}
          {selectedGame === "tile_slide" && (
            <div className="flex flex-col items-center gap-4 py-2">
              <p className="text-xs text-[#64756d]">
                Tap adjacent tiles or use Arrow keys to order 1–8 · Moves: {moves}
              </p>
              <div className="grid grid-cols-3 gap-2.5 w-full max-w-xs aspect-square p-3 rounded-2xl bg-[#eaf0ed]">
                {board.map((val, idx) =>
                  val === 0 ? (
                    <div key="empty" className="rounded-xl bg-[#dce4df]" />
                  ) : (
                    <button
                      key={val}
                      type="button"
                      onClick={() => handleTileMove(idx)}
                      className={`btn-tactile rounded-xl font-display text-2xl font-extrabold flex items-center justify-center cursor-pointer ${
                        val === idx + 1
                          ? "bg-[#58cc02] text-white shadow-[0_4px_0_#46a302]"
                          : "bg-white text-[#18221e] shadow-[0_4px_0_#c7d2cc]"
                      }`}
                    >
                      {val}
                    </button>
                  )
                )}
              </div>
            </div>
          )}

          {/* 4. Clue Rush */}
          {selectedGame === "clue_rush" && (
            <div className="space-y-5 py-2 max-w-lg mx-auto">
              <div className="rounded-2xl bg-[#f4fafe] border border-[#c8e5f7] p-6 text-center space-y-2">
                <div className="text-xs font-bold text-[#0e72a8]">Solve the clue</div>
                <p className="font-display text-xl font-bold text-[#103850]">
                  {currentClue.clue}
                </p>
                <p className="text-xs text-[#3b6e8d]">Hint: {currentClue.hint}</p>
              </div>

              <form onSubmit={handleClueSubmit} className="flex gap-2.5">
                <input
                  type="text"
                  value={clueGuess}
                  onChange={(e) => setClueGuess(e.target.value)}
                  placeholder="Type your answer..."
                  autoFocus
                  className="flex-1 rounded-xl border-2 border-[#d4dfda] px-4 py-3 text-base font-semibold focus:outline-none focus:border-[#1cb0f6]"
                />
                <button
                  type="submit"
                  disabled={clueChecking || !clueGuess.trim()}
                  className="btn-tactile btn-sky px-5 py-3 rounded-xl text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  {clueChecking ? <Loader2 className="w-4 h-4 animate-spin" /> : "Check"}
                </button>
              </form>

              {clueResult && (
                <div
                  className={`rounded-xl px-4 py-3 text-sm font-semibold ${
                    clueResult.accepted
                      ? "bg-[#eef9e4] text-[#357a02] border border-[#c2e89d]"
                      : "bg-[#fff3f3] text-[#a52828] border border-[#f5c7c7]"
                  }`}
                >
                  {clueResult.accepted
                    ? `Accepted (${Math.round(clueResult.probability * 100)}% match) · Points added!`
                    : `Not quite (${Math.round(clueResult.probability * 100)}% match). Try another guess!`}
                </div>
              )}
              {clueError && (
                <div className="rounded-xl bg-[#fff3f3] border border-[#f5c7c7] px-4 py-3 text-sm text-[#9c2222]">
                  {clueError}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Round Summary */}
      {phase === "ROUND_SUMMARY" && (
        <div className="rounded-2xl bg-white border border-[#e3eae6] p-6 sm:p-8 max-w-xl mx-auto text-center space-y-6 animate-pop-in">
          <div className="w-16 h-16 mx-auto rounded-2xl bg-[#fff4df] flex items-center justify-center">
            <Trophy className="w-9 h-9 text-[#ff9600]" />
          </div>
          <div className="space-y-1">
            <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-[#18221e]">
              Round complete
            </h2>
            <p className="text-sm text-[#5f7168] tabular-nums">
              {activeMeta.title} ({course.name}) · Earned +{earnedXp} XP · Best: {bests[selectedGame] ?? score} pts
            </p>
          </div>

          <div className="grid grid-cols-3 gap-3 tabular-nums">
            <div className="rounded-xl bg-[#f7faf8] border border-[#e6ede9] p-3.5">
              <div className="text-xs font-bold text-[#66786f]">Score</div>
              <div className="font-display text-2xl font-extrabold text-[#18221e] mt-0.5">
                {score}
              </div>
            </div>
            <div className="rounded-xl bg-[#f7faf8] border border-[#e6ede9] p-3.5">
              <div className="text-xs font-bold text-[#66786f]">Solved</div>
              <div className="font-display text-2xl font-extrabold text-[#3d8c02] mt-0.5">
                {correct}
              </div>
            </div>
            <div className="rounded-xl bg-[#f7faf8] border border-[#e6ede9] p-3.5">
              <div className="text-xs font-bold text-[#66786f]">
                {selectedGame === "level_rush" ? "Max Combo" : "Mistakes"}
              </div>
              <div className="font-display text-2xl font-extrabold text-[#d97d00] mt-0.5">
                {selectedGame === "level_rush" ? `×${maxCombo}` : mistakes}
              </div>
            </div>
          </div>

          {rating ? (
            <div className="rounded-2xl bg-[#f0f9ff] border border-[#c3e3f8] p-5 text-left space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[#0e72a8]">AI Performance Rating</span>
                <span className="text-xs font-bold text-[#2b688a] tabular-nums">
                  {rating.skillScore.toFixed(1)} / {rating.skillMax}
                </span>
              </div>
              <div className="font-display text-xl font-extrabold text-[#0c3f5d]">
                {rating.tierLabel}
              </div>
              <p className="text-xs text-[#285d7c] tabular-nums">
                Ready for harder round: {Math.round(rating.readyForHarder * 100)}% · Recommended next:{" "}
                <strong className="font-bold">
                  {GAME_META[recommendedKey]?.title}
                </strong>
              </p>
              <button
                type="button"
                onClick={() => startGame(recommendedKey)}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0e72a8] hover:underline pt-1 cursor-pointer"
              >
                Play {GAME_META[recommendedKey]?.title}
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              <button
                type="button"
                onClick={handleJudgeRound}
                disabled={ratingLoading}
                className="btn-tactile btn-neutral w-full py-3 px-4 rounded-xl text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                {ratingLoading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Scoring performance...
                  </>
                ) : (
                  "Get AI Skill Rating"
                )}
              </button>
              {ratingError && <p className="text-xs text-[#b22929]">{ratingError}</p>}
            </div>
          )}

          <div className="flex flex-col sm:flex-row gap-3 pt-1">
            <button
              type="button"
              onClick={() => startGame(selectedGame)}
              className="btn-tactile btn-leaf flex-1 py-3 px-5 rounded-xl text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              Play Again
            </button>
            <button
              type="button"
              onClick={() => onAskBot(`Give me a quick tip to improve my score in ${activeMeta.title} (${course.name}).`)}
              className="btn-tactile btn-sky flex-1 py-3 px-5 rounded-xl text-sm font-bold cursor-pointer"
            >
              Ask AI Bot for Tips
            </button>
          </div>
          <button
            type="button"
            onClick={() => setPhase("TITLE_MENU")}
            className="text-xs font-bold text-[#64756d] hover:text-[#18221e] cursor-pointer"
          >
            Choose another game
          </button>
        </div>
      )}
    </div>
  );
}
