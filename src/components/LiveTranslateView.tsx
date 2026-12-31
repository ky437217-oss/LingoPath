import { useCallback, useEffect, useRef, useState } from "react";
import {
  Bookmark,
  Check,
  Mic,
  MicOff,
  Square,
  Trash2,
  Volume2,
  VolumeX,
} from "lucide-react";
import { LIVE_LANGUAGES, PRESET_VOICES } from "../data/courses";
import {
  float32ToPcm16Base64,
  pcm16Base64ToFloat32,
  speakText,
} from "../utils/audio";
import type { SavedTranslation } from "../types/learning";

interface LiveTranslateViewProps {
  defaultTargetLang: string;
  onSavePhrase: (entry: Omit<SavedTranslation, "id" | "savedAt">) => void;
}

interface TranscriptTurn {
  id: string;
  source: string;
  translated: string;
  targetLangCode: string;
  targetLangName: string;
  saved?: boolean;
}

type ConnectionState = "idle" | "connecting" | "live" | "error";

function resampleTo16k(input: Float32Array, sourceRate: number): Float32Array {
  if (sourceRate === 16000) return input;
  const ratio = sourceRate / 16000;
  const newLength = Math.round(input.length / ratio);
  const output = new Float32Array(newLength);
  for (let i = 0; i < newLength; i++) {
    const srcIdx = i * ratio;
    const low = Math.floor(srcIdx);
    const high = Math.min(low + 1, input.length - 1);
    const frac = srcIdx - low;
    output[i] = input[low] * (1 - frac) + input[high] * frac;
  }
  return output;
}

