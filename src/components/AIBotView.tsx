import { useEffect, useRef, useState } from "react";
import { CheckCircle2, Loader2, Send, Sparkles } from "lucide-react";
import type { Course } from "../types/learning";

interface AIBotViewProps {
  course: Course;
  initialPrompt?: string | null;
  onConsumeInitialPrompt?: () => void;
}

interface DecisionMeta {
  intent: string;
  intentConfidence: number;
  isLanguageRelated: number;
  difficultyScore: number;
  difficultyMax: number;
  difficultyLabel: string;
  confusionScore: number;
  confusionMax: number;
}

interface ChatMessage {
  id: string;
  role: "user" | "bot";
  text: string;
  decision?: DecisionMeta;
}

interface SentenceScore {
  isCorrectLanguage: number;
  soundsNatural: number;
  clarityScore: number;
  clarityMax: number;
  clarityConfidence: number;
  politenessScore: number;
  politenessMax: number;
  focusArea: string;
  focusConfidence: number;
}

type BotMode = "chat" | "checker";

const INTENT_LABELS: Record<string, string> = {
  grammar_help: "Grammar help",
  translation: "Translation",
  vocabulary: "Vocabulary",
  conversation_practice: "Conversation",
  puzzle_hint: "Puzzle hint",
  other: "General",
};

const FOCUS_LABELS: Record<string, string> = {
  ready_to_use: "Ready to use",
  word_order: "Word order",
  politeness: "Politeness",
  vocabulary: "Word choice",
  grammar: "Grammar",
  other: "Try target language",
};

const STARTERS = [
  "Explain a simple trick to remember polite greetings.",
  "Quiz me with one quick café phrase to translate.",
  "Give me a strategy to beat the 20-second Memory Pairs puzzle.",
  "How do I ask for directions politely?",
];

