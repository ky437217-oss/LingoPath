import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Chess } from "chess.js";
import type { Move, Square } from "chess.js";
import {
  Cpu,
  FlipVertical2,
  Lightbulb,
  Loader2,
  RotateCcw,
  Trophy,
  Undo2,
  Volume2,
} from "lucide-react";
import { getLanguageMeta } from "../data/practiceLevels";
import type { KnownLangId } from "../types/learning";
import { playSoundEffect, speakText } from "../utils/audio";

interface ChessGameViewProps {
  knownLangId: KnownLangId;
  soundEnabled: boolean;
  onAwardXp: (xp: number) => void;
}

type Difficulty = "easy" | "medium" | "hard";
type PlayerSide = "w" | "b";

const PIECE_GLYPHS: Record<string, string> = {
  wp: "♙", wn: "♘", wb: "♗", wr: "♖", wq: "♕", wk: "♔",
  bp: "♟", bn: "♞", bb: "♝", br: "♜", bq: "♛", bk: "♚",
};

const PIECE_VALUES: Record<string, number> = {
  p: 100,
  n: 320,
  b: 330,
  r: 500,
  q: 900,
  k: 20000,
};

const CENTER_BONUS = [
  0, 0, 0, 0, 0, 0, 0, 0,
  5, 10, 10, 10, 10, 10, 10, 5,
  5, 12, 18, 22, 22, 18, 12, 5,
  5, 15, 22, 30, 30, 22, 15, 5,
  5, 15, 22, 30, 30, 22, 15, 5,
  5, 12, 18, 22, 22, 18, 12, 5,
  5, 10, 10, 10, 10, 10, 10, 5,
  0, 0, 0, 0, 0, 0, 0, 0,
];

function evaluateBoard(game: Chess): number {
  if (game.isCheckmate()) {
    return game.turn() === "w" ? -99999 : 99999;
  }
  if (game.isDraw() || game.isStalemate()) return 0;

  let total = 0;
  const board = game.board();
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const piece = board[r][c];
      if (!piece) continue;
      const base = PIECE_VALUES[piece.type] ?? 0;
      const sqIdx = r * 8 + c;
      const pos = piece.type === "k" ? 0 : CENTER_BONUS[sqIdx] ?? 0;
      const value = base + pos * 0.5;
      total += piece.color === "w" ? value : -value;
    }
  }
  return total;
}

function minimax(
  game: Chess,
  depth: number,
  alpha: number,
  beta: number,
  maximizing: boolean
): number {
  if (depth === 0 || game.isGameOver()) {
    return evaluateBoard(game);
  }
  const moves = game.moves();
  if (maximizing) {
    let best = -Infinity;
    for (const mv of moves) {
      game.move(mv);
      const val = minimax(game, depth - 1, alpha, beta, false);
      game.undo();
      if (val > best) best = val;
      if (val > alpha) alpha = val;
      if (beta <= alpha) break;
    }
    return best;
  } else {
    let best = Infinity;
    for (const mv of moves) {
      game.move(mv);
      const val = minimax(game, depth - 1, alpha, beta, true);
      game.undo();
      if (val < best) best = val;
      if (val < beta) beta = val;
      if (beta <= alpha) break;
    }
    return best;
  }
}

function pickAiMove(game: Chess, difficulty: Difficulty): Move | null {
  const moves = game.moves({ verbose: true });
  if (moves.length === 0) return null;

  if (difficulty === "easy") {
    // 45% random move, 55% capture/simple move
    if (Math.random() < 0.45) {
      return moves[Math.floor(Math.random() * moves.length)];
    }
    const captures = moves.filter((m) => m.captured);
    if (captures.length > 0) {
      return captures[Math.floor(Math.random() * captures.length)];
    }
    return moves[Math.floor(Math.random() * moves.length)];
  }

  const depth = difficulty === "hard" ? 2 : 1;
  const aiIsWhite = game.turn() === "w";
  let bestScore = aiIsWhite ? -Infinity : Infinity;
  let bestMoves: Move[] = [];

  for (const mv of moves) {
    game.move(mv);
    const val = minimax(game, depth, -Infinity, Infinity, !aiIsWhite);
    game.undo();

    if (aiIsWhite) {
      if (val > bestScore) {
        bestScore = val;
        bestMoves = [mv];
      } else if (val === bestScore) {
        bestMoves.push(mv);
      }
    } else {
      if (val < bestScore) {
        bestScore = val;
        bestMoves = [mv];
      } else if (val === bestScore) {
        bestMoves.push(mv);
      }
    }
  }

  if (bestMoves.length === 0) return moves[0];
  return bestMoves[Math.floor(Math.random() * bestMoves.length)];
}

