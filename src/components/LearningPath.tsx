import { useMemo, useState } from "react";
import {
  BookOpen,
  Check,
  ChevronDown,
  Globe,
  Headphones,
  Lock,
  Play,
  RotateCcw,
  Search,
  Star,
  Trophy,
  X,
} from "lucide-react";
import type { Course, CourseId, LessonNode, UnitSection } from "../types/learning";
import { COURSES } from "../data/courses";

interface LearningPathProps {
  course: Course;
  completedLessons: Record<string, number>;
  masteredQuestionIds: Record<string, string[]>;
  hearts: number;
  onSelectCourse: (id: CourseId) => void;
  onStartLesson: (unit: UnitSection, lesson: LessonNode) => void;
  onOpenGuidebook: (unitId: string) => void;
  onOpenPractice: () => void;
}

const NODE_OFFSETS = [0, -56, -84, -40, 28, 72, 40];

function getUnitTheme(color: UnitSection["color"]) {
  if (color === "sky") {
    return {
      bannerBg: "bg-[#1cb0f6]",
      bannerEdge: "border-b-4 border-[#0e93d1]",
      nodeBg: "bg-[#1cb0f6]",
      nodeShadow: "node-shadow-sky",
      accentText: "text-[#0b7ab0]",
      ringColor: "ring-[#1cb0f6]/25",
    };
  }
  if (color === "amber") {
    return {
      bannerBg: "bg-[#ff9600]",
      bannerEdge: "border-b-4 border-[#d97d00]",
      nodeBg: "bg-[#ff9600]",
      nodeShadow: "node-shadow-amber",
      accentText: "text-[#b86700]",
      ringColor: "ring-[#ff9600]/25",
    };
  }
  return {
    bannerBg: "bg-[#58cc02]",
    bannerEdge: "border-b-4 border-[#46a302]",
    nodeBg: "bg-[#58cc02]",
    nodeShadow: "node-shadow-leaf",
    accentText: "text-[#3d8c02]",
    ringColor: "ring-[#58cc02]/25",
  };
}

function LessonIcon({
  kind,
  completed,
  locked,
}: {
  kind: LessonNode["kind"];
  completed: boolean;
  locked: boolean;
}) {
  if (locked) return <Lock className="w-6 h-6 text-[#8f9f97]" />;
  if (completed) return <Check className="w-7 h-7 text-white stroke-[3]" />;
  if (kind === "listening") return <Headphones className="w-7 h-7 text-white" />;
  if (kind === "trophy") return <Trophy className="w-7 h-7 text-white" />;
  if (kind === "review") return <RotateCcw className="w-7 h-7 text-white" />;
  return <Star className="w-7 h-7 text-white fill-white" />;
}