export function AIBotView({
  course,
  initialPrompt,
  onConsumeInitialPrompt,
}: AIBotViewProps) {
  const [mode, setMode] = useState<BotMode>("chat");
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: "welcome",
      role: "bot",
      text: `Hi! I'm LingoBot, your ${course.name} tutor and 20s puzzle coach. Ask me a grammar question, practice chatting, or switch to Sentence Checker for an instant score.`,
    },
  ]);

  // Sentence checker state
  const [sentence, setSentence] = useState("");
  const [checkLoading, setCheckLoading] = useState(false);
  const [checkError, setCheckError] = useState<string | null>(null);
  const [scorecard, setScorecard] = useState<SentenceScore | null>(null);

  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  const sendMessage = async (rawText: string) => {
    const text = rawText.trim();
    if (!text || loading) return;
    setError(null);
    setInput("");
    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: "user",
      text,
    };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setLoading(true);

    try {
      const res = await fetch("/api/bot/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: text,
          language: course.name,
          history: nextHistory.slice(-6).map((m) => ({ role: m.role, text: m.text })),
        }),
      });
      const data = (await res.json()) as {
        reply?: string;
        decision?: DecisionMeta;
        error?: string;
      };
      if (!res.ok || !data.reply) {
        setError(data.error || "Unable to get a reply right now.");
      } else {
        setMessages((prev) => [
          ...prev,
          {
            id: `b-${Date.now()}`,
            role: "bot",
            text: data.reply!,
            decision: data.decision,
          },
        ]);
      }
    } catch {
      setError("Network error communicating with LingoBot.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialPrompt && initialPrompt.trim()) {
      setMode("chat");
      void sendMessage(initialPrompt);
      onConsumeInitialPrompt?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialPrompt]);

  const handleSentenceCheck = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sentence.trim() || checkLoading) return;
    setCheckLoading(true);
    setCheckError(null);
    setScorecard(null);
    try {
      const res = await fetch("/api/bot/check-sentence", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sentence: sentence.trim(),
          language: course.name,
        }),
      });
      const data = (await res.json()) as SentenceScore & { error?: string };
      if (!res.ok || data.error) {
        setCheckError(data.error || "Could not evaluate sentence.");
      } else {
        setScorecard(data);
      }
    } catch {
      setCheckError("Network error checking sentence.");
    } finally {
      setCheckLoading(false);
    }
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <div className="rounded-2xl bg-white border border-[#e3eae6] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <img
            src="/src/assets/images/mascot_guide_1798716028850.jpg"
            alt="LingoBot tutor guide"
            referrerPolicy="no-referrer"
            className="w-16 h-16 rounded-2xl object-cover border border-[#e6eee9] shrink-0"
          />
          <div>
            <h1 className="font-display text-2xl font-bold text-[#18221e] tracking-tight">
              LingoBot AI
            </h1>
            <p className="text-sm text-[#5b6d64] mt-0.5">
              {course.name} study bot · Smart intent routing & instant rubric scoring
            </p>
          </div>
        </div>

        <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#ebf1ee] shrink-0" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={mode === "chat"}
            onClick={() => setMode("chat")}
            className={`px-3.5 py-2 rounded-lg text-sm font-bold whitespace-nowrap cursor-pointer ${
              mode === "chat" ? "bg-white text-[#18221e] shadow-sm" : "text-[#586a61]"
            }`}
          >
            Chat Tutor
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "checker"}
            onClick={() => setMode("checker")}
            className={`px-3.5 py-2 rounded-lg text-sm font-bold whitespace-nowrap cursor-pointer ${
              mode === "checker" ? "bg-white text-[#18221e] shadow-sm" : "text-[#586a61]"
            }`}
          >
            Sentence Check
          </button>
        </div>
      </div>

      {/* Chat Tutor Mode */}
      {mode === "chat" && (
        <div className="rounded-2xl bg-white border border-[#e3eae6] overflow-hidden flex flex-col min-h-[500px]">
          <div className="flex-1 p-5 space-y-4 overflow-y-auto max-h-[440px]">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col ${
                  msg.role === "user" ? "items-end" : "items-start"
                }`}
              >
                <div
                  className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                    msg.role === "user"
                      ? "bg-[#1cb0f6] text-white font-medium"
                      : "bg-[#f3f7f5] text-[#18221e] border border-[#e4ece8]"
                  }`}
                >
                  {msg.text}
                </div>
                {msg.decision && (
                  <div className="mt-1.5 px-1 text-[11px] font-medium text-[#6c7e75] tabular-nums">
                    {INTENT_LABELS[msg.decision.intent] ?? msg.decision.intent} ({Math.round(msg.decision.intentConfidence * 100)}%) · {msg.decision.difficultyLabel} · Clarity help {msg.decision.confusionScore.toFixed(1)}/{msg.decision.confusionMax}
                  </div>
                )}
              </div>
            ))}
            {loading && (
              <div className="flex items-center gap-2 text-sm text-[#61736a]">
                <Loader2 className="w-4 h-4 animate-spin text-[#1cb0f6]" />
                <span>Analyzing and replying...</span>
              </div>
            )}
            <div ref={bottomRef} />
          </div>

          {/* Starter Prompts */}
          {messages.length <= 2 && (
            <div className="px-5 pb-3 flex flex-wrap gap-2">
              {STARTERS.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => void sendMessage(s)}
                  className="text-xs font-semibold text-[#315041] bg-[#f2f6f4] hover:bg-[#e5ede9] px-3 py-1.5 rounded-lg transition-colors cursor-pointer"
                >
                  {s}
                </button>
              ))}
            </div>
          )}

          {error && (
            <div className="mx-5 mb-3 rounded-xl bg-[#fff3f3] border border-[#f5c7c7] px-4 py-2.5 text-xs text-[#9f2323]">
              {error}
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessage(input);
            }}
            className="p-4 border-t border-[#ebf0ed] flex items-center gap-2.5"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={`Ask LingoBot anything about ${course.name} or puzzles...`}
              className="flex-1 rounded-xl border border-[#d6e0db] bg-[#f9fbfa] px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#1cb0f6]"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              aria-label="Send message"
              className="btn-tactile btn-leaf px-4 py-3 rounded-xl text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Send className="w-4 h-4" />
              Send
            </button>
          </form>
        </div>
      )}

      {/* Instant Sentence Rubric Checker (Pure Gemini Decision 2) */}
      {mode === "checker" && (
        <div className="rounded-2xl bg-white border border-[#e3eae6] p-6 space-y-6">
          <div className="space-y-1">
            <h2 className="font-display text-lg font-bold text-[#18221e]">
              Instant {course.name} Rubric Check
            </h2>
            <p className="text-sm text-[#5d6f66]">
              Get calibrated probabilities for language accuracy, naturalness, clarity, and politeness in one tap.
            </p>
          </div>

          <form onSubmit={handleSentenceCheck} className="space-y-3">
            <textarea
              value={sentence}
              onChange={(e) => setSentence(e.target.value)}
              rows={3}
              placeholder={`Write a sentence in ${course.name} (for example: ${course.units[0]?.grammarExample.target ?? ""})`}
              className="w-full rounded-xl border-2 border-[#d8e2dd] bg-[#f9fbfa] p-4 text-base font-medium focus:outline-none focus:border-[#1cb0f6] resize-none"
            />
            <button
              type="submit"
              disabled={checkLoading || !sentence.trim()}
              className="btn-tactile btn-sky px-6 py-3 rounded-xl text-sm font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {checkLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Scoring...
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  Score Sentence
                </>
              )}
            </button>
          </form>

          {checkError && (
            <div className="rounded-xl bg-[#fff3f3] border border-[#f5c7c7] px-4 py-3 text-sm text-[#9c2222]">
              {checkError}
            </div>
          )}

          {scorecard && (
            <div className="space-y-4 pt-2 border-t border-[#ebf0ed] animate-pop-in">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 tabular-nums">
                <div className="rounded-xl bg-[#f7faf8] border border-[#e5ece8] p-4">
                  <div className="text-xs font-bold text-[#64756d]">In {course.name}</div>
                  <div className="font-display text-2xl font-extrabold text-[#18221e] mt-1">
                    {Math.round(scorecard.isCorrectLanguage * 100)}%
                  </div>
                </div>
                <div className="rounded-xl bg-[#f7faf8] border border-[#e5ece8] p-4">
                  <div className="text-xs font-bold text-[#64756d]">Naturalness</div>
                  <div className="font-display text-2xl font-extrabold text-[#3d8c02] mt-1">
                    {Math.round(scorecard.soundsNatural * 100)}%
                  </div>
                </div>
                <div className="rounded-xl bg-[#f7faf8] border border-[#e5ece8] p-4">
                  <div className="text-xs font-bold text-[#64756d]">Clarity</div>
                  <div className="font-display text-2xl font-extrabold text-[#0e7ab0] mt-1">
                    {scorecard.clarityScore.toFixed(1)}/{scorecard.clarityMax}
                  </div>
                </div>
                <div className="rounded-xl bg-[#f7faf8] border border-[#e5ece8] p-4">
                  <div className="text-xs font-bold text-[#64756d]">Politeness</div>
                  <div className="font-display text-2xl font-extrabold text-[#c47200] mt-1">
                    {scorecard.politenessScore.toFixed(1)}/{scorecard.politenessMax}
                  </div>
                </div>
              </div>

              <div className="rounded-xl bg-[#eef9e4] border border-[#c5eb9e] p-4 flex items-center gap-3">
                <CheckCircle2 className="w-5 h-5 text-[#46a302] shrink-0" />
                <div className="text-sm text-[#2f6b02]">
                  Recommended next focus:{" "}
                  <strong className="font-bold">
                    {FOCUS_LABELS[scorecard.focusArea] ?? scorecard.focusArea}
                  </strong>{" "}
                  ({Math.round(scorecard.focusConfidence * 100)}% confidence)
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
