import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  GraduationCap,
  Loader2,
  Mic,
  MicOff,
  Send,
  Square,
  Turtle,
  Volume2,
  VolumeX,
} from "lucide-react";
import { COURSES } from "../data/courses";
import { KNOWN_LANGUAGE_OPTIONS, getLanguageMeta } from "../data/practiceLevels";
import type { Course, CourseId, KnownLangId } from "../types/learning";
import { speakText } from "../utils/audio";

interface AITeacherViewProps {
  course: Course;
  knownLangId: KnownLangId;
  onSelectKnownLang: (id: KnownLangId) => void;
  onSelectCourse: (id: CourseId) => void;
  onOpenPractice: () => void;
}

interface TeacherExample {
  target: string;
  pronunciation: string;
  meaning: string;
}

interface TeacherMessage {
  id: string;
  role: "student" | "teacher";
  text: string;
  examples?: TeacherExample[];
  quickTip?: string;
}

type TeachMode = "zero" | "word" | "ask";

const EASY_TOPICS = [
  "Hello, Thank you, Bye",
  "How to order water & food",
  "Numbers 1 to 5",
  "How to introduce myself",
  "Asking for help simply",
];

interface SpeechRecLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
}

export function AITeacherView({
  course,
  knownLangId,
  onSelectKnownLang,
  onSelectCourse,
  onOpenPractice,
}: AITeacherViewProps) {
  const knownMeta = getLanguageMeta(knownLangId);
  const [mode, setMode] = useState<TeachMode>("zero");
  const [autoSpeak, setAutoSpeak] = useState(true);
  const [slowVoice, setSlowVoice] = useState(false);
  const [speakingMsgId, setSpeakingMsgId] = useState<string | null>(null);
  const [listeningMic, setListeningMic] = useState(false);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [messages, setMessages] = useState<TeacherMessage[]>([
    {
      id: "intro",
      role: "teacher",
      text: `Welcome! I am your speaking AI Teacher. I explain ${course.name} out loud simply in ${knownMeta.name} — tap Listen on any lesson, or speak into the mic button to ask me anything.`,
    },
  ]);

  const bottomRef = useRef<HTMLDivElement | null>(null);
  const recRef = useRef<SpeechRecLike | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  const stopSpeaking = useCallback(() => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setSpeakingMsgId(null);
  }, []);

  useEffect(() => {
    return () => {
      stopSpeaking();
      if (recRef.current) {
        try {
          recRef.current.stop();
        } catch {
          // ignore
        }
      }
    };
  }, [stopSpeaking]);

  // Speaks the teacher's explanation in the learner's known language, then reads target examples aloud!
  const speakTeacherMessage = useCallback(
    (msg: TeacherMessage) => {
      if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
      stopSpeaking();
      setSpeakingMsgId(msg.id);

      const rate = slowVoice ? 0.72 : 0.94;
      const voices = window.speechSynthesis.getVoices();
      const pickVoice = (bcp47: string) => {
        const prefix = bcp47.split("-")[0].toLowerCase();
        return voices.find((v) => v.lang.toLowerCase().startsWith(prefix)) ?? null;
      };

      const queue: Array<{ text: string; lang: string; rate: number }> = [
        { text: msg.text, lang: knownMeta.speechLang, rate },
      ];
      if (msg.examples && msg.examples.length > 0) {
        for (const ex of msg.examples) {
          queue.push({ text: ex.target, lang: course.speechLang, rate: slowVoice ? 0.65 : 0.88 });
          queue.push({ text: ex.meaning, lang: knownMeta.speechLang, rate });
        }
      }
      if (msg.quickTip) {
        queue.push({ text: msg.quickTip, lang: knownMeta.speechLang, rate });
      }

      let idx = 0;
      const speakNext = () => {
        if (idx >= queue.length) {
          setSpeakingMsgId(null);
          return;
        }
        const chunk = queue[idx++];
        const utter = new SpeechSynthesisUtterance(chunk.text);
        utter.lang = chunk.lang;
        utter.rate = chunk.rate;
        const matched = pickVoice(chunk.lang);
        if (matched) utter.voice = matched;
        utter.onend = () => speakNext();
        utter.onerror = () => setSpeakingMsgId(null);
        window.speechSynthesis.speak(utter);
      };
      speakNext();
    },
    [course.speechLang, knownMeta.speechLang, slowVoice, stopSpeaking]
  );

  const askTeacher = async (topicText: string, overrideMode?: TeachMode) => {
    const clean = topicText.trim();
    if (!clean || loading) return;
    stopSpeaking();
    const activeMode = overrideMode ?? mode;
    setError(null);
    setInput("");

    const studentMsg: TeacherMessage = {
      id: `s-${Date.now()}`,
      role: "student",
      text: clean,
    };
    const nextHistory = [...messages, studentMsg];
    setMessages(nextHistory);
    setLoading(true);

    try {
      const res = await fetch("/api/teacher/teach", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          knownLanguage: knownMeta.name,
          targetLanguage: course.name,
          mode: activeMode,
          topic: clean,
          history: nextHistory.slice(-6).map((m) => ({
            role: m.role === "student" ? "user" : "assistant",
            text: m.text,
          })),
        }),
      });
      const data = (await res.json()) as {
        message?: string;
        examples?: TeacherExample[];
        quickTip?: string;
        error?: string;
      };
      if (!res.ok || !data.message) {
        setError(data.error || "Could not load your lesson. Please try again.");
      } else {
        const teacherMsg: TeacherMessage = {
          id: `t-${Date.now()}`,
          role: "teacher",
          text: data.message!,
          examples: data.examples ?? [],
          quickTip: data.quickTip,
        };
        setMessages((prev) => [...prev, teacherMsg]);
        if (autoSpeak) {
          speakTeacherMessage(teacherMsg);
        }
      }
    } catch {
      setError("Network error talking to the AI Teacher.");
    } finally {
      setLoading(false);
    }
  };

  const toggleMicInput = () => {
    if (listeningMic && recRef.current) {
      try {
        recRef.current.stop();
      } catch {
        // ignore
      }
      setListeningMic(false);
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecLike;
      webkitSpeechRecognition?: new () => SpeechRecLike;
    };
    const Ctor = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!Ctor) {
      setError("Voice input is not supported in this browser. Try Chrome or type your question below.");
      return;
    }

    setError(null);
    stopSpeaking();
    const rec = new Ctor();
    rec.lang = knownMeta.speechLang;
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    recRef.current = rec;

    rec.onresult = (ev) => {
      const transcript = ev.results?.[0]?.[0]?.transcript?.trim();
      if (transcript) {
        void askTeacher(transcript, "ask");
      }
    };
    rec.onerror = (ev) => {
      if (ev.error === "not-allowed") {
        setError("Microphone access denied. Please allow microphone permissions.");
      }
      setListeningMic(false);
    };
    rec.onend = () => {
      setListeningMic(false);
    };

    try {
      rec.start();
      setListeningMic(true);
    } catch {
      setListeningMic(false);
    }
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Header with Auto-Speak & Dual Language Pair */}
      <div className="rounded-2xl bg-white border border-[#e3eae6] p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 rounded-2xl bg-[#eef9e4] border border-[#c6ec9f] flex items-center justify-center shrink-0">
              <GraduationCap className="w-8 h-8 text-[#46a302]" />
            </div>
            <div>
              <h1 className="font-display text-2xl font-extrabold text-[#18221e] tracking-tight">
                Speaking AI Teacher
              </h1>
              <p className="text-sm text-[#586a61] mt-0.5">
                Bol kar samjhaye · {knownMeta.name} → {course.name}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                if (autoSpeak) stopSpeaking();
                setAutoSpeak((v) => !v);
              }}
              className={`btn-tactile px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                autoSpeak ? "btn-leaf" : "btn-neutral"
              }`}
            >
              {autoSpeak ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
              {autoSpeak ? "Auto-Speak On" : "Auto-Speak Off"}
            </button>
            <button
              type="button"
              onClick={() => setSlowVoice((s) => !s)}
              className={`btn-tactile px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                slowVoice ? "btn-sky" : "btn-neutral"
              }`}
            >
              <Turtle className="w-4 h-4" />
              {slowVoice ? "Slow Voice" : "Normal Speed"}
            </button>
            <button
              type="button"
              onClick={onOpenPractice}
              className="btn-tactile btn-neutral px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
            >
              1000 Levels
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Language Pair Selector */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-4 border-t border-[#ebf0ed]">
          <label className="space-y-1 block">
            <span className="text-xs font-bold text-[#52655c]">
              Language I understand (Samajh aati hai)
            </span>
            <select
              value={knownLangId}
              onChange={(e) => {
                stopSpeaking();
                onSelectKnownLang(e.target.value as KnownLangId);
              }}
              className="w-full rounded-xl border-2 border-[#d6e0db] bg-[#f9fbfa] px-3.5 py-2.5 text-sm font-bold text-[#18221e] focus:outline-none focus:border-[#58cc02]"
            >
              {KNOWN_LANGUAGE_OPTIONS.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.shortTag} · {l.name} ({l.nativeName})
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1 block">
            <span className="text-xs font-bold text-[#52655c]">
              Language I want to learn (Seekhni hai)
            </span>
            <select
              value={course.id}
              onChange={(e) => {
                stopSpeaking();
                onSelectCourse(e.target.value as CourseId);
              }}
              className="w-full rounded-xl border-2 border-[#d6e0db] bg-[#f9fbfa] px-3.5 py-2.5 text-sm font-bold text-[#18221e] focus:outline-none focus:border-[#1cb0f6]"
            >
              {COURSES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.shortTag} · {c.name} ({c.nativeName})
                </option>
              ))}
            </select>
          </label>
        </div>

        {/* Mode Tabs */}
        <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[#ebf1ee]" role="tablist">
          {(
            [
              { id: "zero", label: "Start from Zero" },
              { id: "word", label: "Word by Word" },
              { id: "ask", label: "Ask Simply" },
            ] as { id: TeachMode; label: string }[]
          ).map((m) => (
            <button
              key={m.id}
              type="button"
              role="tab"
              aria-selected={mode === m.id}
              onClick={() => setMode(m.id)}
              className={`px-3.5 py-2 rounded-lg text-xs sm:text-sm font-bold whitespace-nowrap cursor-pointer ${
                mode === m.id ? "bg-white text-[#18221e] shadow-sm" : "text-[#586a61]"
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>

      {/* Speaking Classroom Chat */}
      <div className="rounded-2xl bg-white border border-[#e3eae6] overflow-hidden flex flex-col min-h-[480px]">
        <div className="flex-1 p-5 space-y-5 overflow-y-auto max-h-[500px]">
          {messages.map((msg) => {
            const isSpeakingThis = speakingMsgId === msg.id;
            return (
              <div
                key={msg.id}
                className={`flex flex-col ${
                  msg.role === "student" ? "items-end" : "items-start"
                }`}
              >
                <div
                  className={`max-w-[92%] sm:max-w-[85%] rounded-2xl px-5 py-4 text-sm sm:text-base leading-relaxed space-y-4 ${
                    msg.role === "student"
                      ? "bg-[#1cb0f6] text-white font-semibold"
                      : "bg-[#f6faf8] text-[#18221e] border border-[#e2eae6]"
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <p>{msg.text}</p>
                    {msg.role === "teacher" && (
                      <button
                        type="button"
                        onClick={() =>
                          isSpeakingThis ? stopSpeaking() : speakTeacherMessage(msg)
                        }
                        aria-label={isSpeakingThis ? "Stop speaking" : "Listen to teacher"}
                        className={`btn-tactile px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer ${
                          isSpeakingThis ? "btn-coral" : "btn-sky"
                        }`}
                      >
                        {isSpeakingThis ? (
                          <>
                            <Square className="w-3.5 h-3.5 fill-white" />
                            Stop
                          </>
                        ) : (
                          <>
                            <Volume2 className="w-3.5 h-3.5" />
                            Listen
                          </>
                        )}
                      </button>
                    )}
                  </div>

                  {msg.examples && msg.examples.length > 0 && (
                    <div className="space-y-2.5 pt-1">
                      {msg.examples.map((ex, idx) => (
                        <div
                          key={`${msg.id}-ex-${idx}`}
                          className="rounded-xl bg-white border border-[#dce6e0] p-3.5 flex items-center justify-between gap-3"
                        >
                          <div className="space-y-0.5 min-w-0">
                            <div className="text-base font-extrabold text-[#18221e]">
                              {ex.target}
                            </div>
                            <div className="text-xs font-semibold text-[#0e72a8]">
                              Say: {ex.pronunciation}
                            </div>
                            <div className="text-sm text-[#4e6057]">
                              Meaning: {ex.meaning}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                stopSpeaking();
                                speakText(ex.target, course.speechLang, 0.9);
                              }}
                              aria-label={`Listen to ${ex.target}`}
                              className="btn-tactile btn-sky p-2.5 rounded-xl cursor-pointer"
                            >
                              <Volume2 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                stopSpeaking();
                                speakText(ex.target, course.speechLang, 0.62);
                              }}
                              aria-label={`Listen slowly to ${ex.target}`}
                              className="btn-tactile btn-neutral p-2.5 rounded-xl text-[#0e93d1] cursor-pointer"
                            >
                              <Turtle className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {msg.quickTip && (
                    <div className="rounded-xl bg-[#eef9e4] border border-[#c6ec9f] px-3.5 py-2.5 text-xs sm:text-sm font-semibold text-[#2f6e02]">
                      Easy tip: {msg.quickTip}
                    </div>
                  )}
                </div>
              </div>
            );
          })}

          {loading && (
            <div className="flex items-center gap-2 text-sm font-semibold text-[#5a6d63]">
              <Loader2 className="w-4 h-4 animate-spin text-[#58cc02]" />
              <span>Preparing spoken lesson in {knownMeta.name}...</span>
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        {/* Starter Lessons */}
        <div className="px-5 pb-3 flex flex-wrap gap-2">
          {EASY_TOPICS.map((topic) => (
            <button
              key={topic}
              type="button"
              onClick={() => void askTeacher(topic, "zero")}
              className="text-xs font-bold text-[#2f5d10] bg-[#eef9e4] hover:bg-[#dff4cd] px-3 py-1.5 rounded-lg transition-colors cursor-pointer"
            >
              {topic}
            </button>
          ))}
        </div>

        {error && (
          <div className="mx-5 mb-3 rounded-xl bg-[#fff3f3] border border-[#f5c7c7] px-4 py-2.5 text-xs text-[#9c2222]">
            {error}
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void askTeacher(input);
          }}
          className="p-4 border-t border-[#ebf0ed] flex items-center gap-2.5"
        >
          <button
            type="button"
            onClick={toggleMicInput}
            aria-label={listeningMic ? "Stop listening" : "Ask by voice"}
            title="Speak your question"
            className={`btn-tactile p-3 rounded-xl cursor-pointer shrink-0 ${
              listeningMic ? "btn-coral" : "btn-sky"
            }`}
          >
            {listeningMic ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
          </button>
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={
              listeningMic
                ? `Listening in ${knownMeta.name}...`
                : `Speak or type in ${knownMeta.name} (or Hinglish)...`
            }
            className="flex-1 rounded-xl border border-[#d6e0db] bg-[#f9fbfa] px-4 py-3 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[#58cc02]"
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            className="btn-tactile btn-leaf px-5 py-3 rounded-xl text-sm font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Send className="w-4 h-4" />
            Teach Me
          </button>
        </form>
      </div>
    </div>
  );
}
