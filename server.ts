import "dotenv/config";
import http from "node:http";
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import express from "express";
import { WebSocketServer, WebSocket } from "ws";
import { GoogleGenAI, Modality } from "@google/genai";
import type { LiveServerMessage } from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === "production";

const apiKey = process.env.GEMINI_API_KEY;

// Shared server-side Gemini client for Interactions API (grammar coach tips & bot replies)
const ai = new GoogleGenAI({
  apiKey,
  httpOptions: { headers: { "User-Agent": "aistudio-build" } },
});

// Dedicated v1beta Live API client for gemini-4-live-translate & /voices
const liveAi = new GoogleGenAI({
  apiKey,
  apiVersion: "v1beta",
  httpOptions: { headers: { "User-Agent": "aistudio-build" } },
});

// Dedicated v1beta Decisions API client for gemini-decision-2 (requires @google/genai >= 3.2.0)
const decisionsAi = new GoogleGenAI({
  apiKey,
  apiVersion: "v1beta",
  httpOptions: { headers: { "User-Agent": "aistudio-build" } },
});

const ALLOWED_PRESET_VOICES = new Set([
  "Kore",
  "Zephyr",
  "Puck",
  "Charon",
  "Fenrir",
  "Aoede",
  "Leda",
  "Orus",
]);

function formatApiError(err: unknown): string {
  if (err && typeof err === "object" && "message" in err) {
    const msg = String((err as { message: unknown }).message);
    if (msg.includes("API_KEY_INVALID") || msg.includes("PERMISSION_DENIED") || msg.includes("403")) {
      return "Unable to authenticate with Gemini API. Please check your GEMINI_API_KEY in Settings > Secrets.";
    }
    if (msg.includes("RESOURCE_EXHAUSTED") || msg.includes("429")) {
      return "Gemini API rate limit or quota reached. Please wait a moment and try again.";
    }
    return msg;
  }
  return "Unexpected server error communicating with Gemini API.";
}

const app = express();
app.use(express.json({ limit: "1mb" }));

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, hasApiKey: Boolean(process.env.GEMINI_API_KEY) });
});

app.get("/api/voices", async (_req, res) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      return res.status(503).json({
        error: "GEMINI_API_KEY is not configured. Please set it in Settings > Secrets.",
      });
    }
    const result = await liveAi.voices.list({
      type: ["prebuilt"],
      page_size: 20,
    });
    const voices = (result.voices ?? []).map((v) => ({
      id: v.id,
      displayName: v.display_name || v.id,
      gender: v.gender || "",
      description: v.description || "",
    }));
    res.json({ voices });
  } catch (err) {
    console.error("Failed to list voices:", err);
    res.status(502).json({ error: formatApiError(err) });
  }
});

app.post("/api/coach/explain", async (req, res) => {
  const { language, prompt, correctAnswer, userAnswer } = req.body ?? {};
  if (
    typeof language !== "string" ||
    typeof prompt !== "string" ||
    typeof correctAnswer !== "string"
  ) {
    return res.status(400).json({ error: "Missing required fields: language, prompt, correctAnswer." });
  }
  if (!process.env.GEMINI_API_KEY) {
    return res.status(503).json({
      error: "GEMINI_API_KEY is not configured. Please add it in Settings > Secrets to use grammar explanations.",
    });
  }

  try {
    const safeUser = typeof userAnswer === "string" && userAnswer.trim() ? userAnswer.trim() : "(no answer)";
    const interaction = await ai.interactions.create({
      model: "gemini-helium",
      system_instruction:
        "You are a concise, encouraging language tutor. Give a friendly 2-sentence explanation of the grammar, vocabulary nuance, or word order behind the correct answer. Include a quick pronunciation tip only if genuinely helpful. Plain text only, no markdown headings.",
      input: `Language: ${language}\nPrompt: ${prompt}\nLearner answered: ${safeUser}\nCorrect answer: ${correctAnswer}\nExplain why the correct answer works in 2 short sentences.`,
      generation_config: { thinking_level: "low" },
      store: false,
    });

    const explanation = interaction.output_text?.trim();
    if (!explanation) {
      return res.status(502).json({ error: "No explanation returned. Please try again." });
    }
    res.json({ explanation });
  } catch (err) {
    console.error("Coach explain error:", err);
    res.status(502).json({ error: formatApiError(err) });
  }
});