export function LearningPath({
  course,
  completedLessons,
  masteredQuestionIds,
  hearts,
  onSelectCourse,
  onStartLesson,
  onOpenGuidebook,
  onOpenPractice,
}: LearningPathProps) {
  const [selectedLessonId, setSelectedLessonId] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [langQuery, setLangQuery] = useState("");
  const [activeLevelFilter, setActiveLevelFilter] = useState<number | "all">(1);

  const flatLessons = useMemo(
    () => course.units.flatMap((u) => u.lessons.map((l) => ({ unit: u, lesson: l }))),
    [course]
  );

  const totalQuestions = flatLessons.reduce((acc, item) => acc + item.lesson.exercises.length, 0);
  const masteredCount = (masteredQuestionIds[course.id] ?? []).length;
  const masteryPct = totalQuestions > 0 ? Math.min(100, Math.round((masteredCount / totalQuestions) * 100)) : 0;

  const firstIncompleteIndex = flatLessons.findIndex(
    (entry) => !completedLessons[entry.lesson.id]
  );

  const unlockedCount =
    firstIncompleteIndex === -1
      ? flatLessons.length
      : Math.max(5, firstIncompleteIndex + 2);

  const completedCount = flatLessons.filter(
    (entry) => (completedLessons[entry.lesson.id] ?? 0) > 0
  ).length;

  const filteredLanguages = useMemo(() => {
    const q = langQuery.trim().toLowerCase();
    if (!q) return COURSES;
    return COURSES.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.nativeName.toLowerCase().includes(q) ||
        c.shortTag.toLowerCase().includes(q)
    );
  }, [langQuery]);

  const visibleUnits =
    activeLevelFilter === "all"
      ? course.units
      : course.units.filter((u) => u.number === activeLevelFilter);

  const startNextPlayable = () => {
    const target = firstIncompleteIndex === -1 ? flatLessons[0] : flatLessons[firstIncompleteIndex];
    if (target) {
      onStartLesson(target.unit, target.lesson);
    }
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Hero Banner & 500-Question Mastery Header */}
      <div className="rounded-2xl bg-white border border-[#e3eae6] overflow-hidden">
        <div className="relative h-40 sm:h-44 w-full bg-[#eef5f1] overflow-hidden">
          <img
            src="/src/assets/images/unit_landmarks_banner_1798716029933.jpg"
            alt="Illustrated language learning travel landmarks"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover object-center"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#13261d]/82 via-[#13261d]/45 to-transparent" />
          <div className="absolute inset-0 flex flex-col justify-between p-5 sm:p-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight text-balance">
                  {course.name} Path
                </h1>
                <p className="text-sm text-white/90 mt-1 tabular-nums">
                  {course.nativeName} · {totalQuestions} questions · {course.units.length} levels · 20 languages
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPickerOpen((o) => !o)}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white/95 hover:bg-white text-[#18221e] text-xs sm:text-sm font-bold shadow-sm whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Globe className="w-4 h-4 text-[#0e93d1]" />
                <span>{course.shortTag}</span>
                <ChevronDown className={`w-4 h-4 transition-transform ${pickerOpen ? "rotate-180" : ""}`} />
              </button>
            </div>

            {/* 500-Question Mastery Progress Strip */}
            <div className="flex flex-col sm:flex-row sm:items-center gap-3 max-w-xl">
              <div className="flex-1 space-y-1">
                <div className="flex items-center justify-between text-xs font-bold text-white/95 tabular-nums">
                  <span>{masteredCount} / {totalQuestions} questions mastered</span>
                  <span>{completedCount} / {flatLessons.length} lessons</span>
                </div>
                <div className="h-2.5 rounded-full bg-white/25 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#6fe60d] transition-transform duration-300 origin-left"
                    style={{ transform: `scaleX(${Math.max(0.02, masteryPct / 100)})` }}
                  />
                </div>
              </div>
              <button
                type="button"
                onClick={startNextPlayable}
                className="btn-tactile btn-leaf px-4 py-2 rounded-xl text-xs font-extrabold whitespace-nowrap shrink-0 cursor-pointer"
              >
                Continue Next
              </button>
            </div>
          </div>
        </div>

        {/* Searchable 20-Language Picker Panel */}
        {pickerOpen && (
          <div className="p-5 border-t border-[#e6ede9] bg-[#fafcfb] space-y-4 animate-pop-in">
            <div className="flex items-center justify-between gap-3">
              <div className="relative flex-1 max-w-sm">
                <Search className="w-4 h-4 text-[#7c8e85] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={langQuery}
                  onChange={(e) => setLangQuery(e.target.value)}
                  placeholder="Search all 20 languages..."
                  className="w-full rounded-xl border border-[#d4dfda] bg-white pl-10 pr-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#1cb0f6]"
                />
              </div>
              <button
                type="button"
                onClick={() => setPickerOpen(false)}
                aria-label="Close language picker"
                className="p-2 rounded-xl text-[#607369] hover:bg-[#e9efec] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 gap-2.5 max-h-72 overflow-y-auto pr-1">
              {filteredLanguages.map((lang) => {
                const active = lang.id === course.id;
                const count = (masteredQuestionIds[lang.id] ?? []).length;
                return (
                  <button
                    key={lang.id}
                    type="button"
                    onClick={() => {
                      onSelectCourse(lang.id);
                      setSelectedLessonId(null);
                      setActiveLevelFilter(1);
                      setPickerOpen(false);
                      setLangQuery("");
                    }}
                    className={`rounded-xl border-2 px-3 py-2.5 text-left transition-colors cursor-pointer ${
                      active
                        ? "border-[#58cc02] bg-[#eef9e4] text-[#2c6b02]"
                        : "border-[#e1e9e4] bg-white text-[#1d2b24] hover:border-[#1cb0f6]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-display text-xs font-extrabold opacity-70">
                        {lang.shortTag}
                      </span>
                      <span className="text-[10px] font-bold opacity-75 tabular-nums">
                        {count}/500
                      </span>
                    </div>
                    <div className="text-sm font-bold truncate mt-0.5">{lang.name}</div>
                    <div className="text-[11px] opacity-70 truncate">{lang.nativeName}</div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Interactive 10-Level Selector Bar */}
        <div className="px-4 py-3 border-t border-[#ebf0ed] flex items-center gap-1.5 overflow-x-auto">
          <button
            type="button"
            onClick={() => setActiveLevelFilter("all")}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer ${
              activeLevelFilter === "all"
                ? "bg-[#18221e] text-white"
                : "text-[#586a61] hover:bg-[#f0f5f2]"
            }`}
          >
            All 10 Levels
          </button>
          {course.units.map((u) => {
            const active = activeLevelFilter === u.number;
            return (
              <button
                key={u.id}
                type="button"
                onClick={() => {
                  setActiveLevelFilter(u.number);
                  setSelectedLessonId(null);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                  active
                    ? "bg-[#e9f8dd] text-[#337701]"
                    : "text-[#586a61] hover:bg-[#f0f5f2]"
                }`}
              >
                Lv {u.number}
              </button>
            );
          })}
        </div>
      </div>

      {/* Zero-hearts notice */}
      {hearts === 0 && (
        <div className="rounded-2xl bg-[#fff3f3] border border-[#f5c8c8] px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold text-[#a92222]">
              You are out of hearts
            </h2>
            <p className="text-sm text-[#7e3232] mt-0.5">
              Review flashcards or past mistakes in Practice to refill your hearts and keep going.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenPractice}
            className="btn-tactile btn-coral px-5 py-2.5 rounded-xl text-sm font-bold whitespace-nowrap shrink-0 cursor-pointer"
          >
            Practice to Refill
          </button>
        </div>
      )}

      {/* Winding Level Path */}
      <div className="space-y-12">
        {visibleUnits.map((unit) => {
          const theme = getUnitTheme(unit.color);
          const unitQuestionCount = unit.lessons.reduce((sum, l) => sum + l.exercises.length, 0);
          return (
            <section key={unit.id} className="space-y-8">
              {/* Unit Header Banner */}
              <div
                className={`${theme.bannerBg} ${theme.bannerEdge} rounded-2xl px-6 py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4`}
              >
                <div className="space-y-1">
                  <div className="text-xs font-bold tracking-wide text-white/90 tabular-nums">
                    Level {unit.number} · {unit.lessons.length} lessons · {unitQuestionCount} questions
                  </div>
                  <h2 className="font-display text-xl sm:text-2xl font-bold text-white tracking-tight">
                    {unit.title}
                  </h2>
                  <p className="text-sm text-white/90 max-w-xl">
                    {unit.description}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenGuidebook(unit.id)}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-white/18 hover:bg-white/28 border border-white/30 text-white text-sm font-bold whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                >
                  <BookOpen className="w-4 h-4" />
                  Guidebook
                </button>
              </div>

              {/* Winding Lesson Nodes */}
              <div className="relative flex flex-col items-center py-4 gap-8">
                {unit.lessons.map((lesson, localIdx) => {
                  const globalIdx = (unit.number - 1) * 5 + localIdx;
                  const completedRuns = completedLessons[lesson.id] ?? 0;
                  const isCompleted = completedRuns > 0;
                  // Allow learners to explore any level directly when filtered so all 500 questions are reachable immediately!
                  const isLocked = activeLevelFilter === "all" ? globalIdx >= unlockedCount : false;
                  const isCurrent = globalIdx === firstIncompleteIndex;
                  const isSelected = selectedLessonId === lesson.id;
                  const offsetX = NODE_OFFSETS[localIdx % NODE_OFFSETS.length];

                  return (
                    <div
                      key={lesson.id}
                      className="relative flex flex-col items-center w-full"
                    >
                      <div
                        className="relative flex items-center justify-center"
                        style={{ transform: `translateX(${offsetX}px)` }}
                      >
                        {isCurrent && (
                          <div className="hidden sm:flex items-center absolute -left-32 animate-bounce-gentle pointer-events-none select-none">
                            <img
                              src="/src/assets/images/mascot_guide_1798716028850.jpg"
                              alt="LingoPath bird guide"
                              referrerPolicy="no-referrer"
                              className="w-20 h-20 rounded-2xl object-cover mix-blend-multiply"
                            />
                          </div>
                        )}

                        <button
                          type="button"
                          onClick={() => {
                            if (isLocked) return;
                            setSelectedLessonId(isSelected ? null : lesson.id);
                          }}
                          disabled={isLocked}
                          aria-label={`${lesson.title}${isCompleted ? " (completed)" : isLocked ? " (locked)" : ""}`}
                          className={`btn-tactile relative w-20 h-20 rounded-full flex items-center justify-center transition-all ${
                            isLocked
                              ? "bg-[#e6ece9] node-shadow-locked cursor-not-allowed"
                              : `${theme.nodeBg} ${theme.nodeShadow} cursor-pointer`
                          } ${isCurrent ? `ring-[7px] ${theme.ringColor}` : ""}`}
                        >
                          <LessonIcon
                            kind={lesson.kind}
                            completed={isCompleted}
                            locked={isLocked}
                          />
                        </button>
                      </div>

                      <div
                        className="mt-3 text-center"
                        style={{ transform: `translateX(${offsetX}px)` }}
                      >
                        <div className="text-sm font-bold text-[#1d2b24] whitespace-nowrap">
                          {lesson.title}
                        </div>
                        <div className="text-xs text-[#64756d] tabular-nums">
                          {isCompleted
                            ? `Completed ${completedRuns}× · ${lesson.exercises.length} Qs · +${lesson.xpReward} XP`
                            : isLocked
                              ? "Complete earlier level"
                              : `${lesson.exercises.length} questions · +${lesson.xpReward} XP`}
                        </div>
                      </div>

                      {isSelected && !isLocked && (
                        <div className="animate-pop-in mt-4 w-full max-w-sm rounded-2xl bg-white border border-[#dce4df] p-5 shadow-lg shadow-[#13261d]/8 text-center space-y-3 z-10">
                          <div>
                            <div className={`text-xs font-bold ${theme.accentText}`}>
                              Level {unit.number} · {lesson.title}
                            </div>
                            <p className="text-sm text-[#4e5f57] mt-1 tabular-nums">
                              {lesson.exercises.length} interactive questions · Earn +{lesson.xpReward} XP
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => onStartLesson(unit, lesson)}
                            className={`btn-tactile w-full py-3 px-5 rounded-xl font-bold text-sm inline-flex items-center justify-center gap-2 cursor-pointer ${
                              unit.color === "sky" ? "btn-sky" : "btn-leaf"
                            }`}
                          >
                            <Play className="w-4 h-4 fill-current" />
                            {isCompleted ? "Replay Lesson" : "Start Lesson"}
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
