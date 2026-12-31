import { LANGUAGES_20 } from "./languageBank";
import type { LanguageSeed, VocabEntry } from "./languageBank";
import type { Exercise, KnownLangId, LessonNode, UnitSection } from "../types/learning";

export const TOTAL_PRACTICE_LEVELS = 1000;
export const QUESTIONS_PER_PRACTICE_LEVEL = 25; // > 20 questions per level

export interface LanguageOption {
  id: KnownLangId;
  name: string;
  nativeName: string;
  shortTag: string;
  speechLang: string;
}

export const KNOWN_LANGUAGE_OPTIONS: LanguageOption[] = [
  { id: "en", name: "English", nativeName: "English", shortTag: "EN", speechLang: "en-US" },
  ...LANGUAGES_20.map((l) => ({
    id: l.id as KnownLangId,
    name: l.name,
    nativeName: l.nativeName,
    shortTag: l.shortTag,
    speechLang: l.speechLang,
  })),
];

export function getLanguageMeta(id: KnownLangId): LanguageOption {
  return KNOWN_LANGUAGE_OPTIONS.find((l) => l.id === id) ?? KNOWN_LANGUAGE_OPTIONS[0];
}

// Deterministic fast PRNG for generating any of the 1,000 practice levels on demand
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

function shuffle<T>(arr: T[], rand: () => number): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function getMeaningInKnownLang(
  entry: VocabEntry,
  knownLangId: KnownLangId,
  knownMap: Map<string, VocabEntry>
): string {
  if (knownLangId === "en") return entry.e;
  const matched = knownMap.get(entry.e.toLowerCase());
  return matched ? matched.t : entry.e;
}

function getTargetSeed(targetLangId: string): LanguageSeed {
  return LANGUAGES_20.find((l) => l.id === targetLangId) ?? LANGUAGES_20[0];
}

export function getPracticeLevelTier(level: number): string {
  if (level <= 100) return "Very Easy Starter";
  if (level <= 250) return "Easy Everyday";
  if (level <= 500) return "Building Fluency";
  if (level <= 750) return "Confident Speaker";
  return "Master Challenge";
}

/**
 * Generates a full playable practice level (1..1000) with 25 interactive questions
 * mapped directly from the learner's target language to the language they understand.
 */