// Super-easy AI Teacher: teaches the target language step-by-step in the language the learner already understands
app.post("/api/teacher/teach", async (req, res) => {
  const { knownLanguage, targetLanguage, mode, topic, history } = req.body ?? {};
  if (!process.env.GEMINI_API_KEY) {
    return res.status(503).json({
      error: "GEMINI_API_KEY is not configured. Please add it in Settings > Secrets.",
    });
  }

  const knownLang = typeof knownLanguage === "string" && knownLanguage.trim() ? knownLanguage.trim() : "English";
  const targetLang = typeof targetLanguage === "string" && targetLanguage.trim() ? targetLanguage.trim() : "Spanish";
  const safeMode = typeof mode === "string" ? mode : "ask";
  const safeTopic = typeof topic === "string" && topic.trim() ? topic.trim().slice(0, 800) : "basic greetings";

  const safeHistory = Array.isArray(history)
    ? history
        .slice(-6)
        .filter((m): m is { role: string; text: string } => Boolean(m) && typeof m.role === "string" && typeof m.text === "string")
        .map((m) => `${m.role === "user" ? "Student" : "Teacher"}: ${m.text.slice(0, 350)}`)
        .join("\n")
    : "";

  const modePrompt =
    safeMode === "zero"
      ? `Give a super easy Day-1 beginner mini-lesson for someone who knows ZERO ${targetLang}. Teach only 3 very useful words and 1 tiny sentence about "${safeTopic}". Include easy pronunciation written in ${knownLang} letters/sounds.`
      : safeMode === "word"
        ? `Break down "${safeTopic}" word by word very simply. Show the ${targetLang} phrase, easy pronunciation, and clear meaning in ${knownLang}.`
        : `Answer this student question very simply: "${safeTopic}".`;

  try {
    const interaction = await ai.interactions.create({
      model: "gemini-helium",
      system_instruction: `You are a very kind, patient, easy-to-understand AI Language Teacher.
The student ALREADY UNDERSTANDS: ${knownLang}.
The student WANTS TO LEARN: ${targetLang}.
IMPORTANT RULES:
- Write ALL explanations, instructions, and encouragement in VERY SIMPLE ${knownLang}. (If the student writes in Hinglish, reply in warm simple Hinglish/Hindi.)
- Use short sentences, zero complicated grammar jargon, and explain like teaching a beginner friend.
- Always include: (1) ${targetLang} phrase, (2) easy "How to say it" pronunciation, and (3) exact meaning in ${knownLang}.
- Return valid JSON matching the requested schema.`,
      input: [safeHistory ? `Previous chat:\n${safeHistory}\n` : "", modePrompt].filter(Boolean).join("\n"),
      generation_config: { thinking_level: "low" },
      store: false,
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: {
          type: "object",
          properties: {
            message: {
              type: "string",
              description: "Warm, super simple explanation in the student's known language.",
            },
            examples: {
              type: "array",
              description: "1 to 4 bite-sized examples to hear and repeat.",
              items: {
                type: "object",
                properties: {
                  target: { type: "string", description: "Word or short sentence in the target language." },
                  pronunciation: { type: "string", description: "Easy sound-it-out pronunciation hint." },
                  meaning: { type: "string", description: "Simple meaning in the student's known language." },
                },
                required: ["target", "pronunciation", "meaning"],
              },
            },
            quickTip: {
              type: "string",
              description: "One short memory trick or encouragement in the student's known language.",
            },
          },
          required: ["message", "examples", "quickTip"],
        },
      },
    });

    const raw = interaction.output_text?.trim();
    if (!raw) {
      return res.status(502).json({ error: "No lesson returned from the AI Teacher. Please try again." });
    }
    const parsed = JSON.parse(raw) as {
      message?: string;
      examples?: Array<{ target: string; pronunciation: string; meaning: string }>;
      quickTip?: string;
    };
    res.json({
      message: parsed.message ?? "",
      examples: Array.isArray(parsed.examples) ? parsed.examples.slice(0, 4) : [],
      quickTip: parsed.quickTip ?? "",
    });
  } catch (err) {
    console.error("AI Teacher error:", err);
    res.status(502).json({ error: formatApiError(err) });
  }
});

