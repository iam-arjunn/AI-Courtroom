// ─── Case Mode ───────────────────────────────────────────────────────────────
export type CaseMode = 'SINGLE_IDEA' | 'THIS_VS_THAT';

// ─── Orchestrator FSM States ─────────────────────────────────────────────────
export type OrchestratorState =
  | 'IDLE'
  | 'FRAMING'
  | 'CLARIFYING'
  | 'OPENING_ARGUMENTS'
  | 'REBUTTALS'
  | 'DELIBERATING'
  | 'COMPLETED'
  | 'ERROR';

// ─── Stage 1 Output: Case Framing ───────────────────────────────────────────
export interface CaseFraming {
  caseMode: CaseMode;
  caseTitle: string;
  counsel1Label: string;
  counsel2Label: string;
  counsel1Thesis: string;
  counsel2Thesis: string;
}

// ─── Clarification ──────────────────────────────────────────────────────────
export interface ClarifyingQuestion {
  id: string;
  question: string;
  fromCounsel: string;
  purpose: string;
}

export interface ClarifyingAnswer {
  id: string;
  question: string;
  answer: string;
}

// ─── Stage 2 Output: Opening Arguments ──────────────────────────────────────
export interface OpeningArgument {
  counselLabel: string;
  points: string[];
  sources?: string[];
}

// ─── Stage 3 Output: Rebuttals ──────────────────────────────────────────────
export interface Rebuttal {
  counselLabel: string;
  rebuttalPoints: string[];
  sources?: string[];
}

// ─── Stage 4 Output: Judge Verdict ──────────────────────────────────────────
export type SingleIdeaOutcome = 'APPROVED' | 'REJECTED' | 'CONDITIONAL';
export type ComparisonOutcome = 'OPTION_A_WINS' | 'OPTION_B_WINS' | 'TIE_HYBRID';
export type VerdictOutcome = SingleIdeaOutcome | ComparisonOutcome;

export interface JudgeVerdict {
  verdictOutcome: VerdictOutcome;
  winningLabel: string;
  confidenceScore: number;
  executiveSummary: string;
  decisiveFactors: string[];
  conditionsOrNextSteps: string[];
}

// ─── Full Court Case Record ─────────────────────────────────────────────────
export interface CourtCase {
  id: string;
  userPrompt: string;
  framing: CaseFraming;
  clarifyingAnswers?: ClarifyingAnswer[];
  openingArguments: [OpeningArgument, OpeningArgument];
  rebuttals: [Rebuttal, Rebuttal];
  verdict: JudgeVerdict;
  createdAt: string;
}

// ─── Application Settings ───────────────────────────────────────────────────
export interface AppSettings {
  apiKey: string;
  tavilyApiKey: string;
  backendUrl: string;
  model: string;
  advocateTemperature: number;
  judgeTemperature: number;
}

export const DEFAULT_SETTINGS: AppSettings = {
  apiKey: '',
  tavilyApiKey: '',
  backendUrl: 'http://localhost:8000',
  model: 'gemini-3.5-flash-lite',
  advocateTemperature: 0.8,
  judgeTemperature: 0.2,
};

export const AVAILABLE_MODELS = [
  { value: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash-Lite (Recommended)' },
  { value: 'gemini-3.5-flash', label: 'Gemini 3.5 Flash' },
  { value: 'gemini-3-flash-preview', label: 'Gemini 3 Flash Preview' },
] as const;

export const DEPRECATED_MODEL_MIGRATIONS: Record<string, string> = {
  'gemini-2.5-flash': 'gemini-3.5-flash-lite',
  'gemini-2.0-flash': 'gemini-3.5-flash-lite',
};

// ─── Step Progress Callback ─────────────────────────────────────────────────
export interface StepProgress {
  state: OrchestratorState;
  caseMode?: CaseMode;
  message: string;
  counsel1Label?: string;
  counsel2Label?: string;
}

// ─── Toast Notification ─────────────────────────────────────────────────────
export type ToastType = 'success' | 'error' | 'info' | 'warning';

export interface ToastMessage {
  id: string;
  type: ToastType;
  title: string;
  message: string;
}
