import { useState } from "react";
import {
  BookOpen,
  Bot,
  Crown,
  Dumbbell,
  Flame,
  Gamepad2,
  GraduationCap,
  Heart,
  Home,
  Languages,
  Target,
  User,
} from "lucide-react";
import { getCourseById } from "./data/courses";
import { useProgress } from "./hooks/useProgress";
import { LearningPath } from "./components/LearningPath";
import { LessonPlayer } from "./components/LessonPlayer";
import { LiveTranslateView } from "./components/LiveTranslateView";
import { PracticeView } from "./components/PracticeView";
import { GuidebookView } from "./components/GuidebookView";
import { ProfileView } from "./components/ProfileView";
import { PuzzleGamesView } from "./components/PuzzleGamesView";
import { AIBotView } from "./components/AIBotView";
import { AITeacherView } from "./components/AITeacherView";
import { ChessGameView } from "./components/ChessGameView";
import { SidebarRail } from "./components/SidebarRail";
import { TOTAL_PRACTICE_LEVELS, buildPracticeLevel } from "./data/practiceLevels";
import type { LessonNode, NavTab, UnitSection } from "./types/learning";

interface ActiveSession {
  unit: UnitSection;
  lesson: LessonNode;
  isReview?: boolean;
  practiceLevel?: number;
  practicePairKey?: string;
}

const NAV_ITEMS: { id: NavTab; label: string; shortLabel?: string; icon: typeof Home }[] = [
  { id: "learn", label: "Learn", icon: Home },
  { id: "teacher", label: "AI Teacher", shortLabel: "Teacher", icon: GraduationCap },
  { id: "practice", label: "Practice (1000)", shortLabel: "Practice", icon: Dumbbell },
  { id: "puzzles", label: "20s Puzzles", shortLabel: "Puzzles", icon: Gamepad2 },
  { id: "chess", label: "Chess AI", shortLabel: "Chess", icon: Crown },
  { id: "bot", label: "AI Bot", shortLabel: "Bot", icon: Bot },
  { id: "translate", label: "Live Translate", shortLabel: "Translate", icon: Languages },
  { id: "guidebook", label: "Guidebook", icon: BookOpen },
  { id: "profile", label: "Profile", icon: User },
];

const MOBILE_NAV_IDS: NavTab[] = ["learn", "teacher", "practice", "puzzles", "translate"];

