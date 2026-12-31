import { useMemo, useState } from "react";
import {
  Bookmark,
  Check,
  ChevronLeft,
  ChevronRight,
  Heart,
  Layers,
  Play,
  RotateCw,
  Trash2,
  Volume2,
} from "lucide-react";
import { COURSES } from "../data/courses";
import {
  KNOWN_LANGUAGE_OPTIONS,
  QUESTIONS_PER_PRACTICE_LEVEL,
  TOTAL_PRACTICE_LEVELS,
  buildPracticeLevel,
  getLanguageMeta,
  getPracticeLevelTier,
} from "../data/practiceLevels";
import type {
  Course,
  CourseId,
  KnownLangId,
  LessonNode,
  MissedExercise,
  SavedTranslation,
  UnitSection,
} from "../types/learning";
import { speakText } from "../utils/audio";

interface PracticeViewProps {
  course: Course;
  knownLangId: KnownLangId;
  completedPracticeLevels: Record<string, number[]>;
  hearts: number;
  missedExercises: MissedExercise[];
  savedTranslations: SavedTranslation[];
  onSelectKnownLang: (id: KnownLangId) => void;
  onSelectCourse: (id: CourseId) => void;
  onStartPracticeLevel: (unit: UnitSection, lesson: LessonNode, levelNumber: number, pairKey: string) => void;
  onStartMistakeReview: (unit: UnitSection, lesson: LessonNode) => void;
  onFinishFlashcards: (xpEarned: number, restoreHearts: number) => void;
  onRemoveSaved: (id: string) => void;
  onRefillHearts: () => void;
  onOpenTranslate: () => void;
}

type PracticeTab = "levels1000" | "flashcards" | "mistakes" | "phrasebook";

const PAGE_SIZE = 20;

const RANGES = [
  { label: "1–100", start: 1, end: 100 },
  { label: "101–250", start: 101, end: 250 },
  { label: "251–500", start: 251, end: 500 },
  { label: "501–750", start: 501, end: 750 },
  { label: "751–1000", start: 751, end: 1000 },
];