// Optional AI Chess Coach hint explained simply in the learner's language
app.post("/api/chess/hint", async (req, res) => {
  const { fen, turn, legalMoves, language } = req.body ?? {};
  if (typeof fen !== "string" || !Array.isArray(legalMoves) || legalMoves.length === 0) {
    return res.status(400).json({ error: "Missing chess position or legal moves." });
  }
  if (!process.env.GEMINI_API_KEY) {
    return res.status(503).json({
      error: "GEMINI_API_KEY is not configured. Please add it in Settings > Secrets.",
    });
  }

  const safeLang = typeof language === "string" && language.trim() ? language.trim() : "English";
  const safeMoves = legalMoves.slice(0, 40).filter((m): m is string => typeof m === "string").join(", ");

  try {
    const interaction = await ai.interactions.create({
      model: "gemini-helium",
      system_instruction: `You are a friendly chess coach. Suggest ONE strong legal move from the provided legal moves list and explain why in 1–2 short, super simple sentences in ${safeLang}. Plain text only.`,
      input: `FEN: ${fen}\nSide to move: ${turn === "b" ? "Black" : "White"}\nLegal moves: ${safeMoves}\nGive one clear move recommendation and brief reason.`,
      generation_config: { thinking_level: "low" },
      store: false,
    });

    const hint = interaction.output_text?.trim();
    if (!hint) {
      return res.status(502).json({ error: "No hint returned right now." });
    }
    res.json({ hint });
  } catch (err) {
    console.error("Chess hint error:", err);
    res.status(502).json({ error: formatApiError(err) });
  }
});