export function buildPracticeLevel(
  knownLangId: KnownLangId,
  targetLangId: string,
  levelNumber: number
): { unit: UnitSection; lesson: LessonNode } {
  const clampedLevel = Math.max(1, Math.min(TOTAL_PRACTICE_LEVELS, Math.floor(levelNumber)));
  const targetSeed = getTargetSeed(targetLangId);
  const knownMeta = getLanguageMeta(knownLangId);
  const knownSeed = knownLangId === "en" ? null : LANGUAGES_20.find((l) => l.id === knownLangId) ?? null;

  const knownMap = new Map<string, VocabEntry>();
  if (knownSeed) {
    for (const item of knownSeed.vocab) {
      knownMap.set(item.e.toLowerCase(), item);
    }
  }

  const rand = mulberry32(hashStr(`${knownLangId}-${targetSeed.id}-pl-${clampedLevel}`));
  const pool = targetSeed.vocab;

  // Gradually widen the category focus as levels climb 1 -> 1000
  const primaryCat = (clampedLevel - 1) % 10;
  const catItems = pool.filter((v) => v.cat === primaryCat);
  const focusPool = clampedLevel <= 40 && catItems.length >= 6 ? catItems : pool;

  const exercises: Exercise[] = [];

  for (let i = 0; i < QUESTIONS_PER_PRACTICE_LEVEL; i++) {
    const entry = focusPool[(i + clampedLevel * 3) % focusPool.length];
    const meaning = getMeaningInKnownLang(entry, knownLangId, knownMap);
    const exId = `pl-${knownLangId}-${targetSeed.id}-lv${clampedLevel}-q${i + 1}`;

    // Make Levels 1..50 extra easy (3 clean options, friendly target/known pairs, simple listening!)
    const optionCount = clampedLevel <= 50 ? 2 : 3;
    const distractorCandidates = pool.filter((v) => v.t !== entry.t && v.e !== entry.e);
    const pickedDistractors: VocabEntry[] = [];
    const seen = new Set<string>([entry.t]);
    let guard = 0;
    while (pickedDistractors.length < optionCount && guard < 80) {
      guard++;
      const d = distractorCandidates[Math.floor(rand() * distractorCandidates.length)];
      if (d && !seen.has(d.t)) {
        seen.add(d.t);
        pickedDistractors.push(d);
      }
    }

    const pattern = (clampedLevel + i) % (clampedLevel <= 25 ? 4 : 6);

    if (pattern === 0) {
      // Easy Target -> Known meaning
      const distractors = pickedDistractors.map((d) => getMeaningInKnownLang(d, knownLangId, knownMap));
      exercises.push({
        id: exId,
        type: "multiple-choice",
        instruction: `What does this mean in ${knownMeta.name}?`,
        prompt: entry.t,
        romanization: entry.r,
        speechText: entry.t,
        options: shuffle([meaning, ...distractors], rand),
        answer: meaning,
        tip: entry.r ? `Sound it out: ${entry.r}` : `Meaning in English: ${entry.e}`,
      });
    } else if (pattern === 1) {
      // Known -> Target word
      const distractors = pickedDistractors.map((d) => d.t);
      exercises.push({
        id: exId,
        type: "multiple-choice",
        instruction: `Pick the ${targetSeed.name} word`,
        prompt: meaning,
        speechText: entry.t,
        options: shuffle([entry.t, ...distractors], rand),
        answer: entry.t,
        tip: entry.r ? `Say: ${entry.r}` : `${entry.t} = ${meaning}`,
      });
    } else if (pattern === 2) {
      // Easy Listening check
      const distractors = pickedDistractors.map((d) => getMeaningInKnownLang(d, knownLangId, knownMap));
      exercises.push({
        id: exId,
        type: "listening",
        instruction: `Listen and pick the meaning (${knownMeta.name})`,
        prompt: "Tap the speaker to hear it clearly",
        speechText: entry.t,
        options: shuffle([meaning, ...distractors], rand),
        answer: meaning,
        tip: `${entry.t}${entry.r ? ` (${entry.r})` : ""} = ${meaning}`,
      });
    } else if (pattern === 3) {
      // Friendly Match Pairs (4 pairs)
      const pairsSrc = [entry, ...pickedDistractors.slice(0, 3)];
      exercises.push({
        id: exId,
        type: "match-pairs",
        instruction: `Match ${targetSeed.name} with ${knownMeta.name}`,
        prompt: "Tap matching pairs one by one",
        pairs: pairsSrc.map((p, pidx) => ({
          id: `${exId}-p${pidx}`,
          target: p.t,
          english: getMeaningInKnownLang(p, knownLangId, knownMap),
          romanization: p.r,
        })),
      });
    } else if (pattern === 4) {
      // Simple Word-Bank builder
      const prefix = targetSeed.politePrefix;
      const tokens = [prefix, entry.t];
      const extraA = pickedDistractors[0]?.t ?? "";
      const extraB = pickedDistractors[1]?.t ?? "";
      exercises.push({
        id: exId,
        type: "word-bank",
        instruction: `Build this easy ${targetSeed.name} phrase`,
        prompt: `${getMeaningInKnownLang({ t: prefix, e: "Please", cat: 0 }, knownLangId, knownMap)} — ${meaning}`,
        speechText: `${prefix} ${entry.t}`,
        wordBank: shuffle([...tokens, extraA, extraB].filter(Boolean), rand),
        answerTokens: tokens,
        answer: tokens.join(" "),
        tip: entry.r ? `${entry.t} sounds like "${entry.r}".` : undefined,
      });
    } else {
      // Fill-in-the-blank
      const distractors = pickedDistractors.map((d) => d.t);
      exercises.push({
        id: exId,
        type: "fill-blank",
        instruction: `Complete the phrase for "${meaning}"`,
        prompt: `Pick the missing ${targetSeed.name} word`,
        blankSentence: `${targetSeed.politePrefix} ____`,
        options: shuffle([entry.t, ...distractors], rand),
        answer: entry.t,
        speechText: `${targetSeed.politePrefix} ${entry.t}`,
        tip: `${entry.t} = ${meaning}`,
      });
    }
  }

  const tier = getPracticeLevelTier(clampedLevel);
  const unit: UnitSection = {
    id: `practice-u-${clampedLevel}`,
    number: clampedLevel,
    title: `Practice Level ${clampedLevel}`,
    description: `${tier} · ${knownMeta.name} → ${targetSeed.name} · 25 questions`,
    color: clampedLevel % 3 === 0 ? "amber" : clampedLevel % 2 === 0 ? "sky" : "leaf",
    grammarTip: `Read each word slowly, tap the speaker icon to hear it, and match it in ${knownMeta.name}.`,
    grammarExample: {
      target: targetSeed.politePrefix,
      english: "Polite starter word",
    },
    phrases: [],
    lessons: [],
  };

  const lesson: LessonNode = {
    id: `pl-${knownLangId}-${targetSeed.id}-${clampedLevel}`,
    title: `Level ${clampedLevel} (${tier})`,
    kind: clampedLevel % 10 === 0 ? "trophy" : "review",
    xpReward: Math.min(45, 15 + Math.floor(clampedLevel / 50) * 5),
    exercises,
  };

  return { unit, lesson };
}
