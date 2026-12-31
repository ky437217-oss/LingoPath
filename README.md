# LingoPath

A gamified, full-stack language learning web application built with React, TypeScript, Tailwind CSS, Express, WebSockets, and the Gemini API. Learn across **20 languages** using a language you already understand, practice through **1,000 progressive levels**, talk with a **speaking AI Teacher**, play **20-second puzzle games**, translate speech live, and play **Chess against an AI opponent**.

---

## Features

- **Structured Learning Path** — Gamified unit roadmap with streaks, XP, hearts, daily goals, and unit guidebooks saved locally in your browser.
- **20 Languages (500 Questions Each)** — 10,000 total generated questions organized across 10 everyday themes (Greetings & Basics, Café & Food, Numbers & Counting, Travel & Directions, People & Family, Home & Objects, Time & Calendar, Colors & Descriptions, Everyday Verbs, and Fluency & Expressions).
- **Bilingual Pair Learning** — Choose the language you already understand and the language you want to learn so lessons, practice levels, and teacher explanations adapt to you.
- **1,000-Level Practice Arena** — 1,000 sequential practice levels with 25 questions per level, plus mistake review, flashcards, and saved phrase practice.
- **Speaking AI Teacher** — Explains words, grammar, and pronunciation in simple language with:
  - Auto-speak enabled by default
  - Per-message Listen / Stop controls
  - Slow Voice / Normal Speed toggle for clear pronunciation
  - Microphone voice input to ask questions by speaking
- **Chess AI Game** — Full chess gameplay powered by `chess.js` against an alpha-beta minimax AI:
  - Easy, Medium, and Hard difficulty levels
  - Play as White or Black, flip board, undo moves, and view move history & captured pieces
  - Legal move highlights, check/checkmate/stalemate/draw handling, XP rewards, and spoken AI Coach hints in your chosen language
- **20-Second Puzzle Games** — Fast-paced interactive language puzzles with live AI judging and clue checking.
- **AI Study Bot** — Interactive Q&A tutor and sentence checker for the active language course.
- **Live Speech-to-Speech Translate** — Real-time bidirectional voice translation over WebSockets.

---

## Supported Languages (20)

| Language | Native Name | Language | Native Name |
| --- | --- | --- | --- |
| Spanish | Español | Russian | Русский |
| French | Français | Dutch | Nederlands |
| Japanese | 日本語 | Turkish | Türkçe |
| German | Deutsch | Vietnamese | Tiếng Việt |
| Italian | Italiano | Polish | Polski |
| Korean | 한국어 | Swedish | Svenska |
| Mandarin | 中文 | Greek | Ελληνικά |
| Portuguese | Português | Thai | ไทย |
| Hindi | हिन्दी | Indonesian | Bahasa Indonesia |
| Arabic | العربية | Swahili | Kiswahili |

---

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, `lucide-react`
- **Backend:** Node.js, Express, `ws` (WebSocket server)
- **AI SDK:** `@google/genai` (server-side proxy routes & live WebSocket translation)
- **Game Engine:** `chess.js`
- **Audio & Speech:** Web Audio API (sound effects & PCM streaming), Web Speech API (text-to-speech & voice input)
- **Persistence:** `localStorage` (XP, streaks, hearts, completed lessons, practice levels, missed exercises, saved translations, and preferences)

---

## Project Structure

```text
├── server.ts                  # Express API & /ws/live-translate WebSocket server
├── index.html                 # App entry HTML & font metadata
├── metadata.json              # App metadata & microphone permission
├── package.json               # Dependencies & scripts
└── src/
    ├── App.tsx                # Navigation shell & tab routing
    ├── index.css              # Tailwind v4 theme & tactile button styles
    ├── main.tsx               # React root entry
    ├── assets/images/         # Mascot, banner, and UI illustration assets
    ├── components/
    │   ├── LearningPath.tsx
    │   ├── LessonPlayer.tsx
    │   ├── AITeacherView.tsx
    │   ├── PracticeView.tsx
    │   ├── PuzzleGamesView.tsx
    │   ├── ChessGameView.tsx
    │   ├── AIBotView.tsx
    │   ├── LiveTranslateView.tsx
    │   ├── GuidebookView.tsx
    │   ├── ProfileView.tsx
    │   └── SidebarRail.tsx
    ├── data/
    │   ├── languageBank.ts    # 20-language vocabulary & theme seed data
    │   ├── questionGenerator.ts # 500 questions per language generator
    │   ├── courses.ts         # Structured course units & lessons
    │   └── practiceLevels.ts  # 1,000 bilingual practice levels (25 questions each)
    ├── hooks/
    │   └── useProgress.ts     # localStorage state & progress management
    ├── types/
    │   └── learning.ts        # Shared TypeScript types
    └── utils/
        └── audio.ts           # Audio cues, speech synthesis, PCM encode/decode
```

---

## API & WebSocket Endpoints

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/health` | Server health check |
| `GET` | `/api/voices` | Available voices for live translation |
| `POST` | `/api/coach/explain` | Quick explanation for lesson exercises |
| `POST` | `/api/teacher/teach` | Beginner-friendly bilingual AI Teacher responses |
| `POST` | `/api/chess/hint` | AI move coaching hint for the current board state |
| `POST` | `/api/bot/ask` | AI Study Bot conversation replies |
| `POST` | `/api/bot/check-sentence` | Grammar and phrasing feedback |
| `POST` | `/api/puzzle/judge` | Live evaluation for 20-second puzzle answers |
| `POST` | `/api/puzzle/check-clue` | Clue verification for puzzle games |
| `WS` | `/ws/live-translate` | Real-time bidirectional speech-to-speech translation |

---

## Getting Started

### 1. Install Dependencies

```bash
npm install
```

### 2. Configure Environment Variables

Create a `.env` file based on `.env.example`:

```env
GEMINI_API_KEY="YOUR_GEMINI_API_KEY"
APP_URL="http://localhost:3000"
```

### 3. Run Locally

```bash
npm run dev
```

The server starts on port `3000` with Express API routes, WebSocket live translation, and Vite middleware.

---

## Available Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start development server (`tsx server.ts`) |
| `npm run build` | Build production frontend bundle (`vite build`) |
| `npm run start` | Start production server (`node server.ts`) |
| `npm run lint` | Run TypeScript type check (`tsc --noEmit`) |
| `npm run preview` | Preview built frontend bundle |
| `npm run clean` | Remove build artifacts |

---

## License

Apache-2.0