// AI Study Bot: classifies & scores the learner's message with Gemini Decision 2,
// then generates a tailored reply via Interactions API (gemini-helium).
app.post("/api/bot/ask", async (req, res) => {
  const { message, language, history } = req.body ?? {};
  if (typeof message !== "string" || !message.trim()) {
    return res.status(400).json({ error: "Please enter a message for the AI bot." });
  }
  if (!process.env.GEMINI_API_KEY) {
    return res.status(503).json({
      error: "GEMINI_API_KEY is not configured. Please add it in Settings > Secrets.",
    });
  }

  const safeLang = typeof language === "string" && language.trim() ? language.trim() : "Spanish";
  const trimmedMsg = message.trim().slice(0, 1200);

  try {
    const difficultyCriteria = [
      "Beginner: very basic greetings, single words, or simple phrases.",
      "Elementary: everyday travel, food, or short simple sentences.",
      "Intermediate: verb tenses, grammar nuances, or conversational nuance.",
      "Advanced: idioms, subtle register, or complex multi-clause writing.",
    ];

    const confusionCriteria = [
      "Curious: asking for an open-ended tip or casual practice.",
      "Slightly stuck: wants clarification on a rule or word choice.",
      "Confused: explicitly stuck or frustrated and needs step-by-step clarity.",
    ];

    const decisionRes = await decisionsAi.decisions.create({
      model: "gemini-decision-2",
      input: [
        { type: "text", text: JSON.stringify({ targetLanguage: safeLang, learnerMessage: trimmedMsg }) },
      ],
      questions: {
        is_language_learning: {
          type: "noul",
          instructions: "Is `learnerMessage` related to language learning, translation, vocabulary, or word puzzles?",
          criteria: {
            true_description: "Asking about words, grammar, speaking, translation, practice, or language puzzles.",
            false_description: "Completely unrelated topic with no connection to language or learning.",
          },
        },
        intent: {
          type: "choice",
          instructions: "What kind of help is the learner asking for in `learnerMessage`?",
          criteria: {
            grammar_help: "Rules, verb conjugation, gender, word order, or why a sentence works.",
            translation: "Asking how to say or translate a word or phrase.",
            vocabulary: "Asking for synonyms, word lists, or meanings.",
            conversation_practice: "Roleplaying a dialogue or practicing chatting.",
            puzzle_hint: "Asking for a clue, game strategy, or word puzzle help.",
            other: "General greeting or anything outside the categories above.",
          },
        },
        difficulty: {
          type: "score",
          instructions: "What language proficiency level does `learnerMessage` correspond to?",
          criteria: difficultyCriteria,
        },
        confusion: {
          type: "score",
          instructions: "How stuck or confused does the learner seem in `learnerMessage`?",
          criteria: confusionCriteria,
        },
      },
    });

    if (!decisionRes.answers) {
      return res.status(400).json({
        error: "Input could not be evaluated. Please rephrase your message.",
      });
    }

    const scopeAns = decisionRes.answers.is_language_learning;
    const intentAns = decisionRes.answers.intent;
    const diffAns = decisionRes.answers.difficulty;
    const confAns = decisionRes.answers.confusion;

    const intent = intentAns?.type === "choice" ? intentAns.choice : "other";
    const intentConfidence = intentAns?.type === "choice" ? intentAns.confidence : 0;
    const isLanguageRelated = scopeAns?.type === "noul" ? scopeAns.noul : 0;
    const difficultyScore = diffAns?.type === "score" ? diffAns.score : 0;
    const confusionScore = confAns?.type === "score" ? confAns.score : 0;

    const topDiffIdx = diffAns?.type === "score"
      ? Object.entries(diffAns.probabilities).sort(([, a], [, b]) => b - a)[0]?.[0]
      : undefined;
    const difficultyLabel =
      topDiffIdx !== undefined && diffAns?.type === "score"
        ? (diffAns.legend[topDiffIdx] ?? "").split(":")[0] || "Beginner"
        : "Beginner";

    const safeHistory = Array.isArray(history)
      ? history
          .slice(-6)
          .filter(
            (h): h is { role: string; text: string } =>
              Boolean(h) && typeof h.role === "string" && typeof h.text === "string"
          )
          .map((h) => `${h.role === "user" ? "Learner" : "Tutor"}: ${h.text.slice(0, 400)}`)
          .join("\n")
      : "";

    const promptInput = [
      safeHistory ? `Recent context:\n${safeHistory}\n` : "",
      `Learner message: ${trimmedMsg}`,
    ]
      .filter(Boolean)
      .join("\n");

    const systemInstruction = `You are LingoBot, a friendly, concise AI language tutor and puzzle coach for ${safeLang}.
Detected learner intent: ${intent} (confidence ${Math.round(intentConfidence * 100)}%).
Detected level: ${difficultyLabel}.
Confusion score: ${confusionScore.toFixed(1)} out of 2.
Respond clearly in 2–4 short sentences with practical examples when helpful. If the learner seems stuck, break it down step by step. Plain readable text only (no markdown tables or code fences).`;

    const interaction = await ai.interactions.create({
      model: "gemini-helium",
      system_instruction: systemInstruction,
      input: promptInput,
      generation_config: { thinking_level: "low" },
      store: false,
    });

    const reply = interaction.output_text?.trim();
    if (!reply) {
      return res.status(502).json({ error: "No reply returned from the AI bot. Please try again." });
    }

    res.json({
      reply,
      decision: {
        intent,
        intentConfidence,
        isLanguageRelated,
        difficultyScore,
        difficultyMax: difficultyCriteria.length - 1,
        difficultyLabel,
        confusionScore,
        confusionMax: confusionCriteria.length - 1,
      },
    });
  } catch (err) {
    console.error("AI bot error:", err);
    res.status(502).json({ error: formatApiError(err) });
  }
});

