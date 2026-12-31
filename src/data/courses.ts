import { ALL_COURSES, getCourseQuestions500, getVocabByCourse } from "./questionGenerator";
import { LANGUAGES_20 } from "./languageBank";
import type { Course, LiveLanguage } from "../types/learning";

export const COURSES: Course[] = ALL_COURSES;

export const LIVE_LANGUAGES: LiveLanguage[] = [
  ...LANGUAGES_20.map((lang) => ({
    code: lang.id,
    name: lang.name,
    nativeName: lang.nativeName,
    shortCode: lang.shortTag,
    samplePrompts: [
      `Hello, nice to meet you. I am practicing ${lang.name}.`,
      "Where is the nearest train station?",
      "Could I have a coffee and water, please?",
    ],
  })),
  {
    code: "en",
    name: "English",
    nativeName: "English",
    shortCode: "EN",
    samplePrompts: [
      "Speak in any other language to hear it translated into English.",
      "Great for two-way live conversations.",
    ],
  },
];

export const PRESET_VOICES = [
  { id: "mirror", label: "Mirror speaker", desc: "Matches your own voice naturally" },
  { id: "Kore", label: "Kore", desc: "Clear & expressive" },
  { id: "Zephyr", label: "Zephyr", desc: "Warm & calm" },
  { id: "Puck", label: "Puck", desc: "Bright & energetic" },
  { id: "Charon", label: "Charon", desc: "Deep & steady" },
  { id: "Fenrir", label: "Fenrir", desc: "Confident & crisp" },
];

export function getCourseById(id: string): Course {
  return COURSES.find((c) => c.id === id) ?? COURSES[0];
}

export { getCourseQuestions500, getVocabByCourse };
