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
export type HistoryStorageMode = 'indexeddb' | 'supabase';

export interface AppSettings {
  apiKey: string;
  tavilyApiKey: string;
  model: string;
  advocateTemperature: number;
  judgeTemperature: number;
  maxTrials: number;
  maxTurnsPerTrial: number;
  tokenLimit: number;
  allowMidTrialQuestions: boolean;
  maxQuestionsPerTrial: number;
  enableJuryPanel: boolean;
  enableFactCheck: boolean;
  historyStorageMode: HistoryStorageMode;
  supabaseUrl: string;
  supabaseAnonKey: string;
  supabaseTable: string;
}

export const DEFAULT_SETTINGS: AppSettings = {
  apiKey: '',
  tavilyApiKey: '',
  model: 'gemini-3.5-flash-lite',
  advocateTemperature: 0.8,
  judgeTemperature: 0.2,
  maxTrials: 5,
  maxTurnsPerTrial: 3,
  tokenLimit: 16000,
  allowMidTrialQuestions: true,
  maxQuestionsPerTrial: 1,
  enableJuryPanel: true,
  enableFactCheck: true,
  historyStorageMode: 'indexeddb',
  supabaseUrl: '',
  supabaseAnonKey: '',
  supabaseTable: 'courtroom_history',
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


// ─── Tournament Engine Types (v3) ──────────────────────────────────────────────

export interface SourceItem {
  title: string;
  url: string;
}

export interface FactCheckResult {
  status: 'VERIFIED' | 'PARTIAL' | 'UNVERIFIED';
  note: string;
  flaggedClaims: string[];
}

export interface JudgeVote {
  judgeRole: string;
  scoreCounsel1: number;
  scoreCounsel2: number;
  winnerSeat: 'c1' | 'c2';
  winnerCandidate: string;
  rationale: string;
  keyPoint: string;
}

export interface TranscriptEntry {
  speaker: string;
  seat: 'c1' | 'c2';
  candidate: string;
  turn: number;
  argument: string;
  verification?: FactCheckResult | null;
}

export interface MidTrialQuestion {
  questionId: string;
  trialNumber: number;
  turn: number;
  fromCounsel: string;
  question: string;
  purpose: string;
  answer?: string;
}

export interface PrePlanQuestion {
  id: string;
  question: string;
  purpose: string;
}

export interface TrialPlan {
  numTrials: number;
  turnsPerTrial: number;
  candidates: string[];
  estimatedTokens: number;
  estimatedSeconds: number;
  rationale: string;
  needsClarification?: boolean;
  clarifyingQuestions?: PrePlanQuestion[];
}

export interface TrialResult {
  trialNumber: number;
  counsel1Name: string;
  counsel2Name: string;
  c1Candidate: string;
  c2Candidate: string;
  winnerCounsel: string;
  winnerCandidate: string;
  loserCandidate: string;
  scoreCounsel1: number;
  scoreCounsel2: number;
  keyPoints: string[];
  judgeReasoning: string;
  summaryForNextTrial: string;
  voteTally?: string;
  unanimous?: boolean;
  juryVotes?: JudgeVote[];
  tokensUsed?: number;
  sources: SourceItem[];
  transcript: TranscriptEntry[];
}

export interface TournamentVerdict {
  sessionId: string;
  isPartial: boolean;
  canResume: boolean;
  completedTrials: number;
  totalTrials: number;
  championCandidate: string;
  championCounsel: string;
  executiveSummary: string;
  decisiveFactors: string[];
  conditionsOrNextSteps: string[];
  tokensUsed?: number;
  estimatedTokens?: number;
  trials: TrialResult[];
  qaNotes: MidTrialQuestion[];
}

export interface TournamentSettings {
  maxTrials: number;
  maxTurnsPerTrial: number;
  tokenLimit: number;
  allowMidTrialQuestions: boolean;
  maxQuestionsPerTrial: number;
}

export interface TrialStartEvent {
  sessionId: string;
  trialNumber: number;
  totalTrials: number;
  counsel1Name: string;
  counsel2Name: string;
  c1Candidate: string;
  c2Candidate: string;
  turnsPerTrial: number;
  tokensUsed?: number;
  message: string;
}

export interface TurnEvent {
  trialNumber: number;
  totalTrials: number;
  turnsPerTrial: number;
  speaker: string;
  seat: 'c1' | 'c2';
  candidate: string;
  turn: number;
  argument: string;
  verification?: FactCheckResult | null;
  tokensUsed?: number;
}

export interface JudgingEvent {
  trialNumber: number;
  totalTrials: number;
  tokensUsed?: number;
  message: string;
}

export interface TournamentErrorEvent {
  sessionId?: string;
  message: string;
  canRetry?: boolean;
  completedTrials?: number;
}

export interface AskUserEvent {
  sessionId: string;
  questionId: string;
  trialNumber: number;
  turn: number;
  fromCounsel: string;
  question: string;
  purpose: string;
}

export interface TournamentHistoryRecord {
  id: string;
  kind: 'TOURNAMENT';
  userPrompt: string;
  verdict: TournamentVerdict;
  createdAt: string;
}

export type HistoryEntry = CourtCase | TournamentHistoryRecord;

export function isTournamentHistoryRecord(
  entry: HistoryEntry,
): entry is TournamentHistoryRecord {
  return 'kind' in entry && entry.kind === 'TOURNAMENT';
}
