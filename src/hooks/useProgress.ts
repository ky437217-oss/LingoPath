import { useCallback, useEffect, useState } from "react";
import type {
  CourseId,
  Exercise,
  KnownLangId,
  SavedTranslation,
  UserProgress,
} from "../types/learning";

const STORAGE_KEY = "lingopath_progress_v1";

function getTodayIso(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function getYesterdayIso(): string {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function createInitialProgress(): UserProgress {
  return {
    activeCourseId: "es",
    knownLangId: "en",
    xp: 0,
    dailyXp: 0,
    dailyGoal: 50,
    lastActiveDate: "",
    streakDays: 0,
    bestStreak: 0,
    activeDates: [],
    hearts: 5,
    completedLessons: {},
    completedPracticeLevels: {},
    masteredQuestionIds: {},
    totalAnswered: 0,
    totalCorrect: 0,
    soundEnabled: true,
    missedExercises: [],
    savedTranslations: [],
  };
}

function loadProgress(): UserProgress {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialProgress();
    const parsed = JSON.parse(raw) as Partial<UserProgress>;
    const today = getTodayIso();
    const base = createInitialProgress();
    const merged: UserProgress = {
      ...base,
      ...parsed,
      knownLangId: parsed.knownLangId ?? "en",
      completedLessons: parsed.completedLessons ?? {},
      completedPracticeLevels: parsed.completedPracticeLevels ?? {},
      masteredQuestionIds: parsed.masteredQuestionIds ?? {},
      activeDates: Array.isArray(parsed.activeDates) ? parsed.activeDates : [],
      missedExercises: Array.isArray(parsed.missedExercises) ? parsed.missedExercises : [],
      savedTranslations: Array.isArray(parsed.savedTranslations) ? parsed.savedTranslations : [],
    };
    if (merged.lastActiveDate !== today) {
      merged.dailyXp = 0;
      if (merged.lastActiveDate && merged.lastActiveDate !== getYesterdayIso()) {
        merged.streakDays = 0;
      }
    }
    return merged;
  } catch {
    return createInitialProgress();
  }
}

export function useProgress() {
  const [progress, setProgress] = useState<UserProgress>(() => loadProgress());

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
    } catch {
      // Ignore storage quota errors
    }
  }, [progress]);

  const setActiveCourse = useCallback((courseId: CourseId) => {
    setProgress((prev) => ({ ...prev, activeCourseId: courseId }));
  }, []);

  const setKnownLang = useCallback((knownLangId: KnownLangId) => {
    setProgress((prev) => ({ ...prev, knownLangId }));
  }, []);

  const markPracticeLevelComplete = useCallback(
    (pairKey: string, levelNumber: number, xpEarned: number) => {
      setProgress((prev) => {
        const today = getTodayIso();
        const alreadyToday = prev.lastActiveDate === today;
        const currentLevels = prev.completedPracticeLevels[pairKey] ?? [];
        const nextLevels = currentLevels.includes(levelNumber)
          ? currentLevels
          : [...currentLevels, levelNumber];
        return {
          ...prev,
          xp: prev.xp + xpEarned,
          dailyXp: (alreadyToday ? prev.dailyXp : 0) + xpEarned,
          lastActiveDate: today,
          activeDates: prev.activeDates.includes(today)
            ? prev.activeDates
            : [...prev.activeDates, today].slice(-30),
          streakDays: prev.streakDays === 0 ? 1 : prev.streakDays,
          bestStreak: Math.max(prev.bestStreak, prev.streakDays === 0 ? 1 : prev.streakDays),
          completedPracticeLevels: {
            ...prev.completedPracticeLevels,
            [pairKey]: nextLevels,
          },
        };
      });
    },
    []
  );

  const setDailyGoal = useCallback((dailyGoal: number) => {
    setProgress((prev) => ({ ...prev, dailyGoal }));
  }, []);

  const toggleSound = useCallback(() => {
    setProgress((prev) => ({ ...prev, soundEnabled: !prev.soundEnabled }));
  }, []);

  const recordExerciseResult = useCallback(
    (correct: boolean, courseId: CourseId, lessonTitle: string, exercise: Exercise) => {
      setProgress((prev) => {
        const nextHearts = correct ? prev.hearts : Math.max(0, prev.hearts - 1);
        let nextMissed = prev.missedExercises;
        if (!correct) {
          const exists = prev.missedExercises.some((m) => m.exercise.id === exercise.id);
          if (!exists) {
            nextMissed = [
              {
                courseId,
                lessonTitle,
                exercise,
                missedAt: new Date().toISOString(),
              },
              ...prev.missedExercises,
            ].slice(0, 24);
          }
        } else {
          nextMissed = prev.missedExercises.filter((m) => m.exercise.id !== exercise.id);
        }
        return {
          ...prev,
          hearts: nextHearts,
          totalAnswered: prev.totalAnswered + 1,
          totalCorrect: prev.totalCorrect + (correct ? 1 : 0),
          missedExercises: nextMissed,
        };
      });
    },
    []
  );

  const completeLesson = useCallback((lessonId: string, xpEarned: number) => {
    setProgress((prev) => {
      const today = getTodayIso();
      const yesterday = getYesterdayIso();
      const alreadyToday = prev.lastActiveDate === today;
      let nextStreak = prev.streakDays;
      if (!alreadyToday) {
        if (prev.lastActiveDate === yesterday || prev.streakDays === 0) {
          nextStreak = prev.streakDays + 1;
        } else {
          nextStreak = 1;
        }
      }
      const activeDates = prev.activeDates.includes(today)
        ? prev.activeDates
        : [...prev.activeDates, today].slice(-30);

      return {
        ...prev,
        xp: prev.xp + xpEarned,
        dailyXp: (alreadyToday ? prev.dailyXp : 0) + xpEarned,
        lastActiveDate: today,
        streakDays: nextStreak,
        bestStreak: Math.max(prev.bestStreak, nextStreak),
        activeDates,
        completedLessons: {
          ...prev.completedLessons,
          [lessonId]: (prev.completedLessons[lessonId] ?? 0) + 1,
        },
      };
    });
  }, []);

  const awardPracticeXp = useCallback((xpEarned: number, restoreHearts = 0) => {
    setProgress((prev) => {
      const today = getTodayIso();
      const alreadyToday = prev.lastActiveDate === today;
      return {
        ...prev,
        xp: prev.xp + xpEarned,
        dailyXp: (alreadyToday ? prev.dailyXp : 0) + xpEarned,
        hearts: Math.min(5, prev.hearts + restoreHearts),
        lastActiveDate: today,
        activeDates: prev.activeDates.includes(today)
          ? prev.activeDates
          : [...prev.activeDates, today].slice(-30),
        streakDays: prev.streakDays === 0 ? 1 : prev.streakDays,
        bestStreak: Math.max(prev.bestStreak, prev.streakDays === 0 ? 1 : prev.streakDays),
      };
    });
  }, []);

  const refillHearts = useCallback(() => {
    setProgress((prev) => ({ ...prev, hearts: 5 }));
  }, []);

  const saveTranslation = useCallback(
    (entry: Omit<SavedTranslation, "id" | "savedAt">) => {
      setProgress((prev) => {
        const item: SavedTranslation = {
          ...entry,
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          savedAt: new Date().toISOString(),
        };
        return {
          ...prev,
          savedTranslations: [item, ...prev.savedTranslations].slice(0, 40),
        };
      });
    },
    []
  );

  const removeSavedTranslation = useCallback((id: string) => {
    setProgress((prev) => ({
      ...prev,
      savedTranslations: prev.savedTranslations.filter((s) => s.id !== id),
    }));
  }, []);

  const resetProgress = useCallback(() => {
    const fresh = createInitialProgress();
    setProgress(fresh);
  }, []);

  return {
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
  };
}
