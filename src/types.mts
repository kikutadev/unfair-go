import type {ReplayFrame} from './replay.mjs';
import type {EvaluationSample} from './diagnostics.mjs';
/** Stable contracts shared by the UI, game state, and persistence. */
export type Stone = 0 | 1 | 2;
export type BoardSize = 9 | 13 | 19;
export type GameMode = 'setup' | 'tutorial' | 'player' | 'ai' | 'scoring' | 'done';
export type TurnMode = 'burst' | 'unlimited';
export type Power = 'freeze' | 'bomb' | 'convert' | 'drop';
export type Charges = Record<Power, number>;
export type EnabledPowers = Record<Power, boolean>;

export interface AreaScore { black: number; white: number; winner: number; endReason?: 'passes'; manualDead?: boolean; deadCount?: number; provisional?: boolean; }
export interface GameResult extends AreaScore { won: boolean; }
export interface TacticalPlan {
  kind: 'capture' | 'pressure' | 'opening' | 'none';
  moves: number[];
  stones: number[];
  stonesCount: number;
  description: string;
  score?: number;
}
export interface SafetyThreat { stones: number[]; point: number; captured: number; }
export interface SituationSnapshot {
  key: string;
  value: number[];
  ownership: number[];
  policy: number[];
}
export interface GameState {
  board: Uint8Array; seen: Set<string>; mode: GameMode;
  handicap: number; setupPlaced: number; perTurn: number; turnMode: TurnMode;
  remaining: number; turnAllowance: number; burstMax: number; burstsLeft: number;
  burstsUsed: number; burstActive: boolean; opportunity: TacticalPlan | null;
  bonus: number; visits: number; aiTurns: number; consecutivePasses: number;
  captures: Record<number, number>; deadStones: Set<number>;
  scoringNext: 'ai' | 'player' | null;
  scoringSuggested: Set<number>; scoringEvaluation: 'pending' | 'ready' | 'failed';
  enabledPowers: EnabledPowers; charges: Charges;
  frozen: number; selectedPower: Power | null; hints: {index:number}[];
  turnPlayed: boolean; situation: SituationSnapshot | null;
  displaySituation: SituationSnapshot | null; tactic: TacticalPlan | null;
  ownershipView: boolean; last: number; preview: number;
  busy: boolean; generation: number;
  safetyThreats: SafetyThreat[];
  replay?: ReplayFrame[];
  diagnosticEvaluations?: EvaluationSample[];
  result?: GameResult;
}

export interface EngineInitRequest { type: 'init'; boardSize: BoardSize; }
export interface EngineMove { point:number; color:number; }
export interface EngineEvalRequest { type: 'eval'; board: number[]; color: number; komi: number; includeOwnership?: boolean; history?:EngineMove[]; }
export interface EngineSearchRequest {type: 'search'; board: number[]; color: number; komi: number; maxVisits: number; maxTimeMs: number; history?:EngineMove[]; forbidden?:number[];}
export type EngineRequest = EngineInitRequest | EngineEvalRequest | EngineSearchRequest;
export interface EngineInitReply { backend: string; }
export interface EngineEvalReply { value: number[]; ownership: number[]; policy: number[]; }
export interface EngineSearchReply { best: number; visits: number; }