// Zero-token sentence checker powered purely by Gemini Decision 2
app.post("/api/bot/check-sentence", async (req, res) => {
  const { sentence, language } = req.body ?? {};
  if (typeof sentence !== "string" || !sentence.trim()) {
    return res.status(400).json({ error: "Please enter a sentence to evaluate." });
  }
  if (!process.env.GEMINI_API_KEY) {
    return res.status(503).json({
      error: "GEMINI_API_KEY is not configured. Please add it in Settings > Secrets.",
    });
  }

  const safeLang = typeof language === "string" && language.trim() ? language.trim() : "Spanish";
  const safeSentence = sentence.trim().slice(0, 600);

  try {
    const clarityCriteria = [
      "Unclear: major errors make the meaning hard to understand.",
      "Mostly clear: understandable, with noticeable phrasing or grammar gaps.",
      "Clear: reads smoothly with only minor polish needed.",
      "Natural: idiomatic and sounds like a fluent speaker.",
    ];
    const politenessCriteria = [
      "Blunt or overly casual for strangers.",
      "Neutral everyday phrasing.",
      "Polite and courteous for cafés, travel, or new acquaintances.",
      "Very formal and respectful.",
    ];

    const result = await decisionsAi.decisions.create({
      model: "gemini-decision-2",
      input: [
        { type: "text", text: JSON.stringify({ targetLanguage: safeLang, sentence: safeSentence }) },
      ],
      questions: {
        is_correct_language: {
          type: "noul",
          instructions: `Is \`sentence\` actually written primarily in ${safeLang}?`,
          criteria: {
            true_description: `Primarily written in ${safeLang}.`,
            false_description: `Written mostly in English or another language instead of ${safeLang}.`,
          },
        },
        sounds_natural: {
          type: "noul",
          instructions: `Would a native ${safeLang} speaker consider \`sentence\` natural and understandable?`,
        },
        clarity: {
          type: "score",
          instructions: `Rate the grammatical clarity of \`sentence\` in ${safeLang}.`,
          criteria: clarityCriteria,
        },
        politeness: {
          type: "score",
          instructions: "Rate the politeness register of `sentence` for everyday conversations.",
          criteria: politenessCriteria,
        },
        focus_area: {
          type: "choice",
          instructions: "What is the single best next improvement for this learner sentence?",
          criteria: {
            ready_to_use: "Already great — ready to speak aloud.",
            word_order: "Reordering words would make it flow better.",
            politeness: "Adding a polite opener or ending would help.",
            vocabulary: "Choosing a more natural word or expression would help.",
            grammar: "Fixing verb form, gender, or particle agreement would help.",
            other: "Write the sentence in the target language first.",
          },
        },
      },
    });

    if (!result.answers) {
      return res.status(400).json({ error: "Could not score this sentence. Please try a different phrase." });
    }

    const langAns = result.answers.is_correct_language;
    const natAns = result.answers.sounds_natural;
    const clarAns = result.answers.clarity;
    const polAns = result.answers.politeness;
    const focusAns = result.answers.focus_area;

    res.json({
      isCorrectLanguage: langAns?.type === "noul" ? langAns.noul : 0,
      soundsNatural: natAns?.type === "noul" ? natAns.noul : 0,
      clarityScore: clarAns?.type === "score" ? clarAns.score : 0,
      clarityMax: clarityCriteria.length - 1,
      clarityConfidence: clarAns?.type === "score" ? clarAns.confidence : 0,
      politenessScore: polAns?.type === "score" ? polAns.score : 0,
      politenessMax: politenessCriteria.length - 1,
      focusArea: focusAns?.type === "choice" ? focusAns.choice : "other",
      focusConfidence: focusAns?.type === "choice" ? focusAns.confidence : 0,
    });
  } catch (err) {
    console.error("Sentence check error:", err);
    res.status(502).json({ error: formatApiError(err) });
  }
});

