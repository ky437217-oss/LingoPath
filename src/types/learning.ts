export type CourseId =
  | "es" | "fr" | "ja" | "de" | "it" | "ko" | "zh" | "pt" | "hi" | "ar"
  | "ru" | "nl" | "tr" | "vi" | "pl" | "sv" | "el" | "th" | "id" | "sw";

export type NavTab = "learn" | "teacher" | "chess" | "translate" | "puzzles" | "bot" | "practice" | "guidebook" | "profile";

export type KnownLangId = "en" | CourseId;

export type ExerciseType =
  | "multiple-choice"
  | "word-bank"
  | "listening"
  | "fill-blank"
  | "match-pairs";

export interface MatchPair {
  id: string;
  target: string;
  english: string;
  romanization?: string;
}

export interface Exercise {
  id: string;
  type: ExerciseType;
  prompt: string;
  instruction: string;
  targetText?: string;
  romanization?: string;
  speechText?: string;
  options?: string[];
  answer?: string;
  wordBank?: string[];
  answerTokens?: string[];
  blankSentence?: string;
  pairs?: MatchPair[];
  tip?: string;
}

export interface LessonNode {
  id: string;
  title: string;
  kind: "lesson" | "listening" | "review" | "trophy";
  xpReward: number;
  exercises: Exercise[];
}

export interface GuidePhrase {
  target: string;
  romanization?: string;
  english: string;
  note?: string;
}

export interface UnitSection {
  id: string;
  number: number;
  title: string;
  description: string;
  color: "leaf" | "sky" | "amber";
  grammarTip: string;
  grammarExample: {
    target: string;
    romanization?: string;
    english: string;
  };
  phrases: GuidePhrase[];
  lessons: LessonNode[];
}

export interface Course {
  id: CourseId;
  name: string;
  nativeName: string;
  code: string;
  speechLang: string;
  shortTag: string;
  accentLabel: string;
  units: UnitSection[];
}

export interface LiveLanguage {
  code: string;
  name: string;
  nativeName: string;
  shortCode: string;
  samplePrompts: string[];
}

export interface SavedTranslation {
  id: string;
  sourceText: string;
  translatedText: string;
  targetLangCode: string;
  targetLangName: string;
  savedAt: string;
}

export interface MissedExercise {
  courseId: CourseId;
  lessonTitle: string;
  exercise: Exercise;
  missedAt: string;
}

export interface UserProgress {
  activeCourseId: CourseId;
  knownLangId: KnownLangId;
  xp: number;
  dailyXp: number;
  dailyGoal: number;
  lastActiveDate: string;
  streakDays: number;
  bestStreak: number;
  activeDates: string[];
  hearts: number;
  completedLessons: Record<string, number>;
  completedPracticeLevels: Record<string, number[]>;
  masteredQuestionIds: Record<string, string[]>;
  totalAnswered: number;
  totalCorrect: number;
  soundEnabled: boolean;
  missedExercises: MissedExercise[];
  savedTranslations: SavedTranslation[];
}
