import { useState } from "react";
import { Award, Flame, RotateCcw, Target, Volume2, VolumeX } from "lucide-react";
import type { CourseId, UserProgress } from "../types/learning";
import { COURSES } from "../data/courses";

interface ProfileViewProps {
  progress: UserProgress;
  onSelectCourse: (id: CourseId) => void;
  onSetDailyGoal: (goal: number) => void;
  onToggleSound: () => void;
  onResetProgress: () => void;
}

const DAILY_GOALS = [
  { xp: 20, label: "Casual", time: "5 min / day" },
  { xp: 50, label: "Regular", time: "10 min / day" },
  { xp: 100, label: "Intense", time: "20 min / day" },
];

export function ProfileView({
  progress,
  onSelectCourse,
  onSetDailyGoal,
  onToggleSound,
  onResetProgress,
}: ProfileViewProps) {
  const [confirmReset, setConfirmReset] = useState(false);

  const completedCount = Object.keys(progress.completedLessons).length;
  const accuracy =
    progress.totalAnswered > 0
      ? Math.round((progress.totalCorrect / progress.totalAnswered) * 100)
      : 0;

  const milestones = [
    {
      title: "First Step",
      desc: "Complete your first lesson",
      unlocked: completedCount >= 1,
    },
    {
      title: "Rising Streak",
      desc: "Reach a 3-day learning streak",
      unlocked: progress.bestStreak >= 3,
    },
    {
      title: "XP Explorer",
      desc: "Earn 100 total XP",
      unlocked: progress.xp >= 100,
    },
    {
      title: "Voice Collector",
      desc: "Save a phrase from Live Translate",
      unlocked: progress.savedTranslations.length >= 1,
    },
  ];

  return (
    <div className="space-y-6 pb-12">
      {/* Identity & Summary Card */}
      <div className="rounded-2xl bg-white border border-[#e3eae6] p-6 flex flex-col sm:flex-row items-start sm:items-center gap-5">
        <img
          src="/src/assets/images/mascot_guide_1798716028850.jpg"
          alt="Learner avatar"
          referrerPolicy="no-referrer"
          className="w-20 h-20 rounded-2xl object-cover border border-[#e6eee9] shrink-0"
        />
        <div className="space-y-1 flex-1">
          <h1 className="font-display text-2xl font-bold text-[#18221e] tracking-tight">
            Learner Profile
          </h1>
          <p className="text-sm text-[#5d6f66] tabular-nums">
            {completedCount} {completedCount === 1 ? "lesson" : "lessons"} completed · {progress.xp} total XP · Saved locally in this browser
          </p>
        </div>
        <button
          type="button"
          onClick={onToggleSound}
          className="btn-tactile btn-neutral px-4 py-2.5 rounded-xl text-sm font-bold inline-flex items-center gap-2 shrink-0 cursor-pointer"
        >
          {progress.soundEnabled ? (
            <>
              <Volume2 className="w-4 h-4 text-[#46a302]" />
              Sound On
            </>
          ) : (
            <>
              <VolumeX className="w-4 h-4 text-[#7c8c84]" />
              Sound Off
            </>
          )}
        </button>
      </div>

      {/* Stats Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
        <div className="rounded-2xl bg-white border border-[#e3eae6] p-4 space-y-1">
          <div className="flex items-center gap-1.5 text-xs font-bold text-[#6c7e75]">
            <Flame className="w-4 h-4 text-[#ff9600]" />
            Streak
          </div>
          <div className="font-display text-2xl font-extrabold text-[#18221e] tabular-nums">
            {progress.streakDays}d
          </div>
        </div>
        <div className="rounded-2xl bg-white border border-[#e3eae6] p-4 space-y-1">
          <div className="flex items-center gap-1.5 text-xs font-bold text-[#6c7e75]">
            <Target className="w-4 h-4 text-[#1cb0f6]" />
            Total XP
          </div>
          <div className="font-display text-2xl font-extrabold text-[#18221e] tabular-nums">
            {progress.xp}
          </div>
        </div>
        <div className="rounded-2xl bg-white border border-[#e3eae6] p-4 space-y-1">
          <div className="text-xs font-bold text-[#6c7e75]">Accuracy</div>
          <div className="font-display text-2xl font-extrabold text-[#18221e] tabular-nums">
            {progress.totalAnswered > 0 ? `${accuracy}%` : "—"}
          </div>
        </div>
        <div className="rounded-2xl bg-white border border-[#e3eae6] p-4 space-y-1">
          <div className="text-xs font-bold text-[#6c7e75]">Best Streak</div>
          <div className="font-display text-2xl font-extrabold text-[#18221e] tabular-nums">
            {progress.bestStreak}d
          </div>
        </div>
      </div>

      {/* Daily Goal Selector */}
      <div className="rounded-2xl bg-white border border-[#e3eae6] p-6 space-y-4">
        <div>
          <h2 className="font-display text-base font-bold text-[#18221e]">
            Daily XP goal
          </h2>
          <p className="text-xs text-[#61736a] mt-0.5">
            Pick a pace that keeps practice effortless every day.
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {DAILY_GOALS.map((goal) => {
            const active = progress.dailyGoal === goal.xp;
            return (
              <button
                key={goal.xp}
                type="button"
                onClick={() => onSetDailyGoal(goal.xp)}
                className={`btn-tactile rounded-2xl border-2 px-4 py-3.5 text-left cursor-pointer ${
                  active
                    ? "bg-[#eef9e4] border-[#58cc02] text-[#2f6f02]"
                    : "bg-white border-[#dde5e1] text-[#1d2b24] hover:bg-[#f6f9f7]"
                }`}
              >
                <div className="font-display text-base font-bold">{goal.label}</div>
                <div className="text-xs opacity-80 tabular-nums mt-0.5">
                  {goal.xp} XP · {goal.time}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Active Course Switcher */}
      <div className="rounded-2xl bg-white border border-[#e3eae6] p-6 space-y-4">
        <h2 className="font-display text-base font-bold text-[#18221e]">
          Learning courses
        </h2>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {COURSES.map((c) => {
            const active = progress.activeCourseId === c.id;
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => onSelectCourse(c.id)}
                className={`rounded-xl border-2 px-3.5 py-3 text-left transition-colors cursor-pointer ${
                  active
                    ? "border-[#1cb0f6] bg-[#eef8fe] text-[#09618d]"
                    : "border-[#e3eae6] bg-white text-[#23322a] hover:bg-[#f5f8f6]"
                }`}
              >
                <div className="font-display text-xs font-bold opacity-70">{c.shortTag}</div>
                <div className="text-sm font-bold mt-0.5">{c.name}</div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Milestones */}
      <div className="rounded-2xl bg-white border border-[#e3eae6] p-6 space-y-4">
        <h2 className="font-display text-base font-bold text-[#18221e]">
          Milestones
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {milestones.map((m) => (
            <div
              key={m.title}
              className={`rounded-xl border p-4 flex items-center gap-3.5 ${
                m.unlocked
                  ? "bg-[#fffaf0] border-[#f4d79b]"
                  : "bg-[#f8faf9] border-[#e7eeea] opacity-70"
              }`}
            >
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                  m.unlocked ? "bg-[#ff9600] text-white" : "bg-[#e3ebe6] text-[#83948b]"
                }`}
              >
                <Award className="w-5 h-5" />
              </div>
              <div>
                <div className="text-sm font-bold text-[#18221e]">{m.title}</div>
                <div className="text-xs text-[#607369]">{m.desc}</div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Inline Reset Progress */}
      <div className="rounded-2xl bg-white border border-[#e3eae6] px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="text-sm font-bold text-[#18221e]">Reset progress</div>
          <div className="text-xs text-[#64756d]">
            Clear local XP, streaks, completed lessons, and saved phrases.
          </div>
        </div>
        {confirmReset ? (
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setConfirmReset(false)}
              className="px-3.5 py-2 rounded-xl text-xs font-bold text-[#52655c] bg-[#eef3f0] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                onResetProgress();
                setConfirmReset(false);
              }}
              className="btn-tactile btn-coral px-4 py-2 rounded-xl text-xs font-bold cursor-pointer"
            >
              Confirm Reset
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmReset(true)}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-[#b83232] hover:bg-[#fff2f2] px-3.5 py-2 rounded-xl transition-colors shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset Data
          </button>
        )}
      </div>
    </div>
  );
}