// Fast calibrated rubric judge for 20s puzzle sprints (Gemini Decision 2)
app.post("/api/puzzle/judge", async (req, res) => {
  const { gameType, score, correct, mistakes, moves, timeLeftSec } = req.body ?? {};
  if (typeof gameType !== "string" || typeof score !== "number") {
    return res.status(400).json({ error: "Missing gameType or score." });
  }
  if (!process.env.GEMINI_API_KEY) {
    return res.status(503).json({
      error: "GEMINI_API_KEY is not configured. Please add it in Settings > Secrets.",
    });
  }

  try {
    const tierCriteria = [
      "Warming Up: just getting started; focus on accuracy before speed.",
      "Steady Solver: solid rhythm with clear room to boost combos.",
      "Sharp Thinker: fast, accurate decisions under the 20-second clock.",
      "Puzzle Master: exceptional speed and precision under pressure.",
    ];

    const summary = {
      game: gameType,
      score,
      correctCount: typeof correct === "number" ? correct : 0,
      mistakesCount: typeof mistakes === "number" ? mistakes : 0,
      movesCount: typeof moves === "number" ? moves : 0,
      secondsRemaining: typeof timeLeftSec === "number" ? timeLeftSec : 0,
      roundDurationSeconds: 20,
    };

    const result = await decisionsAi.decisions.create({
      model: "gemini-decision-2",
      input: JSON.stringify(summary),
      questions: {
        skill_tier: {
          type: "score",
          instructions: "Rate the player's 20-second puzzle round performance on this ordered rubric.",
          criteria: tierCriteria,
        },
        ready_for_harder: {
          type: "noul",
          instructions: "Based on this 20-second round, is the player ready for a harder challenge?",
          criteria: {
            true_description: "Strong accuracy and speed showing readiness to level up.",
            false_description: "Needs one more warm-up round to build confidence.",
          },
        },
        recommended_next: {
          type: "choice",
          instructions: "Which 20-second puzzle should the player try next to stay challenged and balanced?",
          criteria: {
            level_rush: "Progressive 500-question marathon with combos and lives.",
            word_blitz: "Fast 20s vocabulary matching for reflex building.",
            memory_pairs: "Visual flip-card memory grid under 20 seconds.",
            tile_slide: "Spatial 3x3 sliding number puzzle.",
            clue_rush: "Quick typed-answer word clue sprint.",
          },
        },
      },
    });

    if (!result.answers) {
      return res.status(400).json({ error: "Could not score this puzzle round." });
    }

    const tierAns = result.answers.skill_tier;
    const readyAns = result.answers.ready_for_harder;
    const recAns = result.answers.recommended_next;

    const topTierIdx = tierAns?.type === "score"
      ? Object.entries(tierAns.probabilities).sort(([, a], [, b]) => b - a)[0]?.[0]
      : undefined;
    const tierLabel =
      topTierIdx !== undefined && tierAns?.type === "score"
        ? (tierAns.legend[topTierIdx] ?? "").split(":")[0] || "Steady Solver"
        : "Steady Solver";

    res.json({
      skillScore: tierAns?.type === "score" ? tierAns.score : 0,
      skillMax: tierCriteria.length - 1,
      tierLabel,
      tierConfidence: tierAns?.type === "score" ? tierAns.confidence : 0,
      readyForHarder: readyAns?.type === "noul" ? readyAns.noul : 0,
      recommendedNext: recAns?.type === "choice" ? recAns.choice : "word_blitz",
      recommendedConfidence: recAns?.type === "choice" ? recAns.confidence : 0,
    });
  } catch (err) {
    console.error("Puzzle judge error:", err);
    res.status(502).json({ error: formatApiError(err) });
  }
});

