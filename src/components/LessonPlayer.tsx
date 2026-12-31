import { useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  Heart,
  HelpCircle,
  Loader2,
  Turtle,
  Volume2,
  X,
  XCircle,
} from "lucide-react";
import type { Course, Exercise, LessonNode, UnitSection } from "../types/learning";
import { playSoundEffect, speakText } from "../utils/audio";

interface LessonPlayerProps {
  course: Course;
  unit: UnitSection;
  lesson: LessonNode;
  hearts: number;
  soundEnabled: boolean;
  onExit: () => void;
  onRecordResult: (correct: boolean, exercise: Exercise) => void;
  onComplete: (xpEarned: number, accuracy: number) => void;
  onRefillPractice: () => void;
  nextLevelLabel?: string;
  onNextLevel?: () => void;
}

function shuffleArray<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function LessonPlayer({
  course,
  unit,
  lesson,
  hearts,
  soundEnabled,
  onExit,
  onRecordResult,
  onComplete,
  onRefillPractice,
  nextLevelLabel,
  onNextLevel,
}: LessonPlayerProps) {
  const [index, setIndex] = useState(0);
  const [selectedOption, setSelectedOption] = useState<string | null>(null);
  const [selectedTokenIds, setSelectedTokenIds] = useState<number[]>([]);
  const [feedback, setFeedback] = useState<"idle" | "correct" | "wrong">("idle");
  const [correctCount, setCorrectCount] = useState(0);
  const [finished, setFinished] = useState(false);

  // Match-pairs state
  const [pickedTargetId, setPickedTargetId] = useState<string | null>(null);
  const [pickedEnglishId, setPickedEnglishId] = useState<string | null>(null);
  const [matchedIds, setMatchedIds] = useState<string[]>([]);
  const [mismatchPair, setMismatchPair] = useState(false);

  // Server-side Gemini grammar explanation state
  const [coachLoading, setCoachLoading] = useState(false);
  const [coachText, setCoachText] = useState<string | null>(null);
  const [coachError, setCoachError] = useState<string | null>(null);

  const exercise = lesson.exercises[index];
  const progressPct = finished
    ? 100
    : Math.round(((index + (feedback !== "idle" ? 1 : 0)) / lesson.exercises.length) * 100);

  const shuffledEnglish = useMemo(() => {
    if (exercise?.type !== "match-pairs" || !exercise.pairs) return [];
    return shuffleArray(exercise.pairs);
  }, [exercise]);

  useEffect(() => {
    setSelectedOption(null);
    setSelectedTokenIds([]);
    setFeedback("idle");
    setPickedTargetId(null);
    setPickedEnglishId(null);
    setMatchedIds([]);
    setMismatchPair(false);
    setCoachText(null);
    setCoachError(null);
    if (exercise?.type === "listening" && exercise.speechText) {
      const timer = setTimeout(() => {
        speakText(exercise.speechText!, course.speechLang, 0.92);
      }, 260);
      return () => clearTimeout(timer);
    }
  }, [index, exercise, course.speechLang]);

  const canCheck = useMemo(() => {
    if (!exercise) return false;
    if (exercise.type === "multiple-choice" || exercise.type === "listening" || exercise.type === "fill-blank") {
      return selectedOption !== null;
    }
    if (exercise.type === "word-bank") {
      return selectedTokenIds.length > 0;
    }
    if (exercise.type === "match-pairs") {
      return (exercise.pairs?.length ?? 0) > 0 && matchedIds.length === (exercise.pairs?.length ?? 0);
    }
    return false;
  }, [exercise, selectedOption, selectedTokenIds, matchedIds]);

  const getCurrentUserAnswer = (): string => {
    if (!exercise) return "";
    if (exercise.type === "word-bank") {
      const bank = exercise.wordBank ?? [];
      return selectedTokenIds.map((idx) => bank[idx]).join(" ");
    }
    return selectedOption ?? "";
  };

  const handleMatchAttempt = (targetId: string, englishId: string) => {
    if (targetId === englishId) {
      playSoundEffect("correct", soundEnabled);
      const next = [...matchedIds, targetId];
      setMatchedIds(next);
      setPickedTargetId(null);
      setPickedEnglishId(null);
      if (exercise.pairs && next.length === exercise.pairs.length) {
        setFeedback("correct");
        setCorrectCount((c) => c + 1);
        onRecordResult(true, exercise);
      }
    } else {
      playSoundEffect("wrong", soundEnabled);
      setMismatchPair(true);
      setTimeout(() => {
        setMismatchPair(false);
        setPickedTargetId(null);
        setPickedEnglishId(null);
      }, 420);
    }
  };

  const handleCheck = () => {
    if (!exercise || !canCheck || feedback !== "idle") return;
    if (exercise.type === "match-pairs") return;

    let isCorrect = false;
    if (exercise.type === "word-bank") {
      const bank = exercise.wordBank ?? [];
      const built = selectedTokenIds.map((i) => bank[i]);
      const expected = exercise.answerTokens ?? [];
      isCorrect =
        built.length === expected.length &&
        built.every((tok, idx) => tok.toLowerCase() === expected[idx].toLowerCase());
    } else {
      isCorrect = selectedOption === exercise.answer;
    }

    setFeedback(isCorrect ? "correct" : "wrong");
    if (isCorrect) {
      setCorrectCount((c) => c + 1);
      playSoundEffect("correct", soundEnabled);
    } else {
      playSoundEffect("wrong", soundEnabled);
    }
    onRecordResult(isCorrect, exercise);
  };

  const handleContinue = () => {
    if (index + 1 >= lesson.exercises.length) {
      const accuracy = Math.round((correctCount / lesson.exercises.length) * 100);
      playSoundEffect("complete", soundEnabled);
      setFinished(true);
      onComplete(lesson.xpReward, accuracy);
    } else {
      setIndex((i) => i + 1);
    }
  };

  const handleAskCoach = async () => {
    if (!exercise || coachLoading) return;
    setCoachLoading(true);
    setCoachError(null);
    try {
      const res = await fetch("/api/coach/explain", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          language: course.name,
          prompt: exercise.blankSentence || exercise.prompt,
          correctAnswer: exercise.answer || "",
          userAnswer: getCurrentUserAnswer(),
        }),
      });
      const data = (await res.json()) as { explanation?: string; error?: string };
      if (!res.ok || !data.explanation) {
        setCoachError(data.error || "Could not load explanation right now.");
      } else {
        setCoachText(data.explanation);
      }
    } catch {
      setCoachError("Network error while fetching explanation.");
    } finally {
      setCoachLoading(false);
    }
  };

  if (finished) {
    const accuracy = Math.round((correctCount / lesson.exercises.length) * 100);
    return (
      <div className="min-h-screen bg-white flex flex-col items-center justify-center px-6 py-12">
        <div className="max-w-md w-full text-center space-y-6 animate-pop-in">
          <img
            src="/src/assets/images/mascot_guide_1798716028850.jpg"
            alt="Celebrating songbird guide"
            referrerPolicy="no-referrer"
            className="w-36 h-36 mx-auto rounded-3xl object-cover"
          />
          <div className="space-y-1.5">
            <h1 className="font-display text-3xl font-extrabold text-[#18221e] tracking-tight">
              Lesson complete
            </h1>
            <p className="text-[#56685f] text-base">
              You finished <span className="font-semibold text-[#18221e]">{lesson.title}</span> in Unit {unit.number}.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-4 pt-2">
            <div className="rounded-2xl border-2 border-[#ffd699] bg-[#fffaf0] p-4">
              <div className="text-xs font-bold text-[#c47200]">Total XP</div>
              <div className="font-display text-3xl font-extrabold text-[#e68600] mt-1 tabular-nums">
                +{lesson.xpReward}
              </div>
            </div>
            <div className="rounded-2xl border-2 border-[#c6ef9f] bg-[#f4fce9] p-4">
              <div className="text-xs font-bold text-[#3f8e02]">Accuracy</div>
              <div className="font-display text-3xl font-extrabold text-[#4fa802] mt-1 tabular-nums">
                {accuracy}%
              </div>
            </div>
          </div>

          <div className="space-y-2.5">
            {onNextLevel && (
              <button
                type="button"
                onClick={onNextLevel}
                className="btn-tactile btn-leaf w-full py-3.5 rounded-2xl text-base font-bold cursor-pointer"
              >
                {nextLevelLabel ?? "Next Level"}
              </button>
            )}
            <button
              type="button"
              onClick={onExit}
              className={`btn-tactile w-full py-3.5 rounded-2xl text-base font-bold cursor-pointer ${
                onNextLevel ? "btn-neutral" : "btn-leaf"
              }`}
            >
              {onNextLevel ? "Back to Levels" : "Back to Learning Path"}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-white flex flex-col">
      {/* Top Progress Header */}
      <header className="w-full max-w-4xl mx-auto px-5 py-5 flex items-center gap-4">
        <button
          type="button"
          onClick={onExit}
          aria-label="Exit lesson"
          className="p-2 rounded-xl text-[#6e7e76] hover:bg-[#f1f5f3] hover:text-[#18221e] transition-colors cursor-pointer"
        >
          <X className="w-6 h-6" />
        </button>
        <div
          className="flex-1 h-4 rounded-full bg-[#e6ede9] overflow-hidden"
          role="progressbar"
          aria-valuenow={progressPct}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div
            className="h-full rounded-full bg-[#58cc02] transition-transform duration-300 origin-left"
            style={{ transform: `scaleX(${Math.max(0.05, progressPct / 100)})` }}
          />
        </div>
        <div className="flex items-center gap-1.5 text-[#ff4b4b] font-bold text-base tabular-nums shrink-0">
          <Heart className="w-5 h-5 fill-[#ff4b4b]" />
          <span>{hearts}</span>
        </div>
      </header>

      {/* Main Exercise Area */}
      <main className="flex-1 w-full max-w-2xl mx-auto px-5 py-6 flex flex-col justify-center">
        {hearts === 0 && feedback === "idle" ? (
          <div className="text-center space-y-5 py-10">
            <h2 className="font-display text-2xl font-bold text-[#18221e]">
              You ran out of hearts
            </h2>
            <p className="text-[#5a6c63]">
              Practice past mistakes or flashcards to earn hearts back and keep your streak alive.
            </p>
            <div className="flex flex-col sm:flex-row gap-3 justify-center">
              <button
                type="button"
                onClick={onRefillPractice}
                className="btn-tactile btn-sky px-6 py-3 rounded-xl text-sm font-bold cursor-pointer"
              >
                Go to Practice
              </button>
              <button
                type="button"
                onClick={onExit}
                className="btn-tactile btn-neutral px-6 py-3 rounded-xl text-sm font-bold cursor-pointer"
              >
                Return to Path
              </button>
            </div>
          </div>
        ) : exercise ? (
          <div className="space-y-8 animate-pop-in">
            <div className="space-y-2">
              <div className="text-xs font-bold text-[#6e7e76]">
                {unit.title} · Question {index + 1} of {lesson.exercises.length}
              </div>
              <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[#18221e] tracking-tight text-balance">
                {exercise.instruction}
              </h1>
            </div>

            {/* Prompt & Audio Controls */}
            {exercise.type !== "match-pairs" && (
              <div className="rounded-2xl bg-[#f7faf8] border border-[#e3eae6] p-5 flex items-center gap-4">
                {exercise.speechText && (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => speakText(exercise.speechText!, course.speechLang, 0.94)}
                      aria-label="Play audio"
                      className="btn-tactile btn-sky w-12 h-12 rounded-2xl flex items-center justify-center cursor-pointer"
                    >
                      <Volume2 className="w-6 h-6" />
                    </button>
                    <button
                      type="button"
                      onClick={() => speakText(exercise.speechText!, course.speechLang, 0.65)}
                      aria-label="Play slowly"
                      title="Play slowly"
                      className="btn-tactile btn-neutral w-10 h-10 rounded-xl flex items-center justify-center text-[#1cb0f6] cursor-pointer"
                    >
                      <Turtle className="w-5 h-5" />
                    </button>
                  </div>
                )}
                <div className="min-w-0">
                  <p className="text-lg sm:text-xl font-bold text-[#18221e] leading-snug">
                    {exercise.type === "fill-blank" ? exercise.blankSentence : exercise.prompt}
                  </p>
                  {exercise.romanization && (
                    <p className="text-sm text-[#607369] mt-0.5">{exercise.romanization}</p>
                  )}
                </div>
              </div>
            )}

            {/* Multiple Choice / Listening / Fill-in-Blank Options */}
            {(exercise.type === "multiple-choice" ||
              exercise.type === "listening" ||
              exercise.type === "fill-blank") && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {(exercise.options ?? []).map((opt, optIdx) => {
                  const active = selectedOption === opt;
                  return (
                    <button
                      key={opt}
                      type="button"
                      disabled={feedback !== "idle"}
                      onClick={() => {
                        playSoundEffect("tap", soundEnabled);
                        setSelectedOption(opt);
                      }}
                      className={`btn-tactile w-full text-left px-5 py-4 rounded-2xl border-2 font-semibold text-base flex items-center gap-3 cursor-pointer ${
                        active
                          ? "bg-[#e7f7ff] border-[#1cb0f6] text-[#0871a3] shadow-[0_3px_0_#1cb0f6]"
                          : "bg-white border-[#dde5e1] text-[#1d2b24] shadow-[0_3px_0_#dde5e1] hover:bg-[#f5f8f6]"
                      }`}
                    >
                      <span
                        className={`w-7 h-7 rounded-lg text-xs font-bold flex items-center justify-center shrink-0 tabular-nums ${
                          active
                            ? "bg-[#1cb0f6] text-white"
                            : "bg-[#edf2ef] text-[#5e7067]"
                        }`}
                      >
                        {optIdx + 1}
                      </span>
                      <span>{opt}</span>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Word Bank Sentence Builder */}
            {exercise.type === "word-bank" && (
              <div className="space-y-6">
                <div className="min-h-20 rounded-2xl border-2 border-dashed border-[#cfd9d4] bg-[#fafcfb] p-4 flex flex-wrap gap-2.5 items-start">
                  {selectedTokenIds.length === 0 ? (
                    <span className="text-sm text-[#8a9991] self-center">
                      Tap words below to build your translation
                    </span>
                  ) : (
                    selectedTokenIds.map((tokIdx) => (
                      <button
                        key={`sel-${tokIdx}`}
                        type="button"
                        disabled={feedback !== "idle"}
                        onClick={() => {
                          playSoundEffect("tap", soundEnabled);
                          setSelectedTokenIds((prev) => prev.filter((id) => id !== tokIdx));
                        }}
                        className="btn-tactile px-4 py-2 rounded-xl bg-white border-2 border-[#1cb0f6] text-[#0a7ab0] font-bold text-sm shadow-[0_3px_0_#1cb0f6] cursor-pointer"
                      >
                        {exercise.wordBank?.[tokIdx]}
                      </button>
                    ))
                  )}
                </div>

                <div className="flex flex-wrap gap-2.5 justify-center">
                  {(exercise.wordBank ?? []).map((token, tokIdx) => {
                    const used = selectedTokenIds.includes(tokIdx);
                    return (
                      <button
                        key={`bank-${tokIdx}-${token}`}
                        type="button"
                        disabled={used || feedback !== "idle"}
                        onClick={() => {
                          playSoundEffect("tap", soundEnabled);
                          setSelectedTokenIds((prev) => [...prev, tokIdx]);
                        }}
                        className={`btn-tactile px-4 py-2.5 rounded-xl border-2 font-bold text-sm cursor-pointer ${
                          used
                            ? "bg-[#eaefec] border-[#eaefec] text-transparent pointer-events-none"
                            : "bg-white border-[#dce4df] text-[#1d2b24] shadow-[0_3px_0_#dce4df] hover:bg-[#f4f8f6]"
                        }`}
                      >
                        {token}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Matching Pairs */}
            {exercise.type === "match-pairs" && exercise.pairs && (
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-3">
                  {exercise.pairs.map((pair) => {
                    const done = matchedIds.includes(pair.id);
                    const picked = pickedTargetId === pair.id;
                    return (
                      <button
                        key={`t-${pair.id}`}
                        type="button"
                        disabled={done}
                        onClick={() => {
                          playSoundEffect("tap", soundEnabled);
                          if (pair.target) speakText(pair.target, course.speechLang, 0.95);
                          if (pickedEnglishId) {
                            handleMatchAttempt(pair.id, pickedEnglishId);
                          } else {
                            setPickedTargetId(picked ? null : pair.id);
                          }
                        }}
                        className={`btn-tactile w-full py-4 px-4 rounded-2xl border-2 font-bold text-sm sm:text-base transition-colors cursor-pointer ${
                          done
                            ? "bg-[#eef9e4] border-[#b7e48f] text-[#4f9a0d] opacity-65 cursor-default"
                            : picked && mismatchPair
                              ? "bg-[#ffeaea] border-[#ff4b4b] text-[#c72a2a]"
                              : picked
                                ? "bg-[#e7f7ff] border-[#1cb0f6] text-[#0871a3] shadow-[0_3px_0_#1cb0f6]"
                                : "bg-white border-[#dce4df] text-[#1d2b24] shadow-[0_3px_0_#dce4df] hover:bg-[#f5f8f6]"
                        }`}
                      >
                        <div>{pair.target}</div>
                        {pair.romanization && (
                          <div className="text-xs font-medium text-[#64756d] mt-0.5">
                            {pair.romanization}
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
                <div className="space-y-3">
                  {shuffledEnglish.map((pair) => {
                    const done = matchedIds.includes(pair.id);
                    const picked = pickedEnglishId === pair.id;
                    return (
                      <button
                        key={`e-${pair.id}`}
                        type="button"
                        disabled={done}
                        onClick={() => {
                          playSoundEffect("tap", soundEnabled);
                          if (pickedTargetId) {
                            handleMatchAttempt(pickedTargetId, pair.id);
                          } else {
                            setPickedEnglishId(picked ? null : pair.id);
                          }
                        }}
                        className={`btn-tactile w-full py-4 px-4 rounded-2xl border-2 font-bold text-sm sm:text-base transition-colors cursor-pointer ${
                          done
                            ? "bg-[#eef9e4] border-[#b7e48f] text-[#4f9a0d] opacity-65 cursor-default"
                            : picked && mismatchPair
                              ? "bg-[#ffeaea] border-[#ff4b4b] text-[#c72a2a]"
                              : picked
                                ? "bg-[#e7f7ff] border-[#1cb0f6] text-[#0871a3] shadow-[0_3px_0_#1cb0f6]"
                                : "bg-white border-[#dce4df] text-[#1d2b24] shadow-[0_3px_0_#dce4df] hover:bg-[#f5f8f6]"
                        }`}
                      >
                        {pair.english}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Inline Grammar Coach Tip */}
            {coachText && (
              <div className="rounded-2xl bg-[#f0f9ff] border border-[#bde2f8] p-4 text-sm text-[#104766] animate-pop-in">
                <div className="font-bold text-[#0b6ea6] mb-1">Grammar tip</div>
                <p className="leading-relaxed">{coachText}</p>
              </div>
            )}
            {coachError && (
              <div className="rounded-2xl bg-[#fff4f4] border border-[#f5c7c7] p-4 text-sm text-[#8d2121]">
                {coachError}
              </div>
            )}
          </div>
        ) : null}
      </main>

      {/* Bottom Action & Feedback Dock */}
      <footer
        className={`border-t transition-colors ${
          feedback === "correct"
            ? "bg-[#eaf9db] border-[#c4e89f]"
            : feedback === "wrong"
              ? "bg-[#ffebeb] border-[#f4c0c0]"
              : "bg-white border-[#e5ece8]"
        }`}
      >
        <div className="w-full max-w-4xl mx-auto px-5 py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            {feedback === "correct" && (
              <>
                <CheckCircle2 className="w-8 h-8 text-[#46a302] shrink-0 mt-0.5" />
                <div>
                  <div className="font-display text-lg font-extrabold text-[#367e02]">
                    Correct
                  </div>
                  {exercise?.tip && (
                    <p className="text-sm text-[#3f6f1c] mt-0.5">{exercise.tip}</p>
                  )}
                </div>
              </>
            )}
            {feedback === "wrong" && (
              <>
                <XCircle className="w-8 h-8 text-[#d93535] shrink-0 mt-0.5" />
                <div>
                  <div className="font-display text-lg font-extrabold text-[#b42323]">
                    Correct answer: {exercise?.answer}
                  </div>
                  <div className="flex flex-wrap items-center gap-3 mt-1">
                    {exercise?.tip && (
                      <p className="text-sm text-[#7f2b2b]">{exercise.tip}</p>
                    )}
                    <button
                      type="button"
                      onClick={handleAskCoach}
                      disabled={coachLoading}
                      className="inline-flex items-center gap-1.5 text-sm font-bold text-[#0e72a8] hover:underline cursor-pointer"
                    >
                      {coachLoading ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <HelpCircle className="w-4 h-4" />
                      )}
                      {coachLoading ? "Loading tip..." : "Explain why"}
                    </button>
                  </div>
                </div>
              </>
            )}
            {feedback === "idle" && exercise?.type !== "match-pairs" && (
              <button
                type="button"
                onClick={handleContinue}
                className="text-sm font-bold text-[#6e7e76] hover:text-[#18221e] px-3 py-2 rounded-xl hover:bg-[#f2f6f4] transition-colors cursor-pointer"
              >
                Skip for now
              </button>
            )}
          </div>

          <div className="shrink-0">
            {feedback === "idle" ? (
              <button
                type="button"
                onClick={handleCheck}
                disabled={!canCheck}
                className={`btn-tactile w-full sm:w-44 py-3.5 px-6 rounded-2xl text-sm font-extrabold cursor-pointer ${
                  canCheck
                    ? "btn-leaf"
                    : "bg-[#e5ebe8] text-[#96a59d] shadow-none cursor-not-allowed"
                }`}
              >
                Check
              </button>
            ) : (
              <button
                type="button"
                onClick={handleContinue}
                className={`btn-tactile w-full sm:w-44 py-3.5 px-6 rounded-2xl text-sm font-extrabold cursor-pointer ${
                  feedback === "correct" ? "btn-leaf" : "btn-coral"
                }`}
              >
                Continue
              </button>
            )}
          </div>
        </div>
      </footer>
    </div>
  );
}
