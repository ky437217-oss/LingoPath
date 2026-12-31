import { Volume2 } from "lucide-react";
import type { Course } from "../types/learning";
import { speakText } from "../utils/audio";

interface GuidebookViewProps {
  course: Course;
  selectedUnitId: string | null;
  onSelectUnit: (unitId: string) => void;
}

export function GuidebookView({
  course,
  selectedUnitId,
  onSelectUnit,
}: GuidebookViewProps) {
  const activeUnit =
    course.units.find((u) => u.id === selectedUnitId) ?? course.units[0];

  return (
    <div className="space-y-6 pb-12">
      <div className="rounded-2xl bg-white border border-[#e3eae6] p-6 space-y-4">
        <div className="flex items-center gap-4">
          <img
            src="/src/assets/images/lesson_cafe_icon_1798716030193.jpg"
            alt="Language study guidebook artwork"
            referrerPolicy="no-referrer"
            className="w-14 h-14 rounded-2xl object-cover shrink-0 border border-[#edf2ef]"
          />
          <div>
            <h1 className="font-display text-2xl font-bold text-[#18221e] tracking-tight">
              {course.name} Guidebook
            </h1>
            <p className="text-sm text-[#5f7168] mt-0.5">
              Key grammar patterns and audio phrases for every unit.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2 pt-1">
          {course.units.map((unit) => {
            const active = unit.id === activeUnit.id;
            return (
              <button
                key={unit.id}
                type="button"
                onClick={() => onSelectUnit(unit.id)}
                className={`px-3.5 py-2 rounded-xl text-sm font-bold transition-colors cursor-pointer ${
                  active
                    ? "bg-[#e9f8dd] text-[#357901]"
                    : "bg-[#f2f6f4] text-[#55675e] hover:bg-[#e6ede9]"
                }`}
              >
                Unit {unit.number}: {unit.title}
              </button>
            );
          })}
        </div>
      </div>

      {/* Grammar Tip */}
      <div className="rounded-2xl bg-[#f0f9ff] border border-[#c6e4f7] p-6 space-y-3">
        <div className="text-xs font-bold text-[#0e72a8]">
          Unit {activeUnit.number} Grammar Note
        </div>
        <h2 className="font-display text-xl font-bold text-[#0c3f5d]">
          {activeUnit.title}
        </h2>
        <p className="text-sm text-[#1a5272] leading-relaxed">
          {activeUnit.grammarTip}
        </p>

        <div className="pt-2 border-t border-[#d3ebf9] flex items-center justify-between gap-4">
          <div>
            <div className="text-base font-bold text-[#09324a]">
              {activeUnit.grammarExample.target}
            </div>
            {activeUnit.grammarExample.romanization && (
              <div className="text-xs text-[#2b6b91] mt-0.5">
                {activeUnit.grammarExample.romanization}
              </div>
            )}
            <div className="text-sm text-[#2c6687] mt-0.5">
              {activeUnit.grammarExample.english}
            </div>
          </div>
          <button
            type="button"
            onClick={() =>
              speakText(activeUnit.grammarExample.target, course.speechLang, 0.9)
            }
            aria-label="Play example sentence"
            className="btn-tactile btn-sky p-3 rounded-xl shrink-0 cursor-pointer"
          >
            <Volume2 className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Key Phrases Table */}
      <div className="rounded-2xl bg-white border border-[#e3eae6] overflow-hidden">
        <div className="px-6 py-4 border-b border-[#ebf0ed]">
          <h3 className="font-display text-base font-bold text-[#18221e]">
            Key Phrases
          </h3>
          <p className="text-xs text-[#64756d] mt-0.5">
            Tap any speaker icon to hear clear pronunciation.
          </p>
        </div>
        <div className="divide-y divide-[#ebf0ed]">
          {activeUnit.phrases.map((phrase) => (
            <div
              key={phrase.target}
              className="px-6 py-4 flex items-center justify-between gap-4 hover:bg-[#fafcfb] transition-colors"
            >
              <div className="space-y-0.5">
                <div className="text-base font-bold text-[#18221e]">
                  {phrase.target}
                </div>
                {phrase.romanization && (
                  <div className="text-xs text-[#62756b]">{phrase.romanization}</div>
                )}
                <div className="text-sm text-[#4e6057]">
                  {phrase.english}
                  {phrase.note ? ` · ${phrase.note}` : ""}
                </div>
              </div>
              <button
                type="button"
                onClick={() => speakText(phrase.target, course.speechLang, 0.92)}
                aria-label={`Listen to ${phrase.target}`}
                className="btn-tactile btn-neutral p-2.5 rounded-xl text-[#0e93d1] shrink-0 cursor-pointer"
              >
                <Volume2 className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
