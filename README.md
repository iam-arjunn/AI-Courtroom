# AI-Courtroom

**Put every important decision on trial.**

AI-Courtroom is a full-stack, multi-agent **King-of-the-Hill tournament decision engine**. Submit any decision, dilemma, investment question, or comparison — a **Trial Strategist** plans the bracket, dedicated **Counsels** research live sources and fight to win every turn, a **Fact-Checker Clerk** verifies claims against retrieved web evidence, and a **3-Judge Jury Panel** delivers a structured, exportable executive ruling.

![React](https://img.shields.io/badge/React-19-18181b?logo=react&logoColor=fafafa)
![TypeScript](https://img.shields.io/badge/TypeScript-5.7-18181b?logo=typescript&logoColor=fafafa)
![Vite](https://img.shields.io/badge/Vite-6-18181b?logo=vite&logoColor=fafafa)
![Tailwind](https://img.shields.io/badge/TailwindCSS-3-18181b?logo=tailwindcss&logoColor=fafafa)
![FastAPI](https://img.shields.io/badge/FastAPI-Python-18181b?logo=fastapi&logoColor=fafafa)
![LangChain](https://img.shields.io/badge/LangChain-Gemini_+_Tavily-18181b)

## Live URLs

| Service | URL |
|---------|-----|
| **Live Web App (GitHub Pages)** | https://iam-arjunn.github.io/AI-Courtroom/ |
| **Backend API (Render)** | https://ai-courtroom-api.onrender.com/ |
| **API Health Check** | https://ai-courtroom-api.onrender.com/api/health |
| **Interactive API Docs (Swagger)** | https://ai-courtroom-api.onrender.com/docs |
| **GitHub Repository** | https://github.com/iam-arjunn/AI-Courtroom |

> **Note:** Render's free tier may take ~30–60 seconds to wake up on the first request after inactivity.

---

## How It Works

```mermaid
flowchart TD
    A[User Submits Decision Prompt] --> B[Case Validation Guard]
    B -->|Invalid / Greeting| X[Reject Notice]
    B -->|Valid Case| C[Trial Strategist / Planner]
    C -->|Missing Critical Scope e.g. Country| D[Pre-Plan Clarification Card]
    D --> C
    C --> E[Pre-Flight Brief Modal]
    E -->|Adjust Limits Inline| C
    E -->|Start Tournament| F[King-of-the-Hill Trial Loop]
    F --> G[Per-Candidate Parallel Tavily Search]
    G --> H[Counsel Turns + Optional Mid-Trial Q&A]
    H --> I[Fact-Checker Clerk Verification Pass]
    I --> J[3-Judge Jury Panel Majority Vote]
    J -->|More Challengers| F
    J -->|Stop Requested| K[Interim Verdict + Resume Later]
    J -->|All Trials Complete| L[Executive Verdict Memo + Bracket + Exports]
```

### Core Tournament Mechanics
- **Champion Stays, Challenger Rotates:** Trial 1 pits the first two contenders. The winner holds the defending seat (carrying forward only a concise summary to keep token growth flat) while the next challenger enters from the slate.
- **No Default-Country Bias:** If you ask an open-ended question like *"What is the best mutual fund for me?"* without naming your country, the **Pre-Plan Scope Gate** pauses and asks for your market/region *before* picking candidates.
- **Balanced Live Research:** Each trial runs **two focused Tavily searches in parallel** (one per candidate) so both counsels argue from balanced, verifiable snippets.
- **Zero-Fabrication Guardrails:** Counsels are instructed to fight to win every turn while strictly forbidding invented numbers, NAVs, returns, dates, or URLs.

---

## Features

- **Permissive Case Validation Guard:** Rejects greetings, gibberish, or inputs under 8 characters while accepting all substantive topics — including personal finance, investing, mutual funds, career, strategy, and opinion-based queries.
- **Trial Strategist / Planner (4th Agent):** Sizes `numTrials`, `turnsPerTrial`, and the distinct candidate slate inside hard Python-clamped limits (`maxTrials`, `maxTurnsPerTrial`, `tokenLimit`).
- **Inline Pre-Flight Brief:** Inspect estimated tokens, time, and the candidate slate — adjust budget limits and re-plan directly inside the modal without losing your context.
- **Proper Legal Naming:** Dynamic `Counsel for <Candidate>` titles and `Chief Judge / The Court` — never fictional lawyer names.
- **Evidence Verification Pass (Fact-Checker Clerk):** Tags every turn as **Verified**, **Partial**, or **Unverified** against actual Tavily snippets (spends **0 LLM tokens** when live search is disabled or unavailable) and flags unsupported claims.
- **3-Judge Jury Panel (Majority Vote):** Three specialized judges vote concurrently on every trial:
  - *Risk & Downside Judge*
  - *Value & Performance Judge*
  - *Context Fit & Practicality Judge*
  Displays unanimous (`3-0`) vs. split (`2-1`) vote tallies, average scores, and per-judge rationale.
- **On-Demand Mid-Trial Questioning:** Either counsel can pause any trial/turn for missing personal facts, guarded by cooldown (`maxQuestionsPerTrial`), deduplication, and a Settings toggle.
- **Stop → Interim Verdict → Resume & Retry:** Stop cleanly anytime for an interim ruling from completed trials, resume remaining challengers, or click **Retry Trial** on transient errors without losing progress.
- **Resilient LLM Layer:** Strict Pydantic structured output (`with_structured_output(include_raw=True)`), automatic exponential backoff retries on HTTP `429`/`503`/rate limits, `_extract_text()` normalization (strips Gemini signature blocks), and live `usage_metadata` token tracking.
- **Executive Memo UI & Exports:** Institutional monochrome design (Inter + JetBrains Mono, tabular numerals), visual King-of-the-Hill bracket, live actual-vs-estimated token meter, **Copy Summary**, **Export Markdown**, print-ready **Export PDF**, and **JSON Archive Export / Import**.
- **Bring Your Own Key (BYOK) & Bring Your Own Storage (BYOS):**
  - Users supply their own **Gemini API key** (required) and **Tavily API key** (optional).
  - Case archive defaults to **Browser IndexedDB** (zero setup, private per browser, auto-migrates legacy `localStorage`).
  - Optional **My Supabase** cloud sync with **one-click automatic table & RLS policy setup** via a one-time Supabase Personal Access Token (`sbp_...`).
- **Archive Search & Filter:** Instant keyword search plus `All / Final / Interim` segmented filters inside the **Case Archive** drawer.

---

## Quick Start (Local Development)

### Prerequisites
- **Python** 3.11+
- **Node.js** 18+
- **Google AI Studio API Key** — [Get one free](https://aistudio.google.com/app/apikey)
- **Tavily Search API Key** *(optional, recommended for live web research & verification)* — [Get one free](https://app.tavily.com/)

### Option 1 — One-Command Launcher (Recommended)
```powershell
python Launcher.py
```
Automatically detects `backend/.venv`, boots FastAPI (`http://localhost:8000`) and Vite (`http://localhost:5173`), and opens your browser. In local dev, Vite proxies `/api` to `http://127.0.0.1:8000` automatically.

### Option 2 — Manual Start

**Terminal 1 — Backend**
```powershell
cd backend
python -m venv .venv

# Windows PowerShell
.\.venv\Scripts\Activate.ps1
# macOS / Linux
# source .venv/bin/activate

pip install -r requirements.txt
uvicorn main:app --reload --port 8000
```

**Terminal 2 — Frontend**
```powershell
cd Frontend
npm install
npm run dev
```

Open **http://localhost:5173/**, click **Settings**, enter your **Gemini API key** (and optional **Tavily key**), then click **Test Connection**.

---

## Configuration (BYOK & BYOS)

All settings are managed from the **Settings** dialog inside the app:

| Setting | Default | Description |
|---------|---------|-------------|
| **Google Gemini API Key** | — | Required BYOK credential (stored only in browser `localStorage`) |
| **Tavily Search API Key** | — | Optional; enables per-candidate web search and fact-checking |
| **Model** | `gemini-3.5-flash-lite` | Supports **Refresh models** to pull live `generateContent` models for your key |
| **Advocate Temp** | `0.80` | Controls rhetorical creativity for counsels |
| **Judge Temp** | `0.20` | Lower = more deterministic scoring & votes |
| **Max Trials** | `5` | Hard cap on King-of-the-Hill trials (`1–20`) |
| **Turns / Trial** | `3` | Hard cap on turns per counsel per trial (`1–10`) |
| **Token Cap** | `16000` | Hard budget cap enforced in Python by the Planner |
| **Mid-Trial Questioning** | Enabled (`1`/trial) | Lets counsels pause for missing personal facts |
| **Three-Judge Jury Panel** | Enabled | Runs Risk, Value & Context Fit judges in parallel |
| **Evidence Verification Pass** | Enabled | Tags arguments `Verified` / `Partial` / `Unverified` |
| **Case History Storage** | `Browser IndexedDB` | Choose `Browser IndexedDB` or `My Supabase` |

### Setting Up "My Supabase" (Optional Cloud Sync)
1. Open **Settings → Case History Storage (BYOS) → My Supabase**.
2. Paste your **Project URL** (`https://<project-ref>.supabase.co`), **Anon Key**, and optional **Table Name** (default: `courtroom_history`).
3. Paste a one-time **Personal Access Token (`sbp_...`)** from [Supabase Account Tokens](https://supabase.com/dashboard/account/tokens) and click **Setup Table & Test**.
   - The backend runs `CREATE TABLE IF NOT EXISTS` + enables RLS + adds the access policy via Supabase's Management API, then verifies Anon Key access.
   - The `sbp_...` token is **cleared immediately from memory** and is **never** saved in `localStorage` or on the server.
   - A **Copy SQL** button is also included if you prefer running the DDL manually.

---

## API Reference

### REST Endpoints

| Method | Path | Purpose |
|--------|------|---------|
| `POST` | `/api/tournament/plan` | Runs Case Validation Guard + Planner (with pre-plan scope check) |
| `POST` | `/api/tournament/stream` | Starts a validated King-of-the-Hill tournament SSE stream |
| `POST` | `/api/tournament/{session_id}/answer` | Submits `{ questionId, answer }` (or `""` to skip) for a mid-trial question |
| `POST` | `/api/tournament/{session_id}/stop` | Cleanly stops after the current step and emits an interim verdict |
| `POST` | `/api/tournament/{session_id}/resume` | Re-attaches SSE stream from `next_trial` (used for both Resume & Retry) |
| `POST` | `/api/storage/supabase/setup` | One-time Supabase table & RLS bootstrap via `sbp_...` token |
| `POST` | `/api/models` | Queries compatible Gemini models using the supplied API key |
| `POST` | `/api/test-connection` | Verifies backend + Gemini API connectivity |
| `GET` | `/api/health` | Health status and active tournament count |

### SSE Events (`/stream` and `/resume`)

| Event | Payload Highlights |
|-------|--------------------|
| `invalid_case` | `{ message }` — fast rejection without invoking Planner |
| `trial_start` | `{ sessionId, trialNumber, totalTrials, counsel1Name, counsel2Name, c1Candidate, c2Candidate, turnsPerTrial, tokensUsed }` |
| `ask_user` | `{ sessionId, questionId, trialNumber, turn, fromCounsel, question, purpose }` |
| `question_answered` | `{ questionId, trialNumber, turn, fromCounsel, question, answer }` |
| `turn` | `{ trialNumber, totalTrials, turnsPerTrial, speaker, seat, candidate, turn, argument, verification, tokensUsed }` |
| `fact_check` | `{ trialNumber, turn, seat, speaker, status, note, flaggedClaims, tokensUsed }` |
| `judging` | `{ trialNumber, totalTrials, tokensUsed, message }` |
| `trial_complete` | Full `TrialResult` (`scoreCounsel1`, `scoreCounsel2`, `voteTally`, `unanimous`, `juryVotes`, `keyPoints`, `judgeReasoning`, `sources`, `transcript`, `tokensUsed`, `totalTokensUsed`) |
| `paused_verdict` | Interim `TournamentVerdict` (`isPartial: true`, `canResume: true`) |
| `complete` | Final `TournamentVerdict` (`isPartial: false`, `canResume: false`) |
| `error` | `{ sessionId, message, canRetry, completedTrials }` |

---

## Project Structure

```text
AI-Courtroom/
├── .github/
│   └── workflows/
│       └── deploy.yml                # GitHub Pages build & deploy workflow
├── Frontend/
│   ├── src/
│   │   ├── components/
│   │   │   ├── TopBar.tsx            # Minimalist header with API status badge
│   │   │   ├── PromptInput.tsx       # Clean case composer + View Last Plan button
│   │   │   ├── PlanPreviewModal.tsx  # Pre-flight brief with inline limit editor
│   │   │   ├── TournamentView.tsx    # Docket, live floor, jury votes, bracket, memo & exports
│   │   │   ├── SettingsModal.tsx     # BYOK, model, governance & BYOS Supabase setup
│   │   │   ├── HistorySidebar.tsx    # Case Archive drawer with search, filters & JSON import/export
│   │   │   ├── VerdictCard.tsx       # Legacy history case verdict renderer
│   │   │   ├── TranscriptDrawer.tsx  # Legacy history transcript renderer
│   │   │   ├── ErrorBoundary.tsx     # React error boundary
│   │   │   └── Toast.tsx             # Toast notification provider
│   │   ├── hooks/
│   │   │   ├── useSettings.ts        # localStorage settings persistence + model migration
│   │   │   └── useHistory.ts         # Async BYOS history hook (IndexedDB / Supabase)
│   │   ├── services/
│   │   │   ├── api.ts                # REST + CRLF-safe SSE client (dev proxy / Render origin)
│   │   │   └── historyStorage.ts     # Pluggable IndexedDB & Supabase REST storage adapters
│   │   ├── types/
│   │   │   └── courtroom.ts          # Strict TypeScript domain models & defaults
│   │   ├── App.tsx                   # Root application & tournament orchestration state
│   │   ├── index.css                 # Monochrome tokens & @media print PDF stylesheet
│   │   └── main.tsx
│   ├── index.html                    # Inter + JetBrains Mono fonts & SVG favicon
│   ├── vite.config.ts                # /AI-Courtroom/ base path (prod) & /api proxy (dev)
│   ├── tailwind.config.js
│   ├── tsconfig.json
│   ├── package.json
│   └── .env.example
├── backend/
│   ├── main.py                       # FastAPI app, SSE endpoints, CORS & Supabase setup route
│   ├── tournament_orchestrator.py    # Validation guard, parallel Tavily, fact-check, jury & FSM
│   ├── planner.py                    # 4th Agent: scope gate, candidate sizing & Python clamping
│   ├── llm_utils.py                  # _extract_text, token extraction, retries & structured output
│   ├── models.py                     # Pydantic v2 CamelModel request/response schemas
│   ├── requirements.txt
│   └── .env.example
├── Launcher.py                       # One-command local launcher (prefers backend/.venv)
└── README.md
```

---

## Deployment

### Frontend — GitHub Pages
- Configured via [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml).
- Builds `Frontend/` on every push to `main` with `base: '/AI-Courtroom/'` and `VITE_API_ORIGIN=https://ai-courtroom-api.onrender.com`.
- In your repository: **Settings → Pages → Source: GitHub Actions**.

### Backend — Render
- Deployed at **https://ai-courtroom-api.onrender.com/**.
- Build command (if deploying from repo root): `pip install -r backend/requirements.txt`
- Start command: `cd backend && uvicorn main:app --host 0.0.0.0 --port $PORT`
- Optional environment variable:
  ```env
  CORS_ORIGINS=https://iam-arjunn.github.io,http://localhost:5173,http://127.0.0.1:5173
  ```

---

## Privacy & Security

- **No custody of user secrets:** Gemini, Tavily, and Supabase Anon keys live exclusively in the user's browser `localStorage` and are sent only per request when executing an action.
- **One-time admin token handling:** The optional Supabase Personal Access Token (`sbp_...`) is kept strictly in React memory for a single `/api/storage/supabase/setup` call, never saved to `localStorage`, and never logged or written to disk on the backend.
- **Per-user data isolation:** With IndexedDB (default) or each user's own Supabase project, every user owns and controls their own archive — zero cross-user data leakage.
- **Restricted CORS:** Backend defaults to explicit origins (`localhost:5173`, `127.0.0.1:5173`, `https://iam-arjunn.github.io`), configurable via `CORS_ORIGINS`.
- **Input validation:** Strict regex validation on Supabase project refs and table names blocks malformed identifiers and SQL injection.
- **No backend URL exposed in UI:** Frontend uses relative `/api` paths proxied locally by Vite and targets Render only during production builds.

---

## License

MIT
