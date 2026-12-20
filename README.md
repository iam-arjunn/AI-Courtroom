![Status](https://img.shields.io/badge/Status-Completed-brightgreen) ![Category](https://img.shields.io/badge/Category-Project-blue)
# AI-Courtroom

A **full-stack multi-agent adversarial reasoning** application powered by **Python + FastAPI + LangChain + LangGraph + Google Gemini + Tavily Web Search** on the backend, and **React 19 + TypeScript + Tailwind CSS** on the frontend.

Submit any idea, decision, or open-ended recommendation query (e.g. *"Which is the best small cap Indian mutual fund for me?"*) — AI-Courtroom frames two concrete contenders grounded in live web search, asks clarifying questions for your personal context, lets both counsels research and debate with real citations, and delivers a structured binding verdict from The Judge.

---

## Dual-Mode Courtroom

### Mode 1 — Idea Evaluation (Pro vs. Con)
> *"Should I migrate our monolith to microservices?"*

- **Advocate Pro** argues in favor
- **Advocate Con** argues against
- **The Judge** delivers: `APPROVED` / `REJECTED` / `CONDITIONAL`

### Mode 2 — Head-to-Head Showdown (This vs. That)
> *"LangGraph vs. CrewAI for production agents"*  
> *"Which is the best small cap Indian mutual fund for me?"*

- For open-ended *"best X"* questions, the **Case Framer** searches the web (when Tavily is configured) and locks in **two specific, real-world contenders** before the debate begins.
- **Counsel for Option A** champions Option A & exposes flaws in Option B
- **Counsel for Option B** champions Option B & exposes flaws in Option A
- **The Judge** delivers: `OPTION_A_WINS` / `OPTION_B_WINS` / `TIE_HYBRID`

---

## 5-Stage Pipeline (SSE Streamed)

```
IDLE → FRAMING → CLARIFYING → OPENING_ARGUMENTS → REBUTTALS → DELIBERATING → COMPLETED
                                                                               ↘ ERROR
```

| Stage | Agent(s) | Tools | Execution | Output |
|-------|----------|-------|-----------|--------|
| **1. Case Framing** | Case Framer | Tavily Search (optional) | Sequential | Mode, docket title, 2 specific counsel mandates, clarifying questions |
| **2. Clarification** | User | — | Interactive pause | Personal context (horizon, risk tolerance, budget, etc.) — skippable |
| **3. Opening Arguments** | Counsel 1 + Counsel 2 | LangGraph ReAct + Tavily | `asyncio.gather` (parallel) | 3 evidence-based opening points + source URLs per side |
| **4. Rebuttals** | Counsel 1 + Counsel 2 | LangGraph ReAct + Tavily | `asyncio.gather` (parallel) | 3 counter-evidence rebuttals + source URLs per side |
| **5. Final Verdict** | The Judge | Structured Output | Sequential | Verdict outcome, winning label, confidence score, decisive factors, next steps |

---

## Quick Start

### Prerequisites
- **Node.js** 18+
- **Python** 3.11+
- **Google AI Studio API Key** — [Get one free](https://aistudio.google.com/app/apikey)
- **Tavily Search API Key** *(optional, strongly recommended for live web research)* — [Get one free](https://app.tavily.com/)

### 1. Start the Backend (FastAPI + LangChain)

```bash
cd backend
python -m venv .venv

# Windows PowerShell
.\.venv\Scripts\Activate.ps1
# macOS / Linux
# source .venv/bin/activate

pip install -r requirements.txt
uvicorn main:app --reload --port 8000
```

Backend health check: [http://localhost:8000/api/health](http://localhost:8000/api/health)

### 2. Start the Frontend (React + Vite)

```bash
cd Frontend
npm install
npm run dev
```

Open [http://localhost:5173](http://localhost:5173), click the **Settings** gear icon, and configure:
- **Backend Server URL** (default: `http://localhost:8000`)
- **Google Gemini API Key** (required)
- **Tavily Search API Key** (optional — enables live web search tools for both counsels and framer)

Click **Test Connection** to verify both backend and Gemini connectivity.

---

## Project Structure

```
AI-Courtroom/
├── Frontend/
│   ├── src/
│   │   ├── types/courtroom.ts         # TypeScript domain models & settings
│   │   ├── services/api.ts            # FastAPI REST + SSE client
│   │   ├── hooks/
│   │   │   ├── useCourtroom.ts        # SSE lifecycle, clarification & cancel state
│   │   │   ├── useSettings.ts         # BYOK keys, backend URL & temperatures (localStorage)
│   │   │   └── useHistory.ts          # Saved cases (localStorage)
│   │   ├── components/
│   │   │   ├── ClarificationPanel.tsx # Interactive personal-context Q&A panel
│   │   │   ├── PipelineStepper.tsx    # 5-stage live progress bar
│   │   │   ├── VerdictCard.tsx        # Polymorphic judge ruling display
│   │   │   ├── TranscriptDrawer.tsx   # Collapsible transcript + context + source links
│   │   │   ├── SettingsModal.tsx      # Backend URL, Gemini & Tavily BYOK settings
│   │   │   ├── HistorySidebar.tsx     # Past case drawer
│   │   │   ├── PromptInput.tsx        # Hero prompt input & sample pills
│   │   │   ├── TopBar.tsx             # Header bar
│   │   │   ├── ErrorBoundary.tsx      # React error boundary
│   │   │   └── Toast.tsx              # Toast notifications
│   │   └── App.tsx
│   ├── index.html
│   ├── package.json
│   ├── vite.config.ts
│   ├── tailwind.config.js
│   ├── tsconfig.json
│   └── .env.example
├── backend/
│   ├── main.py              # FastAPI server, SSE streaming, cancel & health endpoints
│   ├── orchestrator.py      # 5-stage async FSM orchestrating all agents
│   ├── models.py            # Pydantic v2 models (camelCase JSON serialization)
│   ├── prompts.py           # Dynamic prompts for Framer, Advocates, Rebuttals & Judge
│   ├── framer.py            # Stage 1: Case framing + optional Tavily lookup + clarifying Qs
│   ├── advocate.py          # Stages 3–4: LangGraph ReAct advocate agents + source extraction
│   ├── judge.py             # Stage 5: Structured verdict agent
│   ├── tools.py             # Tavily web search tool factory
│   ├── requirements.txt     # Python dependencies
│   └── .env.example
└── README.md
```

---

## API Endpoints

| Method | Path | Purpose |
|--------|------|---------|
| `POST` | `/api/case/start` | Start a new courtroom proceeding; returns `{ caseId }` |
| `GET` | `/api/case/{case_id}/stream` | Server-Sent Events stream (`progress`, `framing`, `clarifying`, `opening`, `rebuttal`, `verdict`, `complete`, `error`) |
| `POST` | `/api/case/{case_id}/clarify` | Submit user answers (or `[]` to skip) to resume a paused case |
| `POST` | `/api/case/{case_id}/cancel` | Cancel an active proceeding |
| `POST` | `/api/test-connection` | Verify backend + Gemini API key connectivity |
| `GET` | `/api/health` | Health status and active case count |

---
