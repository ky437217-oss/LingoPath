import { LANGUAGES_20, LEVEL_THEMES } from "./languageBank";
import type { LanguageSeed, VocabEntry } from "./languageBank";
import type { Course, Exercise, LessonNode, UnitSection } from "../types/learning";

// Deterministic PRNG (Mulberry32) so all 500 questions per language stay stable across reloads
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function pickDistractors(
  pool: VocabEntry[],
  correct: VocabEntry,
  count: number,
  rand: () => number,
  field: "e" | "t"
): string[] {
  const candidates = pool
    .filter((item) => item.e !== correct.e && item.t !== correct.t)
    .map((item) => item[field]);
  const out: string[] = [];
  const used = new Set<string>([correct[field]]);
  let guard = 0;
  while (out.length < count && guard < 80) {
    guard++;
    const pick = candidates[Math.floor(rand() * candidates.length)];
    if (pick && !used.has(pick)) {
      used.add(pick);
      out.push(pick);
    }
  }
  return out;
}

function deterministicShuffle<T>(arr: T[], rand: () => number): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function buildQuestion(
  lang: LanguageSeed,
  levelIdx: number,
  qIndexInLevel: number,
  globalIdx: number,
  pool: VocabEntry[],
  catPool: VocabEntry[],
  rand: () => number
): Exercise {
  const entry = catPool[qIndexInLevel % catPool.length];
  const secondary = catPool[(qIndexInLevel + 3) % catPool.length];
  const id = `${lang.id}-l${levelIdx + 1}-q${qIndexInLevel + 1}`;
  const mode = globalIdx % 6;

  // 0: Target -> English multiple choice
  if (mode === 0) {
    const distractors = pickDistractors(pool, entry, 3, rand, "e");
    return {
      id,
      type: "multiple-choice",
      instruction: `Translate into English (Level ${levelIdx + 1})`,
      prompt: entry.t,
      romanization: entry.r,
      speechText: entry.t,
      options: deterministicShuffle([entry.e, ...distractors], rand),
      answer: entry.e,
      tip: entry.r ? `Pronunciation hint: ${entry.r}` : `${lang.name} core vocabulary`,
    };
  }

  // 1: English -> Target multiple choice
  if (mode === 1) {
    const distractors = pickDistractors(pool, entry, 3, rand, "t");
    return {
      id,
      type: "multiple-choice",
      instruction: `Select the ${lang.name} translation`,
      prompt: entry.e,
      speechText: entry.t,
      options: deterministicShuffle([entry.t, ...distractors], rand),
      answer: entry.t,
      tip: entry.r ? `Say it as: ${entry.r}` : undefined,
    };
  }

  // 2: Audio Listening Comprehension
  if (mode === 2) {
    const distractors = pickDistractors(pool, entry, 3, rand, "e");
    return {
      id,
      type: "listening",
      instruction: "Listen carefully and pick the meaning",
      prompt: "Tap play to hear the phrase",
      speechText: entry.t,
      options: deterministicShuffle([entry.e, ...distractors], rand),
      answer: entry.e,
      tip: `You heard: ${entry.t}${entry.r ? ` (${entry.r})` : ""}`,
    };
  }

  // 3: Word-Bank Phrase Builder
  if (mode === 3) {
    const isLocation = levelIdx === 3 || levelIdx === 5;
    const prefix = isLocation ? lang.whereIs : levelIdx === 1 || levelIdx === 2 ? lang.politePrefix : lang.iLike;
    const prefixEn = isLocation ? "Where is" : levelIdx === 1 || levelIdx === 2 ? "Please" : "I like";
    const tokens = [prefix, entry.t];
    const noiseA = secondary.t !== entry.t ? secondary.t : pickDistractors(pool, entry, 1, rand, "t")[0] ?? "—";
    const noiseB = pickDistractors(pool, secondary, 1, rand, "t")[0] ?? "—";
    const wordBank = deterministicShuffle([...tokens, noiseA, noiseB].filter(Boolean), rand);

    return {
      id,
      type: "word-bank",
      instruction: `Build this phrase in ${lang.name}`,
      prompt: isLocation ? `${prefixEn} ${entry.e.toLowerCase()}?` : `${prefixEn}: ${entry.e}`,
      speechText: `${prefix} ${entry.t}`,
      wordBank,
      answerTokens: tokens,
      answer: tokens.join(" "),
      tip: entry.r ? `${entry.t} is pronounced "${entry.r}".` : undefined,
    };
  }

  // 4: Fill-in-the-Blank
  if (mode === 4) {
    const distractors = pickDistractors(pool, entry, 3, rand, "t");
    const prefix = levelIdx === 3 ? lang.whereIs : lang.politePrefix;
    return {
      id,
      type: "fill-blank",
      instruction: `Fill in the word for "${entry.e}"`,
      prompt: `Choose the right ${lang.name} word`,
      blankSentence: `${prefix} ____`,
      options: deterministicShuffle([entry.t, ...distractors], rand),
      answer: entry.t,
      speechText: `${prefix} ${entry.t}`,
      tip: `${entry.t} means "${entry.e}".`,
    };
  }

  // 5: Match Pairs (4 pairs)
  const chosen = [entry];
  const seen = new Set([entry.t]);
  for (let i = 0; i < pool.length && chosen.length < 4; i++) {
    const candidate = catPool[(qIndexInLevel + i + 1) % catPool.length] ?? pool[(globalIdx + i) % pool.length];
    if (candidate && !seen.has(candidate.t)) {
      seen.add(candidate.t);
      chosen.push(candidate);
    }
  }
  return {
    id,
    type: "match-pairs",
    instruction: "Tap the matching pairs",
    prompt: `Pair each ${lang.name} word with English`,
    pairs: chosen.map((c, idx) => ({
      id: `${id}-p${idx}`,
      target: c.t,
      english: c.e,
      romanization: c.r,
    })),
  };
}