export default function App() {
  const {
    progress,
    setActiveCourse,
    setKnownLang,
    markPracticeLevelComplete,
    setDailyGoal,
    toggleSound,
    recordExerciseResult,
    completeLesson,
    awardPracticeXp,
    refillHearts,
    saveTranslation,
    removeSavedTranslation,
    resetProgress,
  } = useProgress();

  const [tab, setTab] = useState<NavTab>("learn");
  const [activeSession, setActiveSession] = useState<ActiveSession | null>(null);
  const [guideUnitId, setGuideUnitId] = useState<string | null>(null);
  const [pendingBotPrompt, setPendingBotPrompt] = useState<string | null>(null);

  const course = getCourseById(progress.activeCourseId);

  if (activeSession) {
    const pLevel = activeSession.practiceLevel;
    const pPairKey = activeSession.practicePairKey;
    const hasNextPracticeLevel =
      typeof pLevel === "number" && pLevel < TOTAL_PRACTICE_LEVELS && Boolean(pPairKey);

    return (
      <LessonPlayer
        key={activeSession.lesson.id}
        course={course}
        unit={activeSession.unit}
        lesson={activeSession.lesson}
        hearts={progress.hearts}
        soundEnabled={progress.soundEnabled}
        onExit={() => setActiveSession(null)}
        onRecordResult={(correct, exercise) =>
          recordExerciseResult(correct, course.id, activeSession.lesson.title, exercise)
        }
        onComplete={(xpEarned) => {
          if (typeof pLevel === "number" && pPairKey) {
            markPracticeLevelComplete(pPairKey, pLevel, xpEarned);
          } else if (activeSession.isReview) {
            awardPracticeXp(xpEarned, 2);
          } else {
            completeLesson(activeSession.lesson.id, xpEarned);
          }
        }}
        onRefillPractice={() => {
          setActiveSession(null);
          setTab("practice");
        }}
        nextLevelLabel={hasNextPracticeLevel ? `Next Level (Level ${pLevel + 1})` : undefined}
        onNextLevel={
          hasNextPracticeLevel
            ? () => {
                const nextLv = pLevel + 1;
                const { unit, lesson } = buildPracticeLevel(
                  progress.knownLangId,
                  course.id,
                  nextLv
                );
                setActiveSession({
                  unit,
                  lesson,
                  practiceLevel: nextLv,
                  practicePairKey: pPairKey,
                });
              }
            : undefined
        }
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#f7f9f8] text-[#18221e] flex flex-col md:flex-row">
      {/* Left Navigation Sidebar (Desktop & Tablet) */}
      <aside className="hidden md:flex flex-col w-60 lg:w-64 shrink-0 border-r border-[#e3eae6] bg-white px-4 py-6 sticky top-0 h-screen">
        <button
          type="button"
          onClick={() => setTab("learn")}
          className="font-display text-2xl font-extrabold tracking-tight text-[#4ab200] px-3 mb-8 text-left whitespace-nowrap shrink-0 cursor-pointer"
        >
          LingoPath
        </button>

        <nav className="flex flex-col gap-1.5" aria-label="Main navigation">
          {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
            const active = tab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={`flex items-center gap-3.5 px-4 py-3 rounded-xl text-sm font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? "bg-[#e7f7ff] text-[#097ab1] border border-[#b4e3fa]"
                    : "text-[#4e6057] hover:bg-[#f2f6f4] border border-transparent"
                }`}
              >
                <Icon className="w-5 h-5 shrink-0" />
                <span>{label}</span>
              </button>
            );
          })}
        </nav>

        <div className="mt-auto pt-6 border-t border-[#ebf0ed] px-3 space-y-2 text-xs text-[#64756d]">
          <div className="font-bold text-[#18221e]">{course.name}</div>
          <div className="tabular-nums">
            {progress.xp} XP · {progress.streakDays}d streak
          </div>
        </div>
      </aside>

      {/* Mobile Compact Header */}
      <header className="md:hidden sticky top-0 z-20 bg-white/95 backdrop-blur border-b border-[#e3eae6] px-4 py-3 flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={() => setTab("learn")}
          className="font-display text-xl font-extrabold tracking-tight text-[#4ab200] whitespace-nowrap shrink-0"
        >
          LingoPath
        </button>
        <div className="flex items-center gap-3 text-sm font-bold tabular-nums">
          <span className="inline-flex items-center gap-1 text-[#e68600]">
            <Flame className="w-4 h-4 fill-[#ff9600] text-[#ff9600]" />
            {progress.streakDays}
          </span>
          <span className="inline-flex items-center gap-1 text-[#0e93d1]">
            <Target className="w-4 h-4" />
            {progress.xp}
          </span>
          <span className="inline-flex items-center gap-1 text-[#e53935]">
            <Heart className="w-4 h-4 fill-[#ff4b4b] text-[#ff4b4b]" />
            {progress.hearts}
          </span>
          <button
            type="button"
            onClick={() => setTab("chess")}
            aria-label="Open Chess AI"
            className={`p-1.5 rounded-lg ${tab === "chess" ? "bg-[#e7f7ff] text-[#097ab1]" : "text-[#586a61]"}`}
          >
            <Crown className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setTab("profile")}
            aria-label="Open profile"
            className={`p-1.5 rounded-lg ${tab === "profile" ? "bg-[#e7f7ff] text-[#097ab1]" : "text-[#586a61]"}`}
          >
            <User className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Main Content + Right Contextual Rail */}
      <div className="flex-1 min-w-0 flex justify-center px-4 sm:px-6 lg:px-10 py-6 sm:py-8 pb-24 md:pb-8">
        <div className="w-full max-w-[1160px] flex items-start gap-8">
          <main className="flex-1 min-w-0">
            {tab === "learn" && (
              <LearningPath
                course={course}
                completedLessons={progress.completedLessons}
                masteredQuestionIds={progress.masteredQuestionIds}
                hearts={progress.hearts}
                onSelectCourse={(id) => {
                  setActiveCourse(id);
                  setGuideUnitId(null);
                }}
                onStartLesson={(unit, lesson) => setActiveSession({ unit, lesson })}
                onOpenGuidebook={(unitId) => {
                  setGuideUnitId(unitId);
                  setTab("guidebook");
                }}
                onOpenPractice={() => setTab("practice")}
              />
            )}

            {tab === "puzzles" && (
              <PuzzleGamesView
                course={course}
                soundEnabled={progress.soundEnabled}
                onSelectCourse={(id) => {
                  setActiveCourse(id);
                  setGuideUnitId(null);
                }}
                onAwardXp={(xp) => awardPracticeXp(xp, 0)}
                onAskBot={(prompt) => {
                  setPendingBotPrompt(prompt);
                  setTab("bot");
                }}
              />
            )}

            {tab === "chess" && (
              <ChessGameView
                knownLangId={progress.knownLangId}
                soundEnabled={progress.soundEnabled}
                onAwardXp={(xp) => awardPracticeXp(xp, 0)}
              />
            )}

            {tab === "bot" && (
              <AIBotView
                course={course}
                initialPrompt={pendingBotPrompt}
                onConsumeInitialPrompt={() => setPendingBotPrompt(null)}
              />
            )}

            {tab === "translate" && (
              <LiveTranslateView
                defaultTargetLang={course.code}
                onSavePhrase={saveTranslation}
              />
            )}

            {tab === "teacher" && (
              <AITeacherView
                course={course}
                knownLangId={progress.knownLangId}
                onSelectKnownLang={setKnownLang}
                onSelectCourse={(id) => {
                  setActiveCourse(id);
                  setGuideUnitId(null);
                }}
                onOpenPractice={() => setTab("practice")}
              />
            )}

            {tab === "practice" && (
              <PracticeView
                course={course}
                knownLangId={progress.knownLangId}
                completedPracticeLevels={progress.completedPracticeLevels}
                hearts={progress.hearts}
                missedExercises={progress.missedExercises}
                savedTranslations={progress.savedTranslations}
                onSelectKnownLang={setKnownLang}
                onSelectCourse={(id) => {
                  setActiveCourse(id);
                  setGuideUnitId(null);
                }}
                onStartPracticeLevel={(unit, lesson, levelNumber, pairKey) =>
                  setActiveSession({
                    unit,
                    lesson,
                    practiceLevel: levelNumber,
                    practicePairKey: pairKey,
                  })
                }
                onStartMistakeReview={(unit, lesson) =>
                  setActiveSession({ unit, lesson, isReview: true })
                }
                onFinishFlashcards={awardPracticeXp}
                onRemoveSaved={removeSavedTranslation}
                onRefillHearts={refillHearts}
                onOpenTranslate={() => setTab("translate")}
              />
            )}

            {tab === "guidebook" && (
              <GuidebookView
                course={course}
                selectedUnitId={guideUnitId}
                onSelectUnit={setGuideUnitId}
              />
            )}

            {tab === "profile" && (
              <ProfileView
                progress={progress}
                onSelectCourse={(id) => {
                  setActiveCourse(id);
                  setGuideUnitId(null);
                }}
                onSetDailyGoal={setDailyGoal}
                onToggleSound={toggleSound}
                onResetProgress={resetProgress}
              />
            )}
          </main>

          <SidebarRail
            course={course}
            progress={progress}
            onOpenTranslate={() => setTab("translate")}
            onOpenPractice={() => setTab("practice")}
          />
        </div>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav
        className="md:hidden fixed bottom-0 inset-x-0 z-20 bg-white border-t border-[#e3eae6] px-2 py-1.5 flex items-center justify-around"
        aria-label="Mobile navigation"
      >
        {NAV_ITEMS.filter((item) => MOBILE_NAV_IDS.includes(item.id)).map(({ id, label, shortLabel, icon: Icon }) => {
          const active = tab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`flex flex-col items-center gap-0.5 px-2 py-1.5 rounded-xl text-[11px] font-bold whitespace-nowrap cursor-pointer ${
                active ? "text-[#097ab1]" : "text-[#6c7d75]"
              }`}
            >
              <Icon className="w-5 h-5" />
              <span>{shortLabel ?? label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