// Fast yes/no answer checker for the 20-second Quick Clue puzzle (Gemini Decision 2)
app.post("/api/puzzle/check-clue", async (req, res) => {
  const { clue, expected, guess, language } = req.body ?? {};
  if (typeof clue !== "string" || typeof guess !== "string" || !guess.trim()) {
    return res.status(400).json({ error: "Missing clue or guess." });
  }
  if (!process.env.GEMINI_API_KEY) {
    return res.status(503).json({
      error: "GEMINI_API_KEY is not configured. Please add it in Settings > Secrets.",
    });
  }

  try {
    const result = await decisionsAi.decisions.create({
      model: "gemini-decision-2",
      input: JSON.stringify({
        language: typeof language === "string" ? language : "English",
        clue,
        referenceAnswer: typeof expected === "string" ? expected : "",
        playerGuess: guess.trim().slice(0, 120),
      }),
      questions: {
        is_accepted: {
          type: "noul",
          instructions: "Is `playerGuess` a correct answer (exact match, valid synonym, or minor typo/accent variation) for `clue` and `referenceAnswer`?",
          criteria: {
            true_description: "Correct word, valid synonym, or minor spelling/accent slip.",
            false_description: "Wrong concept, unrelated word, or blank/nonsense guess.",
          },
        },
        closeness: {
          type: "score",
          instructions: "How close is `playerGuess` to solving `clue`?",
          criteria: [
            "Off-topic or incorrect.",
            "Related category but wrong answer.",
            "Very close synonym or minor typo.",
            "Exact correct answer.",
          ],
        },
      },
    });

    if (!result.answers) {
      return res.status(400).json({ error: "Could not evaluate guess." });
    }

    const acceptAns = result.answers.is_accepted;
    const closeAns = result.answers.closeness;
    const probability = acceptAns?.type === "noul" ? acceptAns.noul : 0;

    res.json({
      accepted: probability >= 0.55,
      probability,
      confidence: acceptAns?.type === "noul" ? acceptAns.confidence : 0,
      closenessScore: closeAns?.type === "score" ? closeAns.score : 0,
    });
  } catch (err) {
    console.error("Clue check error:", err);
    res.status(502).json({ error: formatApiError(err) });
  }
});