const courseCache = new Map<string, Course>();
const questionBankCache = new Map<string, Exercise[]>();

export const ALL_COURSES: Course[] = LANGUAGES_20.map((lang) => {
  const cached = courseCache.get(lang.id);
  if (cached) return cached;

  const rand = mulberry32(hashStr(lang.id));
  const fullPool = lang.vocab;
  const all500: Exercise[] = [];

  // 10 Levels × 5 Lessons × 10 Questions = EXACTLY 500 questions per language!
  const units: UnitSection[] = LEVEL_THEMES.map((theme, levelIdx) => {
    const catPool = fullPool.filter((v) => v.cat === levelIdx);
    const activePool = catPool.length >= 6 ? catPool : fullPool.slice(0, 10);

    const lessons: LessonNode[] = Array.from({ length: 5 }, (_, lessonIdx) => {
      const lessonExercises: Exercise[] = [];
      for (let q = 0; q < 10; q++) {
        const qIndexInLevel = lessonIdx * 10 + q;
        const globalIdx = levelIdx * 50 + qIndexInLevel;
        const ex = buildQuestion(lang, levelIdx, qIndexInLevel, globalIdx, fullPool, activePool, rand);
        lessonExercises.push(ex);
        all500.push(ex);
      }

      const kind: LessonNode["kind"] =
        lessonIdx === 4
          ? "trophy"
          : lessonIdx === 3
            ? "review"
            : lessonIdx === 1
              ? "listening"
              : "lesson";

      return {
        id: `${lang.id}-u${theme.number}-l${lessonIdx + 1}`,
        title:
          lessonIdx === 4
            ? `Level ${theme.number} Boss`
            : lessonIdx === 3
              ? "Speed Review"
              : lessonIdx === 1
                ? "Audio Practice"
                : lessonIdx === 0
                  ? `${theme.title} I`
                  : `${theme.title} II`,
        kind,
        xpReward: lessonIdx === 4 ? 35 : 20 + levelIdx * 2,
        exercises: lessonExercises,
      };
    });

    const sampleItem = activePool[0] ?? fullPool[0];
    return {
      id: `${lang.id}-u${theme.number}`,
      number: theme.number,
      title: theme.title,
      description: theme.desc,
      color: theme.color,
      grammarTip: `In ${lang.name}, pair "${lang.politePrefix}" for polite requests and "${lang.whereIs}..." to ask for locations.`,
      grammarExample: {
        target: `${lang.politePrefix}, ${sampleItem.t}`,
        romanization: lang.politePrefixRom && sampleItem.r ? `${lang.politePrefixRom}, ${sampleItem.r}` : undefined,
        english: `Please, ${sampleItem.e.toLowerCase()}`,
      },
      phrases: activePool.map((p) => ({
        target: p.t,
        romanization: p.r,
        english: p.e,
      })),
      lessons,
    };
  });

  const course: Course = {
    id: lang.id as Course["id"],
    name: lang.name,
    nativeName: lang.nativeName,
    code: lang.id,
    speechLang: lang.speechLang,
    shortTag: lang.shortTag,
    accentLabel: lang.accentLabel,
    units,
  };

  courseCache.set(lang.id, course);
  questionBankCache.set(lang.id, all500);
  return course;
});

export function getCourseQuestions500(courseId: string): Exercise[] {
  return questionBankCache.get(courseId) ?? questionBankCache.get("es") ?? [];
}

export function getVocabByCourse(courseId: string): VocabEntry[] {
  const seed = LANGUAGES_20.find((l) => l.id === courseId) ?? LANGUAGES_20[0];
  return seed.vocab;
}
