import { Flame, Heart, Languages, Target } from "lucide-react";
import type { Course, UserProgress } from "../types/learning";

interface SidebarRailProps {
  course: Course;
  progress: UserProgress;
  onOpenTranslate: () => void;
  onOpenPractice: () => void;
}

const WEEK_LABELS = ["S", "M", "T", "W", "T", "F", "S"];

function getRecentWeekDays(activeDates: string[]) {
  const days: { label: string; iso: string; active: boolean; isToday: boolean }[] = [];
  const today = new Date();
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setDate(today.getDate() - i);
    const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    days.push({
      label: WEEK_LABELS[d.getDay()],
      iso,
      active: activeDates.includes(iso),
      isToday: i === 0,
    });
  }
  return days;
}

export function SidebarRail({
  course,
  progress,
  onOpenTranslate,
  onOpenPractice,
}: SidebarRailProps) {
  const goalPct = Math.min(100, Math.round((progress.dailyXp / progress.dailyGoal) * 100));
  const weekDays = getRecentWeekDays(progress.activeDates);

  return (
    <aside className="hidden xl:flex flex-col gap-5 w-80 shrink-0">
      {/* Compact Stats Bar */}
      <div className="flex items-center justify-between px-4 py-3.5 rounded-2xl bg-white border border-[#e3eae6] tabular-nums">
        <div className="flex items-center gap-1.5 font-bold text-[#e68600]" title="Day streak">
          <Flame className="w-5 h-5 fill-[#ff9600] text-[#ff9600]" />
          <span>{progress.streakDays}</span>
        </div>
        <div className="flex items-center gap-1.5 font-bold text-[#0e93d1]" title="Total XP">
          <Target className="w-5 h-5" />
          <span>{progress.xp}</span>
        </div>
        <div className="flex items-center gap-1.5 font-bold text-[#e53935]" title="Hearts remaining">
          <Heart className="w-5 h-5 fill-[#ff4b4b] text-[#ff4b4b]" />
          <span>{progress.hearts}</span>
        </div>
      </div>

      {/* Daily XP Goal Card */}
      <div className="rounded-2xl bg-white border border-[#e3eae6] p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-base font-bold text-[#18221e]">
            Daily goal
          </h2>
          <span className="text-xs font-bold text-[#5e7067] tabular-nums">
            {progress.dailyXp} / {progress.dailyGoal} XP
          </span>
        </div>
        <div className="h-3.5 rounded-full bg-[#e9efec] overflow-hidden">
          <div
            className="h-full rounded-full bg-[#58cc02] transition-transform duration-300 origin-left"
            style={{ transform: `scaleX(${Math.max(0.03, goalPct / 100)})` }}
          />
        </div>
        <p className="text-xs text-[#64756d]">
          {goalPct >= 100
            ? "Daily goal reached. Keep practicing to build momentum."
            : `${progress.dailyGoal - progress.dailyXp} XP left to complete today's goal.`}
        </p>
      </div>

      {/* Weekly Streak Calendar */}
      <div className="rounded-2xl bg-white border border-[#e3eae6] p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-base font-bold text-[#18221e]">
            Active streak
          </h2>
          <span className="text-xs font-bold text-[#c47200] tabular-nums">
            {progress.streakDays} {progress.streakDays === 1 ? "day" : "days"}
          </span>
        </div>
        <div className="grid grid-cols-7 gap-1.5 text-center">
          {weekDays.map((day) => (
            <div key={day.iso} className="space-y-1.5">
              <div className="text-xs font-semibold text-[#7b8b83]">{day.label}</div>
              <div
                className={`h-8 w-8 mx-auto rounded-full flex items-center justify-center text-xs font-bold ${
                  day.active
                    ? "bg-[#ff9600] text-white"
                    : day.isToday
                      ? "border-2 border-dashed border-[#c8d4ce] text-[#5c6e65]"
                      : "bg-[#f1f5f3] text-[#98a8a0]"
                }`}
              >
                {day.active ? <Flame className="w-4 h-4 fill-white" /> : null}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Live Speech-to-Speech Translation Spotlight */}
      <div className="rounded-2xl bg-white border border-[#e3eae6] overflow-hidden">
        <img
          src="/src/assets/images/live_translate_art_1798716030177.jpg"
          alt="Soundwaves illustrating live speech translation"
          referrerPolicy="no-referrer"
          className="w-full h-28 object-cover"
        />
        <div className="p-5 space-y-3">
          <div className="space-y-1">
            <h2 className="font-display text-base font-bold text-[#18221e]">
              Live Translate
            </h2>
            <p className="text-xs text-[#5d6f66] leading-relaxed">
              Speak naturally and hear instant speech-to-speech translation into {course.name} or 13+ languages.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenTranslate}
            className="btn-tactile btn-sky w-full py-2.5 px-4 rounded-xl text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <Languages className="w-4 h-4" />
            Open Interpreter
          </button>
        </div>
      </div>

      {/* Practice Mistakes Quick Card */}
      {progress.missedExercises.length > 0 && (
        <div className="rounded-2xl bg-white border border-[#e3eae6] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-bold text-[#18221e]">
              Review queue
            </h2>
            <span className="text-xs font-bold text-[#d93535] tabular-nums">
              {progress.missedExercises.length} to review
            </span>
          </div>
          <p className="text-xs text-[#5d6f66]">
            Revisit missed questions to strengthen memory and earn back hearts.
          </p>
          <button
            type="button"
            onClick={onOpenPractice}
            className="btn-tactile btn-neutral w-full py-2.5 px-4 rounded-xl text-sm font-bold cursor-pointer"
          >
            Start Review
          </button>
        </div>
      )}
    </aside>
  );
}