export function LiveTranslateView({
  defaultTargetLang,
  onSavePhrase,
}: LiveTranslateViewProps) {
  const [targetLang, setTargetLang] = useState(
    LIVE_LANGUAGES.some((l) => l.code === defaultTargetLang) ? defaultTargetLang : "es"
  );
  const [voice, setVoice] = useState("mirror");
  const [connState, setConnState] = useState<ConnectionState>("idle");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);
  const [speakerMuted, setSpeakerMuted] = useState(false);
  const [liveInput, setLiveInput] = useState("");
  const [liveOutput, setLiveOutput] = useState("");
  const [turns, setTurns] = useState<TranscriptTurn[]>([]);
  const [isSpeakingOut, setIsSpeakingOut] = useState(false);
  const [barLevels, setBarLevels] = useState<number[]>(() => Array(18).fill(0.14));

  // Refs for WebSocket & audio callbacks (never rely on stale state closures)
  const wsRef = useRef<WebSocket | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const rafRef = useRef<number | null>(null);
  const nextStartTimeRef = useRef<number>(0);
  const activeSourcesRef = useRef<AudioBufferSourceNode[]>([]);
  const isReadyRef = useRef(false);
  const mutedRef = useRef(false);
  const speakerMutedRef = useRef(false);
  const liveInputBufRef = useRef("");
  const liveOutputBufRef = useRef("");
  const targetLangRef = useRef(targetLang);

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  useEffect(() => {
    speakerMutedRef.current = speakerMuted;
  }, [speakerMuted]);

  useEffect(() => {
    targetLangRef.current = targetLang;
  }, [targetLang]);

  const stopPlaybackQueue = useCallback(() => {
    for (const src of activeSourcesRef.current) {
      try {
        src.stop();
        src.disconnect();
      } catch {
        // already stopped
      }
    }
    activeSourcesRef.current = [];
    if (outputCtxRef.current) {
      nextStartTimeRef.current = outputCtxRef.current.currentTime;
    } else {
      nextStartTimeRef.current = 0;
    }
    setIsSpeakingOut(false);
  }, []);

  const commitTurnIfPresent = useCallback(() => {
    const srcText = liveInputBufRef.current.trim();
    const outText = liveOutputBufRef.current.trim();
    if (srcText || outText) {
      const langMeta =
        LIVE_LANGUAGES.find((l) => l.code === targetLangRef.current) ?? LIVE_LANGUAGES[0];
      setTurns((prev) => [
        {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          source: srcText || "Spoken phrase",
          translated: outText || "—",
          targetLangCode: langMeta.code,
          targetLangName: langMeta.name,
        },
        ...prev,
      ]);
      liveInputBufRef.current = "";
      liveOutputBufRef.current = "";
      setLiveInput("");
      setLiveOutput("");
    }
  }, []);

  const stopSession = useCallback(() => {
    isReadyRef.current = false;
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (processorRef.current) {
      try {
        processorRef.current.disconnect();
        processorRef.current.onaudioprocess = null;
      } catch {
        // ignore
      }
      processorRef.current = null;
    }
    if (analyserRef.current) {
      try {
        analyserRef.current.disconnect();
      } catch {
        // ignore
      }
      analyserRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (inputCtxRef.current) {
      void inputCtxRef.current.close().catch(() => {});
      inputCtxRef.current = null;
    }
    stopPlaybackQueue();
    if (outputCtxRef.current) {
      void outputCtxRef.current.close().catch(() => {});
      outputCtxRef.current = null;
    }
    if (wsRef.current) {
      try {
        if (wsRef.current.readyState === WebSocket.OPEN) {
          wsRef.current.send(JSON.stringify({ audioStreamEnd: true }));
        }
        wsRef.current.close();
      } catch {
        // ignore
      }
      wsRef.current = null;
    }
    commitTurnIfPresent();
    setBarLevels(Array(18).fill(0.14));
    setConnState((prev) => (prev === "error" ? prev : "idle"));
  }, [commitTurnIfPresent, stopPlaybackQueue]);

  useEffect(() => {
    return () => {
      stopSession();
    };
  }, [stopSession]);

  const schedulePcmChunk = useCallback((base64Audio: string) => {
    if (speakerMutedRef.current) return;
    const ctx = outputCtxRef.current;
    if (!ctx) return;
    if (ctx.state === "suspended") {
      void ctx.resume();
    }
    const samples = pcm16Base64ToFloat32(base64Audio);
    if (samples.length === 0) return;

    const buffer = ctx.createBuffer(1, samples.length, 24000);
    buffer.getChannelData(0).set(samples);

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);

    const now = ctx.currentTime;
    const startAt = Math.max(now + 0.02, nextStartTimeRef.current);
    source.start(startAt);
    nextStartTimeRef.current = startAt + buffer.duration;

    activeSourcesRef.current.push(source);
    setIsSpeakingOut(true);

    source.onended = () => {
      activeSourcesRef.current = activeSourcesRef.current.filter((s) => s !== source);
      if (activeSourcesRef.current.length === 0) {
        setIsSpeakingOut(false);
      }
    };
  }, []);

  const startVisualizer = useCallback(() => {
    const analyser = analyserRef.current;
    if (!analyser) return;
    const freqData = new Uint8Array(analyser.frequencyBinCount);
    const loop = () => {
      if (!analyserRef.current) return;
      analyserRef.current.getByteFrequencyData(freqData);
      const next: number[] = [];
      const bins = 18;
      const step = Math.max(1, Math.floor(freqData.length / bins));
      for (let i = 0; i < bins; i++) {
        let sum = 0;
        for (let j = 0; j < step; j++) {
          sum += freqData[i * step + j] ?? 0;
        }
        const avg = sum / step / 255;
        next.push(mutedRef.current ? 0.1 : Math.max(0.12, Math.min(1, avg * 1.45)));
      }
      setBarLevels(next);
      rafRef.current = requestAnimationFrame(loop);
    };
    rafRef.current = requestAnimationFrame(loop);
  }, []);

  const startSession = useCallback(async () => {
    setErrorMsg(null);
    setConnState("connecting");
    liveInputBufRef.current = "";
    liveOutputBufRef.current = "";
    setLiveInput("");
    setLiveOutput("");

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      streamRef.current = stream;

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;

      // Dedicated 16kHz input context and 24kHz output context for Gemini Live API
      const inputCtx = new AudioCtx({ sampleRate: 16000 });
      const outputCtx = new AudioCtx({ sampleRate: 24000 });
      inputCtxRef.current = inputCtx;
      outputCtxRef.current = outputCtx;
      nextStartTimeRef.current = outputCtx.currentTime;

      if (inputCtx.state === "suspended") await inputCtx.resume();
      if (outputCtx.state === "suspended") await outputCtx.resume();

      const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
      const params = new URLSearchParams({
        targetLang,
        voice,
        echoTarget: "false",
      });
      const ws = new WebSocket(`${proto}//${window.location.host}/ws/live-translate?${params.toString()}`);
      wsRef.current = ws;

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data as string) as {
            type?: string;
            text?: string;
            audio?: string;
            error?: string;
          };
          if (msg.type === "ready") {
            isReadyRef.current = true;
            setConnState("live");
          } else if (msg.type === "inputTranscript" && msg.text) {
            liveInputBufRef.current += msg.text;
            setLiveInput(liveInputBufRef.current);
          } else if (msg.type === "outputTranscript" && msg.text) {
            liveOutputBufRef.current += msg.text;
            setLiveOutput(liveOutputBufRef.current);
          } else if (msg.type === "audio" && msg.audio) {
            schedulePcmChunk(msg.audio);
          } else if (msg.type === "interrupted") {
            stopPlaybackQueue();
          } else if (msg.type === "turnComplete") {
            commitTurnIfPresent();
          } else if (msg.type === "error") {
            setErrorMsg(msg.error || "Live translation encountered an error.");
            setConnState("error");
            stopSession();
          } else if (msg.type === "closed") {
            stopSession();
          }
        } catch {
          // ignore invalid frame
        }
      };

      ws.onerror = () => {
        setErrorMsg("Unable to connect to the live translation bridge. Please retry.");
        setConnState("error");
        stopSession();
      };

      ws.onclose = () => {
        if (isReadyRef.current) {
          stopSession();
        }
      };

      const source = inputCtx.createMediaStreamSource(stream);
      const analyser = inputCtx.createAnalyser();
      analyser.fftSize = 128;
      analyserRef.current = analyser;
      source.connect(analyser);

      const processor = inputCtx.createScriptProcessor(4096, 1, 1);
      processorRef.current = processor;
      source.connect(processor);
      processor.connect(inputCtx.destination);

      processor.onaudioprocess = (ev) => {
        if (!isReadyRef.current || mutedRef.current) return;
        const socket = wsRef.current;
        if (!socket || socket.readyState !== WebSocket.OPEN) return;
        const rawFloat = ev.inputBuffer.getChannelData(0);
        const pcm16k = resampleTo16k(rawFloat, inputCtx.sampleRate);
        const base64 = float32ToPcm16Base64(pcm16k);
        socket.send(JSON.stringify({ audio: base64 }));
      };

      startVisualizer();
    } catch (err) {
      const msg =
        err instanceof Error && err.name === "NotAllowedError"
          ? "Microphone access was denied. Please allow microphone permissions to start live translation."
          : err instanceof Error
            ? err.message
            : "Could not start live translation session.";
      setErrorMsg(msg);
      setConnState("error");
      stopSession();
    }
  }, [commitTurnIfPresent, schedulePcmChunk, startVisualizer, stopPlaybackQueue, stopSession, targetLang, voice]);

  const activeLangMeta =
    LIVE_LANGUAGES.find((l) => l.code === targetLang) ?? LIVE_LANGUAGES[0];

  const handleSaveTurn = (turn: TranscriptTurn) => {
    if (turn.saved) return;
    onSavePhrase({
      sourceText: turn.source,
      translatedText: turn.translated,
      targetLangCode: turn.targetLangCode,
      targetLangName: turn.targetLangName,
    });
    setTurns((prev) =>
      prev.map((item) => (item.id === turn.id ? { ...item, saved: true } : item))
    );
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Studio Banner */}
      <div className="rounded-2xl bg-white border border-[#e3eae6] overflow-hidden">
        <div className="relative h-36 sm:h-40 w-full bg-[#eef7fc] overflow-hidden">
          <img
            src="/src/assets/images/live_translate_art_1798716030177.jpg"
            alt="Acoustic soundwaves transforming across languages"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover object-center"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#09324a]/80 via-[#09324a]/40 to-transparent" />
          <div className="absolute inset-0 flex flex-col justify-end p-5 sm:p-6">
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight text-balance">
              Live Speech Translator
            </h1>
            <p className="text-sm text-white/90 mt-1">
              Real-time speech-to-speech interpretation · 14 languages · Instant transcripts
            </p>
          </div>
        </div>

        {/* Controls Bar */}
        <div className="p-5 sm:p-6 grid grid-cols-1 sm:grid-cols-2 gap-4 border-t border-[#ebf0ed]">
          <label className="space-y-1.5 block">
            <span className="text-xs font-bold text-[#52655c]">Translate speech into</span>
            <select
              value={targetLang}
              disabled={connState === "live" || connState === "connecting"}
              onChange={(e) => setTargetLang(e.target.value)}
              className="w-full rounded-xl border border-[#d6e0db] bg-[#f9fbfa] px-3.5 py-2.5 text-sm font-semibold text-[#18221e] focus:outline-none focus:ring-2 focus:ring-[#1cb0f6] disabled:opacity-60"
            >
              {LIVE_LANGUAGES.map((lang) => (
                <option key={lang.code} value={lang.code}>
                  {lang.name} — {lang.nativeName}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1.5 block">
            <span className="text-xs font-bold text-[#52655c]">Output voice</span>
            <select
              value={voice}
              disabled={connState === "live" || connState === "connecting"}
              onChange={(e) => setVoice(e.target.value)}
              className="w-full rounded-xl border border-[#d6e0db] bg-[#f9fbfa] px-3.5 py-2.5 text-sm font-semibold text-[#18221e] focus:outline-none focus:ring-2 focus:ring-[#1cb0f6] disabled:opacity-60"
            >
              {PRESET_VOICES.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.label} — {v.desc}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      {/* Main Live Interpreter Deck */}
      <div className="rounded-2xl bg-white border border-[#e3eae6] p-6 sm:p-8 flex flex-col items-center text-center space-y-6">
        <div className="space-y-1">
          <div className="text-xs font-bold text-[#54685f]">
            {connState === "live"
              ? isSpeakingOut
                ? `Speaking in ${activeLangMeta.name}...`
                : muted
                  ? "Microphone muted"
                  : `Listening · Translating to ${activeLangMeta.name}`
              : connState === "connecting"
                ? "Connecting interpreter session..."
                : "Ready to translate your voice"}
          </div>
          <p className="text-sm text-[#6b7d74] max-w-md">
            {connState === "live"
              ? "Speak naturally at a comfortable pace. You will hear the translation aloud and see both transcripts below."
              : `Tap Start Listening, then speak in any language to hear instant ${activeLangMeta.name} audio back.`}
          </p>
        </div>

        {/* Live Waveform Visualizer */}
        <div
          className="h-16 flex items-center justify-center gap-1.5"
          aria-hidden="true"
        >
          {barLevels.map((lvl, idx) => (
            <div
              key={idx}
              className={`w-1.5 rounded-full transition-transform duration-75 ${
                isSpeakingOut
                  ? "bg-[#58cc02]"
                  : connState === "live" && !muted
                    ? "bg-[#1cb0f6]"
                    : "bg-[#d5e0da]"
              }`}
              style={{
                height: "48px",
                transform: `scaleY(${lvl})`,
              }}
            />
          ))}
        </div>

        {/* Primary Action Controls */}
        <div className="flex flex-wrap items-center justify-center gap-3">
          {connState === "live" || connState === "connecting" ? (
            <>
              <button
                type="button"
                onClick={() => setMuted((m) => !m)}
                disabled={connState === "connecting"}
                className={`btn-tactile px-5 py-3.5 rounded-2xl text-sm font-bold inline-flex items-center gap-2 cursor-pointer ${
                  muted ? "btn-coral" : "btn-neutral"
                }`}
              >
                {muted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
                {muted ? "Unmute Mic" : "Mute Mic"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setSpeakerMuted((s) => {
                    if (!s) stopPlaybackQueue();
                    return !s;
                  });
                }}
                className="btn-tactile btn-neutral px-4 py-3.5 rounded-2xl text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
                title="Toggle translated voice output"
              >
                {speakerMuted ? (
                  <VolumeX className="w-5 h-5 text-[#d93535]" />
                ) : (
                  <Volume2 className="w-5 h-5 text-[#0e93d1]" />
                )}
                {speakerMuted ? "Audio Off" : "Audio On"}
              </button>
              <button
                type="button"
                onClick={stopSession}
                className="btn-tactile btn-coral px-6 py-3.5 rounded-2xl text-sm font-extrabold inline-flex items-center gap-2 cursor-pointer"
              >
                <Square className="w-4 h-4 fill-white" />
                Stop Session
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={startSession}
              className="btn-tactile btn-sky px-8 py-4 rounded-2xl text-base font-extrabold inline-flex items-center gap-2.5 cursor-pointer"
            >
              <Mic className="w-5 h-5" />
              Start Listening
            </button>
          )}
        </div>

        {/* Error Display */}
        {errorMsg && (
          <div className="w-full max-w-xl rounded-xl bg-[#fff3f3] border border-[#f5c6c6] px-4 py-3 text-sm text-[#9c2222] text-left">
            {errorMsg}
          </div>
        )}

        {/* Active Turn Preview */}
        {(liveInput || liveOutput) && (
          <div className="w-full max-w-2xl grid grid-cols-1 sm:grid-cols-2 gap-3 text-left pt-2">
            <div className="rounded-xl bg-[#f7faf8] border border-[#e3eae6] p-4">
              <div className="text-xs font-bold text-[#61736a] mb-1">You said</div>
              <p className="text-sm font-medium text-[#18221e] min-h-6">
                {liveInput || "..."}
              </p>
            </div>
            <div className="rounded-xl bg-[#f0f9ff] border border-[#cbe7f9] p-4">
              <div className="text-xs font-bold text-[#0e72a8] mb-1">
                {activeLangMeta.name} translation
              </div>
              <p className="text-sm font-semibold text-[#0b4564] min-h-6">
                {liveOutput || "..."}
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Practice Prompts */}
      <div className="rounded-2xl bg-white border border-[#e3eae6] p-5 space-y-3">
        <div className="text-xs font-bold text-[#5e7067]">
          Try saying aloud in {activeLangMeta.name} mode
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {activeLangMeta.samplePrompts.map((prompt) => (
            <div
              key={prompt}
              className="rounded-xl bg-[#f7faf8] px-4 py-3 text-sm text-[#2c3c34] border border-[#e8efeb]"
            >
              “{prompt}”
            </div>
          ))}
        </div>
      </div>

      {/* Session Transcript History */}
      <div className="rounded-2xl bg-white border border-[#e3eae6] overflow-hidden">
        <div className="px-5 py-4 border-b border-[#ebf0ed] flex items-center justify-between">
          <div>
            <h2 className="font-display text-base font-bold text-[#18221e]">
              Live transcripts
            </h2>
            <p className="text-xs text-[#64756d] tabular-nums">
              {turns.length} {turns.length === 1 ? "exchange" : "exchanges"} this session
            </p>
          </div>
          {turns.length > 0 && (
            <button
              type="button"
              onClick={() => setTurns([])}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-[#64756d] hover:text-[#d93535] px-2.5 py-1.5 rounded-lg hover:bg-[#f7f0f0] transition-colors cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear
            </button>
          )}
        </div>

        {turns.length === 0 ? (
          <div className="p-8 text-center text-sm text-[#6b7d74]">
            Your spoken phrases and translated replies will appear here automatically. Save any line to your Phrasebook for later practice.
          </div>
        ) : (
          <div className="divide-y divide-[#ebf0ed]">
            {turns.map((turn) => (
              <div
                key={turn.id}
                className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="space-y-1 min-w-0">
                  <p className="text-sm text-[#586a61]">{turn.source}</p>
                  <p className="text-base font-bold text-[#18221e]">
                    {turn.translated}
                  </p>
                  <div className="text-xs text-[#798a81]">
                    Translated into {turn.targetLangName}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => speakText(turn.translated, turn.targetLangCode, 0.94)}
                    aria-label="Replay translation"
                    className="btn-tactile btn-neutral p-2.5 rounded-xl text-[#0e93d1] cursor-pointer"
                  >
                    <Volume2 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSaveTurn(turn)}
                    disabled={turn.saved}
                    className={`btn-tactile px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                      turn.saved
                        ? "bg-[#eef9e4] text-[#3c8702] border border-[#c6ec9f] cursor-default"
                        : "btn-neutral"
                    }`}
                  >
                    {turn.saved ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        Saved
                      </>
                    ) : (
                      <>
                        <Bookmark className="w-3.5 h-3.5" />
                        Save
                      </>
                    )}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