const FILES = ["a", "b", "c", "d", "e", "f", "g", "h"];
const RANKS = ["8", "7", "6", "5", "4", "3", "2", "1"];

export function ChessGameView({
  knownLangId,
  soundEnabled,
  onAwardXp,
}: ChessGameViewProps) {
  const knownMeta = getLanguageMeta(knownLangId);
  const gameRef = useRef<Chess>(new Chess());
  const aiTimerRef = useRef<number | null>(null);
  const rewardedRef = useRef(false);

  const [fen, setFen] = useState(gameRef.current.fen());
  const [difficulty, setDifficulty] = useState<Difficulty>("medium");
  const [playerSide, setPlayerSide] = useState<PlayerSide>("w");
  const [flipped, setFlipped] = useState(false);
  const [selectedSq, setSelectedSq] = useState<Square | null>(null);
  const [legalTargets, setLegalTargets] = useState<Square[]>([]);
  const [lastMove, setLastMove] = useState<{ from: Square; to: Square } | null>(null);
  const [aiThinking, setAiThinking] = useState(false);
  const [history, setHistory] = useState<string[]>([]);
  const [capturedByWhite, setCapturedByWhite] = useState<string[]>([]);
  const [capturedByBlack, setCapturedByBlack] = useState<string[]>([]);
  const [hintLoading, setHintLoading] = useState(false);
  const [hintText, setHintText] = useState<string | null>(null);
  const [hintError, setHintError] = useState<string | null>(null);

  const syncFromEngine = useCallback(() => {
    const g = gameRef.current;
    setFen(g.fen());
    setHistory(g.history());
    const verbose = g.history({ verbose: true });
    const cw: string[] = [];
    const cb: string[] = [];
    for (const m of verbose) {
      if (m.captured) {
        if (m.color === "w") cw.push(m.captured);
        else cb.push(m.captured);
      }
    }
    setCapturedByWhite(cw);
    setCapturedByBlack(cb);
    if (verbose.length > 0) {
      const last = verbose[verbose.length - 1];
      setLastMove({ from: last.from, to: last.to });
    } else {
      setLastMove(null);
    }
  }, []);

  const clearAiTimer = useCallback(() => {
    if (aiTimerRef.current !== null) {
      window.clearTimeout(aiTimerRef.current);
      aiTimerRef.current = null;
    }
  }, []);

  const triggerAiTurn = useCallback(() => {
    const g = gameRef.current;
    if (g.isGameOver() || g.turn() === playerSide) return;
    setAiThinking(true);
    clearAiTimer();
    aiTimerRef.current = window.setTimeout(() => {
      const move = pickAiMove(g, difficulty);
      if (move) {
        g.move(move);
        playSoundEffect(move.captured ? "correct" : "tap", soundEnabled);
        syncFromEngine();
      }
      setAiThinking(false);
    }, difficulty === "easy" ? 420 : 620);
  }, [clearAiTimer, difficulty, playerSide, soundEnabled, syncFromEngine]);

  useEffect(() => {
    return () => clearAiTimer();
  }, [clearAiTimer]);

  // Trigger AI if player chooses Black on fresh game
  useEffect(() => {
    const g = gameRef.current;
    if (!g.isGameOver() && g.turn() !== playerSide && !aiThinking && g.history().length === 0) {
      triggerAiTurn();
    }
  }, [aiThinking, fen, playerSide, triggerAiTurn]);

  // Award XP when player wins or draws
  useEffect(() => {
    const g = gameRef.current;
    if (!g.isGameOver() || rewardedRef.current) return;
    rewardedRef.current = true;
    if (g.isCheckmate()) {
      const winner = g.turn() === "w" ? "b" : "w";
      if (winner === playerSide) {
        playSoundEffect("complete", soundEnabled);
        onAwardXp(difficulty === "hard" ? 50 : difficulty === "medium" ? 35 : 20);
      } else {
        playSoundEffect("wrong", soundEnabled);
      }
    } else if (g.isDraw() || g.isStalemate()) {
      onAwardXp(15);
    }
  }, [difficulty, fen, onAwardXp, playerSide, soundEnabled]);

  const startNewGame = (side: PlayerSide = playerSide) => {
    clearAiTimer();
    gameRef.current = new Chess();
    rewardedRef.current = false;
    setPlayerSide(side);
    setFlipped(side === "b");
    setSelectedSq(null);
    setLegalTargets([]);
    setAiThinking(false);
    setHintText(null);
    setHintError(null);
    syncFromEngine();
  };

  const handleUndo = () => {
    if (aiThinking) return;
    const g = gameRef.current;
    g.undo();
    if (g.turn() !== playerSide) {
      g.undo();
    }
    setSelectedSq(null);
    setLegalTargets([]);
    setHintText(null);
    syncFromEngine();
  };

  const handleSquareClick = (sq: Square) => {
    const g = gameRef.current;
    if (g.isGameOver() || aiThinking || g.turn() !== playerSide) return;

    if (selectedSq && legalTargets.includes(sq)) {
      const move = g.move({
        from: selectedSq,
        to: sq,
        promotion: "q",
      });
      if (move) {
        playSoundEffect(move.captured ? "correct" : "tap", soundEnabled);
        setSelectedSq(null);
        setLegalTargets([]);
        setHintText(null);
        syncFromEngine();
        if (!g.isGameOver()) {
          triggerAiTurn();
        }
        return;
      }
    }

    const piece = g.get(sq);
    if (piece && piece.color === playerSide) {
      setSelectedSq(sq);
      const moves = g.moves({ square: sq, verbose: true });
      setLegalTargets(moves.map((m) => m.to));
    } else {
      setSelectedSq(null);
      setLegalTargets([]);
    }
  };

  const handleAskCoachHint = async () => {
    const g = gameRef.current;
    if (hintLoading || g.isGameOver() || g.turn() !== playerSide) return;
    setHintLoading(true);
    setHintError(null);
    try {
      const res = await fetch("/api/chess/hint", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fen: g.fen(),
          turn: g.turn(),
          legalMoves: g.moves(),
          language: knownMeta.name,
        }),
      });
      const data = (await res.json()) as { hint?: string; error?: string };
      if (!res.ok || !data.hint) {
        setHintError(data.error || "Could not get a hint right now.");
      } else {
        setHintText(data.hint);
        if (soundEnabled) {
          speakText(data.hint, knownMeta.speechLang, 0.94);
        }
      }
    } catch {
      setHintError("Network error requesting AI hint.");
    } finally {
      setHintLoading(false);
    }
  };

  const game = gameRef.current;
  const isCheck = game.isCheck();
  const isOver = game.isGameOver();
  const turn = game.turn();

  const statusText = useMemo(() => {
    if (game.isCheckmate()) {
      const winner = turn === "w" ? "Black" : "White";
      return winner === (playerSide === "w" ? "White" : "Black")
        ? "Checkmate — You win!"
        : "Checkmate — AI wins!";
    }
    if (game.isStalemate()) return "Stalemate — Draw";
    if (game.isDraw()) return "Game Draw";
    if (aiThinking) return "AI is thinking...";
    if (isCheck) return turn === playerSide ? "Your turn — You are in Check!" : "AI is in Check!";
    return turn === playerSide ? "Your turn" : "AI turn";
  }, [aiThinking, game, isCheck, playerSide, turn]);

  const boardRanks = flipped ? [...RANKS].reverse() : RANKS;
  const boardFiles = flipped ? [...FILES].reverse() : FILES;

  const kingInCheckSq = useMemo(() => {
    if (!isCheck) return null;
    const b = game.board();
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const p = b[r][c];
        if (p && p.type === "k" && p.color === turn) {
          return `${FILES[c]}${RANKS[r]}` as Square;
        }
      }
    }
    return null;
  }, [game, isCheck, turn]);

  return (
    <div className="space-y-6 pb-12">
      {/* Header & Controls */}
      <div className="rounded-2xl bg-white border border-[#e3eae6] p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-[#eef9e4] border border-[#c6ec9f] flex items-center justify-center shrink-0">
              <Cpu className="w-6 h-6 text-[#46a302]" />
            </div>
            <div>
              <h1 className="font-display text-2xl font-extrabold text-[#18221e] tracking-tight">
                Chess vs AI
              </h1>
              <p className="text-sm text-[#586a61]">
                {statusText} · Difficulty: {difficulty[0].toUpperCase() + difficulty.slice(1)}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex p-1 rounded-xl bg-[#ebf1ee]" role="tablist">
              {(["easy", "medium", "hard"] as Difficulty[]).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setDifficulty(d)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold capitalize cursor-pointer ${
                    difficulty === d ? "bg-white text-[#18221e] shadow-sm" : "text-[#586a61]"
                  }`}
                >
                  {d}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => startNewGame(playerSide === "w" ? "b" : "w")}
              className="btn-tactile btn-neutral px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap cursor-pointer"
            >
              Play as {playerSide === "w" ? "Black" : "White"}
            </button>
          </div>
        </div>
      </div>

      {/* Main Board + Side Controls */}
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_280px] gap-6 items-start">
        {/* Chessboard Container */}
        <div className="rounded-2xl bg-white border border-[#e3eae6] p-4 sm:p-6 flex flex-col items-center gap-4">
          {/* Captured by Opponent */}
          <div className="w-full max-w-[520px] flex items-center justify-between text-xs font-bold text-[#5a6c63]">
            <span>{playerSide === "w" ? "AI (Black)" : "AI (White)"}</span>
            <span className="text-base tracking-tight min-h-6">
              {(playerSide === "w" ? capturedByBlack : capturedByWhite).map((p, i) => (
                <span key={`ai-cap-${i}`}>{PIECE_GLYPHS[`${playerSide}${p}`]}</span>
              ))}
            </span>
          </div>

          {/* 8x8 Interactive Board */}
          <div className="w-full max-w-[520px] aspect-square grid grid-cols-8 grid-rows-8 rounded-xl overflow-hidden border-4 border-[#3c4d32] shadow-md select-none">
            {boardRanks.map((rank, rIdx) =>
              boardFiles.map((file, fIdx) => {
                const sq = `${file}${rank}` as Square;
                const piece = game.get(sq);
                const isLight = (rIdx + fIdx) % 2 === 0;
                const isSelected = selectedSq === sq;
                const isLegal = legalTargets.includes(sq);
                const isLast = lastMove && (lastMove.from === sq || lastMove.to === sq);
                const isKingDanger = kingInCheckSq === sq;

                let bgClass = isLight ? "bg-[#eeeed2]" : "bg-[#769656]";
                if (isLast) bgClass = isLight ? "bg-[#f6f669]" : "bg-[#baca44]";
                if (isSelected) bgClass = "bg-[#f7d859]";
                if (isKingDanger) bgClass = "bg-[#f06060]";

                return (
                  <button
                    key={sq}
                    type="button"
                    onClick={() => handleSquareClick(sq)}
                    aria-label={`${sq}${piece ? ` ${piece.color === "w" ? "White" : "Black"} ${piece.type}` : ""}`}
                    className={`${bgClass} relative flex items-center justify-center transition-colors cursor-pointer`}
                  >
                    {fIdx === 0 && (
                      <span
                        className={`absolute top-0.5 left-1 text-[10px] font-bold ${
                          isLight ? "text-[#769656]" : "text-[#eeeed2]"
                        }`}
                      >
                        {rank}
                      </span>
                    )}
                    {rIdx === 7 && (
                      <span
                        className={`absolute bottom-0.5 right-1 text-[10px] font-bold ${
                          isLight ? "text-[#769656]" : "text-[#eeeed2]"
                        }`}
                      >
                        {file}
                      </span>
                    )}

                    {isLegal && !piece && (
                      <span className="w-3.5 h-3.5 rounded-full bg-black/22" />
                    )}
                    {isLegal && piece && (
                      <span className="absolute inset-1 rounded-full border-4 border-black/25 pointer-events-none" />
                    )}

                    {piece && (
                      <span
                        className={`text-[clamp(1.6rem,4.6vw,3rem)] leading-none ${
                          piece.color === "w"
                            ? "text-white drop-shadow-[0_1.5px_1.5px_rgba(0,0,0,0.65)]"
                            : "text-[#1b221e] drop-shadow-[0_1px_0.5px_rgba(255,255,255,0.25)]"
                        }`}
                      >
                        {PIECE_GLYPHS[`${piece.color}${piece.type}`]}
                      </span>
                    )}
                  </button>
                );
              })
            )}
          </div>

          {/* Captured by Player */}
          <div className="w-full max-w-[520px] flex items-center justify-between text-xs font-bold text-[#5a6c63]">
            <span>{playerSide === "w" ? "You (White)" : "You (Black)"}</span>
            <span className="text-base tracking-tight min-h-6">
              {(playerSide === "w" ? capturedByWhite : capturedByBlack).map((p, i) => (
                <span key={`p-cap-${i}`}>{PIECE_GLYPHS[`${playerSide === "w" ? "b" : "w"}${p}`]}</span>
              ))}
            </span>
          </div>

          {/* End-of-game Banner */}
          {isOver && (
            <div className="w-full max-w-[520px] rounded-2xl bg-[#eef9e4] border border-[#b7e48f] p-4 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <Trophy className="w-7 h-7 text-[#ff9600]" />
                <div>
                  <div className="font-display text-lg font-extrabold text-[#18221e]">
                    {statusText}
                  </div>
                  <div className="text-xs text-[#4f6d2f]">
                    Tap New Game to play another match.
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => startNewGame(playerSide)}
                className="btn-tactile btn-leaf px-4 py-2.5 rounded-xl text-xs font-bold whitespace-nowrap cursor-pointer"
              >
                New Game
              </button>
            </div>
          )}
        </div>

        {/* Right Side Control & Move List Panel */}
        <div className="space-y-4">
          <div className="rounded-2xl bg-white border border-[#e3eae6] p-5 space-y-2.5">
            <button
              type="button"
              onClick={handleAskCoachHint}
              disabled={hintLoading || isOver || turn !== playerSide}
              className="btn-tactile btn-sky w-full py-3 px-4 rounded-xl text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-55"
            >
              {hintLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Lightbulb className="w-4 h-4" />}
              AI Coach Hint
            </button>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleUndo}
                disabled={history.length === 0 || aiThinking}
                className="btn-tactile btn-neutral py-2.5 px-3 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Undo2 className="w-3.5 h-3.5" />
                Undo
              </button>
              <button
                type="button"
                onClick={() => setFlipped((f) => !f)}
                className="btn-tactile btn-neutral py-2.5 px-3 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <FlipVertical2 className="w-3.5 h-3.5" />
                Flip
              </button>
            </div>
            <button
              type="button"
              onClick={() => startNewGame(playerSide)}
              className="btn-tactile btn-neutral w-full py-2.5 px-4 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              New Game
            </button>
          </div>

          {hintText && (
            <div className="rounded-2xl bg-[#f0f9ff] border border-[#bfe2f7] p-4 space-y-2 animate-pop-in">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[#0e72a8]">AI Coach ({knownMeta.name})</span>
                <button
                  type="button"
                  onClick={() => speakText(hintText, knownMeta.speechLang, 0.94)}
                  aria-label="Hear hint"
                  className="text-[#0e72a8] hover:text-[#084c72] cursor-pointer"
                >
                  <Volume2 className="w-4 h-4" />
                </button>
              </div>
              <p className="text-sm text-[#14435f] leading-relaxed">{hintText}</p>
            </div>
          )}
          {hintError && (
            <div className="rounded-xl bg-[#fff3f3] border border-[#f5c7c7] p-3 text-xs text-[#9c2222]">
              {hintError}
            </div>
          )}

          {/* Algebraic Move History */}
          <div className="rounded-2xl bg-white border border-[#e3eae6] p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-sm font-bold text-[#18221e]">Moves</h2>
              <span className="text-xs text-[#64756d] tabular-nums">{history.length}</span>
            </div>
            {history.length === 0 ? (
              <p className="text-xs text-[#73857c]">Tap any piece to make your first move.</p>
            ) : (
              <div className="max-h-56 overflow-y-auto grid grid-cols-2 gap-x-4 gap-y-1 text-xs font-semibold tabular-nums">
                {Array.from({ length: Math.ceil(history.length / 2) }, (_, i) => (
                  <div key={i} className="contents">
                    <span className="text-[#18221e]">
                      {i + 1}. {history[i * 2]}
                    </span>
                    <span className="text-[#56685f]">{history[i * 2 + 1] ?? ""}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
