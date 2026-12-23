export interface TrialSettings {
    maxTrials: number;
    maxTurnsPerTrial: number;
    tokenLimit: number;
}

export interface TrialPlan {
    num_trials: number;
    turns_per_trial: number;
    estimated_tokens: number;
    estimated_seconds: number;
    total_calls: number;
    token_limit: number;
    candidates: string[];
    reasoning: string;
}

export interface TrialTurn {
    speaker: "A1" | "A2";
    candidate: string;
    turn: number;
    argument: string;
}

export interface TrialResult {
    trial_number: number;
    a1_candidate: string;
    a2_candidate: string;
    winner_agent: "A1" | "A2";
    winner_candidate: string;
    loser_candidate: string;
    score_a1: number;
    score_a2: number;
    judge_reasoning: string;
    transcript: TrialTurn[];
}

export const DEFAULT_TRIAL_SETTINGS: TrialSettings = {
    maxTrials: 5,
    maxTurnsPerTrial: 3,
    tokenLimit: 16000,
};