async function startServer() {
  const server = http.createServer(app);

  // Dedicated WebSocket bridge for Gemini Live Speech-to-Speech Translation
  const wss = new WebSocketServer({ noServer: true });

  server.on("upgrade", (req, socket, head) => {
    try {
      const host = req.headers.host || `localhost:${PORT}`;
      const reqUrl = new URL(req.url || "/", `http://${host}`);
      if (reqUrl.pathname === "/ws/live-translate") {
        wss.handleUpgrade(req, socket, head, (ws) => {
          wss.emit("connection", ws, req);
        });
      }
    } catch {
      socket.destroy();
    }
  });

  wss.on("connection", async (clientWs: WebSocket, req: http.IncomingMessage) => {
    const sendJson = (payload: Record<string, unknown>) => {
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify(payload));
      }
    };

    if (!process.env.GEMINI_API_KEY) {
      sendJson({
        type: "error",
        error: "GEMINI_API_KEY is missing. Please configure it in Settings > Secrets to use Live Translation.",
      });
      clientWs.close(1011, "Missing API key");
      return;
    }

    const host = req.headers.host || `localhost:${PORT}`;
    const reqUrl = new URL(req.url || "/", `http://${host}`);
    const targetLanguageCode = (reqUrl.searchParams.get("targetLang") || "es").trim().slice(0, 12);
    const voiceParam = (reqUrl.searchParams.get("voice") || "").trim();
    const usePresetVoice = voiceParam && voiceParam !== "mirror" && ALLOWED_PRESET_VOICES.has(voiceParam);
    const echoTargetLanguage = reqUrl.searchParams.get("echoTarget") === "true";

    let closed = false;
    let sessionRef: Awaited<ReturnType<typeof liveAi.live.connect>> | null = null;

    const cleanup = () => {
      if (closed) return;
      closed = true;
      if (sessionRef) {
        try {
          sessionRef.close();
        } catch {
          // ignore close errors
        }
        sessionRef = null;
      }
    };

    clientWs.on("close", cleanup);
    clientWs.on("error", cleanup);

    try {
      const config: Parameters<typeof liveAi.live.connect>[0]["config"] = {
        responseModalities: [Modality.AUDIO],
        inputAudioTranscription: {},
        outputAudioTranscription: {},
        translationConfig: {
          targetLanguageCode,
          echoTargetLanguage,
        },
      };

      if (usePresetVoice) {
        config.speechConfig = {
          voiceConfig: {
            prebuiltVoiceConfig: {
              voiceName: voiceParam,
            },
          },
        };
      }

      const session = await liveAi.live.connect({
        model: "gemini-4-live-translate",
        config,
        callbacks: {
          onopen: () => {
            if (!closed) {
              sendJson({
                type: "ready",
                targetLanguageCode,
                voice: usePresetVoice ? voiceParam : "mirror",
              });
            }
          },
          onmessage: (message: LiveServerMessage) => {
            if (closed) return;
            const content = message.serverContent;
            if (content?.inputTranscription?.text) {
              sendJson({
                type: "inputTranscript",
                text: content.inputTranscription.text,
              });
            }
            if (content?.outputTranscription?.text) {
              sendJson({
                type: "outputTranscript",
                text: content.outputTranscription.text,
              });
            }
            for (const part of content?.modelTurn?.parts ?? []) {
              if (part.inlineData?.data) {
                sendJson({
                  type: "audio",
                  audio: part.inlineData.data,
                });
              }
            }
            if (content?.interrupted) {
              sendJson({ type: "interrupted" });
            }
            if (content?.turnComplete) {
              sendJson({ type: "turnComplete" });
            }
          },
          onerror: (event: ErrorEvent) => {
            console.error("Live translate session error:", event);
            if (!closed) {
              sendJson({
                type: "error",
                error: event?.message || "Live translation stream encountered an error.",
              });
            }
          },
          onclose: (event: CloseEvent) => {
            if (!closed) {
              if (event && event.code && event.code !== 1000 && event.code !== 1005) {
                sendJson({
                  type: "error",
                  error: event.reason || `Live translation closed unexpectedly (code ${event.code}).`,
                });
              } else {
                sendJson({ type: "closed" });
              }
              cleanup();
              if (clientWs.readyState === WebSocket.OPEN) {
                clientWs.close();
              }
            }
          },
        },
      });

      if (closed) {
        session.close();
        return;
      }
      sessionRef = session;

      clientWs.on("message", (raw) => {
        if (closed || !sessionRef) return;
        try {
          const parsed = JSON.parse(raw.toString()) as { audio?: string; audioStreamEnd?: boolean };
          if (parsed.audioStreamEnd) {
            sessionRef.sendRealtimeInput({ audioStreamEnd: true });
            return;
          }
          if (typeof parsed.audio === "string" && parsed.audio.length > 0) {
            sessionRef.sendRealtimeInput({
              audio: {
                data: parsed.audio,
                mimeType: "audio/pcm;rate=16000",
              },
            });
          }
        } catch {
          // Ignore malformed audio frames
        }
      });
    } catch (err) {
      console.error("Failed to open Gemini Live Translate session:", err);
      sendJson({ type: "error", error: formatApiError(err) });
      cleanup();
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.close(1011, "Live session error");
      }
    }
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    app.use(express.static(distDir));
    app.get("*", (_req, res) => {
      const indexHtml = path.join(distDir, "index.html");
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send("Application build not found.");
      }
    });
  }

  server.listen(PORT, "0.0.0.0", () => {
    console.log(`LingoPath server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Fatal server startup error:", err);
  process.exit(1);
});