export function PracticeView({
  course,
  knownLangId,
  completedPracticeLevels,
  hearts,
  missedExercises,
  savedTranslations,
  onSelectKnownLang,
  onSelectCourse,
  onStartPracticeLevel,
  onStartMistakeReview,
  onFinishFlashcards,
  onRemoveSaved,
  onRefillHearts,
  onOpenTranslate,
}: PracticeViewProps) {
  const [tab, setTab] = useState<PracticeTab>("levels1000");
  const [rangeIdx, setRangeIdx] = useState(0);
  const [pageStart, setPageStart] = useState(1);
  const [jumpInput, setJumpInput] = useState("");
  const [cardIndex, setCardIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [deckRewarded, setDeckRewarded] = useState(false);

  const pairKey = `${knownLangId}-${course.id}`;
  const knownMeta = getLanguageMeta(knownLangId);
  const completedList = completedPracticeLevels[pairKey] ?? [];
  const nextLevel = useMemo(() => {
    for (let lv = 1; lv <= TOTAL_PRACTICE_LEVELS; lv++) {
      if (!completedList.includes(lv)) return lv;
    }
    return 1;
  }, [completedList]);

  const activeRange = RANGES[rangeIdx];
  const visibleLevels = useMemo(() => {
    const start = Math.max(activeRange.start, pageStart);
    const end = Math.min(activeRange.end, start + PAGE_SIZE - 1);
    const list: number[] = [];
    for (let i = start; i <= end; i++) list.push(i);
    return list;
  }, [activeRange, pageStart]);

  const deck = useMemo(
    () => course.units.flatMap((u) => u.phrases.map((p) => ({ ...p, unitTitle: u.title }))),
    [course]
  );
  const currentCard = deck[cardIndex % Math.max(1, deck.length)];

  const handleLaunchLevel = (lv: number) => {
    const { unit, lesson } = buildPracticeLevel(knownLangId, course.id, lv);
    onStartPracticeLevel(unit, lesson, lv, pairKey);
  };

  const handleJump = (e: React.FormEvent) => {
    e.preventDefault();
    const num = Number(jumpInput);
    if (!Number.isFinite(num) || num < 1 || num > TOTAL_PRACTICE_LEVELS) return;
    const lv = Math.floor(num);
    handleLaunchLevel(lv);
  };

  const handleLaunchMistakeSession = () => {
    const items = missedExercises.filter((m) => m.courseId === course.id);
    const chosen = (items.length > 0 ? items : missedExercises).slice(0, 6);
    if (chosen.length === 0) return;

    const syntheticUnit: UnitSection = {
      id: "review-unit",
      number: 0,
      title: "Mistake Review",
      description: "Revisit challenging prompts to lock them in.",
      color: "sky",
      grammarTip: "",
      grammarExample: { target: "", english: "" },
      phrases: [],
      lessons: [],
    };
    const syntheticLesson: LessonNode = {
      id: `review-${Date.now()}`,
      title: "Targeted Review",
      kind: "review",
      xpReward: Math.max(10, chosen.length * 5),
      exercises: chosen.map((m) => m.exercise),
    };
    onStartMistakeReview(syntheticUnit, syntheticLesson);
  };

  const handleNextCard = () => {
    setFlipped(false);
    if (cardIndex + 1 >= deck.length) {
      if (!deckRewarded) {
        onFinishFlashcards(10, 1);
        setDeckRewarded(true);
      }
      setCardIndex(0);
    } else {
      setCardIndex((i) => i + 1);
    }
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Header + Bilingual Language Pair Switcher */}
      <div className="rounded-2xl bg-white border border-[#e3eae6] p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <img
              src="/src/assets/images/lesson_cafe_icon_1798716030193.jpg"
              alt="Study notebook and coffee illustration"
              referrerPolicy="no-referrer"
              className="w-16 h-16 rounded-2xl object-cover shrink-0 border border-[#edf2ef]"
            />
            <div>
              <h1 className="font-display text-2xl font-bold text-[#18221e] tracking-tight">
                Practice Hub · 1,000 Levels
              </h1>
              <p className="text-sm text-[#5c6f66] mt-0.5 tabular-nums">
                {completedList.length} / {TOTAL_PRACTICE_LEVELS} levels done · {QUESTIONS_PER_PRACTICE_LEVEL} questions per level (25,000 total)
              </p>
            </div>
          </div>
          {hearts < 5 && (
            <button
              type="button"
              onClick={onRefillHearts}
              className="btn-tactile btn-coral px-4 py-2.5 rounded-xl text-sm font-bold inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Heart className="w-4 h-4 fill-white" />
              Restore Hearts
            </button>
          )}
        </div>

        {/* Known Language -> Target Language Picker */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-4 border-t border-[#ebf0ed]">
          <label className="space-y-1 block">
            <span className="text-xs font-bold text-[#52655c]">
              I understand (Samajh aati hai)
            </span>
            <select
              value={knownLangId}
              onChange={(e) => onSelectKnownLang(e.target.value as KnownLangId)}
              className="w-full rounded-xl border border-[#d6e0db] bg-[#f9fbfa] px-3.5 py-2.5 text-sm font-bold text-[#18221e] focus:outline-none focus:ring-2 focus:ring-[#58cc02]"
            >
              {KNOWN_LANGUAGE_OPTIONS.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.shortTag} · {l.name} ({l.nativeName})
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1 block">
            <span className="text-xs font-bold text-[#52655c]">
              I want to learn (Seekhni hai)
            </span>
            <select
              value={course.id}
              onChange={(e) => onSelectCourse(e.target.value as CourseId)}
              className="w-full rounded-xl border border-[#d6e0db] bg-[#f9fbfa] px-3.5 py-2.5 text-sm font-bold text-[#18221e] focus:outline-none focus:ring-2 focus:ring-[#1cb0f6]"
            >
              {COURSES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.shortTag} · {c.name} ({c.nativeName})
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      {/* Interactive Segmented Tabs */}
      <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[#ebf1ee]" role="tablist">
        {(
          [
            { id: "levels1000", label: "1,000 Levels" },
            { id: "flashcards", label: "Flashcards" },
            { id: "mistakes", label: `Mistakes (${missedExercises.length})` },
            { id: "phrasebook", label: `Phrasebook (${savedTranslations.length})` },
          ] as { id: PracticeTab; label: string }[]
        ).map((item) => {
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(item.id)}
              className={`px-4 py-2 rounded-lg text-sm font-bold whitespace-nowrap transition-colors cursor-pointer ${
                active
                  ? "bg-white text-[#18221e] shadow-sm"
                  : "text-[#586a61] hover:text-[#18221e]"
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>

      {/* 1,000-LEVEL PRACTICE ARENA */}
      {tab === "levels1000" && (
        <div className="space-y-5">
          {/* Quick Continue + Jump to Level */}
          <div className="rounded-2xl bg-gradient-to-r from-[#58cc02] to-[#45b800] p-5 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="text-xs font-bold text-white/90 tabular-nums">
                {knownMeta.name} → {course.name} · {QUESTIONS_PER_PRACTICE_LEVEL} questions per level
              </div>
              <h2 className="font-display text-xl sm:text-2xl font-extrabold">
                Continue Level {nextLevel}
              </h2>
              <p className="text-sm text-white/90">
                {getPracticeLevelTier(nextLevel)} · Super easy to master
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleLaunchLevel(nextLevel)}
              className="btn-tactile bg-white text-[#2e7000] hover:bg-[#f3fce9] px-6 py-3 rounded-xl text-sm font-extrabold inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer shadow-[0_4px_0_#d7ecc6]"
            >
              <Play className="w-4 h-4 fill-current" />
              Play Level {nextLevel}
            </button>
          </div>

          {/* Range Tabs & Jump Input */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {RANGES.map((r, idx) => (
                <button
                  key={r.label}
                  type="button"
                  onClick={() => {
                    setRangeIdx(idx);
                    setPageStart(r.start);
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold tabular-nums cursor-pointer ${
                    rangeIdx === idx
                      ? "bg-[#18221e] text-white"
                      : "bg-white border border-[#dce4df] text-[#4e6057] hover:bg-[#f2f6f4]"
                  }`}
                >
                  Lv {r.label}
                </button>
              ))}
            </div>

            <form onSubmit={handleJump} className="flex items-center gap-2">
              <input
                type="number"
                min={1}
                max={TOTAL_PRACTICE_LEVELS}
                value={jumpInput}
                onChange={(e) => setJumpInput(e.target.value)}
                placeholder="Level 1–1000"
                className="w-32 rounded-xl border border-[#d4dfda] bg-white px-3 py-2 text-xs font-bold tabular-nums focus:outline-none focus:ring-2 focus:ring-[#1cb0f6]"
              />
              <button
                type="submit"
                className="btn-tactile btn-sky px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap cursor-pointer"
              >
                Go
              </button>
            </form>
          </div>

          {/* 20 Levels per Page Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 gap-3">
            {visibleLevels.map((lv) => {
              const done = completedList.includes(lv);
              const isNext = lv === nextLevel;
              return (
                <button
                  key={lv}
                  type="button"
                  onClick={() => handleLaunchLevel(lv)}
                  className={`btn-tactile rounded-2xl border-2 p-4 text-left transition-colors cursor-pointer ${
                    done
                      ? "bg-[#eef9e4] border-[#8cd656] text-[#2c6b02]"
                      : isNext
                        ? "bg-[#e7f7ff] border-[#1cb0f6] text-[#096491]"
                        : "bg-white border-[#e1e9e4] text-[#18221e] hover:border-[#1cb0f6]"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-display text-lg font-extrabold tabular-nums">
                      Lv {lv}
                    </span>
                    {done ? (
                      <Check className="w-4 h-4 stroke-[3]" />
                    ) : (
                      <Layers className="w-4 h-4 opacity-50" />
                    )}
                  </div>
                  <div className="text-[11px] font-semibold opacity-80 mt-1 tabular-nums">
                    {QUESTIONS_PER_PRACTICE_LEVEL} questions
                  </div>
                </button>
              );
            })}
          </div>

          {/* Pagination Controls */}
          <div className="flex items-center justify-between pt-2">
            <button
              type="button"
              disabled={pageStart <= activeRange.start}
              onClick={() => setPageStart((p) => Math.max(activeRange.start, p - PAGE_SIZE))}
              className="btn-tactile btn-neutral px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1 disabled:opacity-45 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
              Prev 20
            </button>
            <span className="text-xs font-bold text-[#61736a] tabular-nums">
              Showing Levels {visibleLevels[0]}–{visibleLevels[visibleLevels.length - 1]} of 1,000
            </span>
            <button
              type="button"
              disabled={pageStart + PAGE_SIZE > activeRange.end}
              onClick={() => setPageStart((p) => Math.min(activeRange.end - PAGE_SIZE + 1, p + PAGE_SIZE))}
              className="btn-tactile btn-neutral px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1 disabled:opacity-45 cursor-pointer"
            >
              Next 20
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Flashcards Tab */}
      {tab === "flashcards" && currentCard && (
        <div className="space-y-5">
          <button
            type="button"
            onClick={() => setFlipped((f) => !f)}
            className="w-full min-h-64 rounded-2xl bg-white border-2 border-[#dce5e0] hover:border-[#1cb0f6] transition-colors p-8 flex flex-col items-center justify-center text-center gap-3 cursor-pointer shadow-sm"
          >
            <div className="text-xs font-bold text-[#6c7e75]">
              {flipped ? "Meaning" : `${course.name} · ${currentCard.unitTitle}`}
            </div>
            <div className="font-display text-3xl sm:text-4xl font-extrabold text-[#18221e] tracking-tight">
              {flipped ? currentCard.english : currentCard.target}
            </div>
            {!flipped && currentCard.romanization && (
              <div className="text-base text-[#5a6d64]">{currentCard.romanization}</div>
            )}
            <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0e93d1] mt-3">
              <RotateCw className="w-3.5 h-3.5" />
              Tap card to flip
            </div>
          </button>

          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => {
                setFlipped(false);
                setCardIndex((i) => (i - 1 + deck.length) % deck.length);
              }}
              className="btn-tactile btn-neutral px-4 py-2.5 rounded-xl text-sm font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
              Previous
            </button>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => speakText(currentCard.target, course.speechLang, 0.92)}
                aria-label="Pronounce phrase"
                className="btn-tactile btn-sky px-4 py-2.5 rounded-xl text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Volume2 className="w-4 h-4" />
                Listen
              </button>
              <span className="text-xs font-bold text-[#61736a] tabular-nums">
                {cardIndex + 1} / {deck.length}
              </span>
            </div>

            <button
              type="button"
              onClick={handleNextCard}
              className="btn-tactile btn-leaf px-4 py-2.5 rounded-xl text-sm font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              {cardIndex + 1 >= deck.length ? "Finish Deck" : "Next"}
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {deckRewarded && (
            <div className="rounded-xl bg-[#eef9e4] border border-[#c5eb9e] px-4 py-3 text-sm font-semibold text-[#3a8002] text-center">
              Deck complete: +10 XP and +1 Heart earned.
            </div>
          )}
        </div>
      )}

      {/* Mistakes Tab */}
      {tab === "mistakes" && (
        <div className="rounded-2xl bg-white border border-[#e3eae6] overflow-hidden">
          {missedExercises.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <h2 className="font-display text-lg font-bold text-[#18221e]">
                No mistakes queued
              </h2>
              <p className="text-sm text-[#607369] max-w-sm mx-auto">
                Whenever you miss a question in a lesson, it automatically lands here so you can review and master it.
              </p>
            </div>
          ) : (
            <>
              <div className="px-5 py-4 border-b border-[#ebf0ed] flex items-center justify-between gap-4">
                <div>
                  <h2 className="font-display text-base font-bold text-[#18221e]">
                    Ready to retry
                  </h2>
                  <p className="text-xs text-[#64756d] tabular-nums">
                    {missedExercises.length} saved questions from your lessons
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleLaunchMistakeSession}
                  className="btn-tactile btn-leaf px-5 py-2.5 rounded-xl text-sm font-bold whitespace-nowrap cursor-pointer"
                >
                  Review Now
                </button>
              </div>
              <div className="divide-y divide-[#ebf0ed]">
                {missedExercises.map((m) => (
                  <div key={m.exercise.id} className="px-5 py-4 space-y-1">
                    <div className="text-xs font-bold text-[#6c7e75]">
                      {m.lessonTitle}
                    </div>
                    <div className="text-sm font-bold text-[#18221e]">
                      {m.exercise.blankSentence || m.exercise.prompt}
                    </div>
                    {m.exercise.answer && (
                      <div className="text-xs text-[#3b8402] font-semibold">
                        Answer: {m.exercise.answer}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {/* Phrasebook Tab */}
      {tab === "phrasebook" && (
        <div className="rounded-2xl bg-white border border-[#e3eae6] overflow-hidden">
          {savedTranslations.length === 0 ? (
            <div className="p-10 text-center space-y-4">
              <Bookmark className="w-8 h-8 mx-auto text-[#94a69d]" />
              <div className="space-y-1">
                <h2 className="font-display text-lg font-bold text-[#18221e]">
                  Your Phrasebook is empty
                </h2>
                <p className="text-sm text-[#607369] max-w-sm mx-auto">
                  Speak into the Live Speech Translator and save useful translations to build your personal study list.
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenTranslate}
                className="btn-tactile btn-sky px-5 py-2.5 rounded-xl text-sm font-bold cursor-pointer"
              >
                Open Live Translate
              </button>
            </div>
          ) : (
            <div className="divide-y divide-[#ebf0ed]">
              {savedTranslations.map((item) => (
                <div
                  key={item.id}
                  className="px-5 py-4 flex items-center justify-between gap-4"
                >
                  <div className="space-y-1 min-w-0">
                    <p className="text-sm text-[#5f7268]">{item.sourceText}</p>
                    <p className="text-base font-bold text-[#18221e]">{item.translatedText}</p>
                    <div className="text-xs text-[#7c8e85]">{item.targetLangName}</div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => speakText(item.translatedText, item.targetLangCode, 0.94)}
                      aria-label="Listen to saved phrase"
                      className="btn-tactile btn-neutral p-2.5 rounded-xl text-[#0e93d1] cursor-pointer"
                    >
                      <Volume2 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onRemoveSaved(item.id)}
                      aria-label="Remove saved phrase"
                      className="p-2.5 rounded-xl text-[#7d8d85] hover:text-[#d93535] hover:bg-[#fff2f2] transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
