import {boardKey, BLACK, WHITE} from './rules.mjs';
import type {BoardSize, GameMode, GameState, TurnMode} from './types.mjs';

/** Local storage contains JSON, never a trusted GameState. */
export type StoredGame = Omit<GameState,
  'board' | 'seen' | 'deadStones' | 'scoringSuggested' | 'situation' |
  'displaySituation' | 'tactic' | 'opportunity' | 'hints' | 'safetyThreats'> & {
    board: number[]; seen: string[]; deadStones: number[]; scoringSuggested: number[];
  };
export interface SavedMatch {version: 1; size: BoardSize; hint: boolean; game: StoredGame;}
export type LoadedMatch = {size: BoardSize; hint: boolean; saved: StoredGame};

const activeModes: GameMode[] = ['player','ai','scoring','done'];
const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

/** Only persistent fields survive: search/hint caches are deliberately discarded. */
export function makeSavedMatch(game: GameState,size: BoardSize,hint: boolean): SavedMatch | null {
  if (!activeModes.includes(game.mode)) return null;
  const {board,seen,deadStones,scoringSuggested,situation,displaySituation,
    tactic,opportunity,hints,safetyThreats,...state} = game;
  return {version:1,size,hint,game:{...state,board:[...board],seen:[...seen],
    deadStones:[...deadStones],scoringSuggested:[...scoringSuggested]}};
}

/** Check the JSON boundary before allocating board/history or trusting saved settings. */
export function readSavedMatch(input: unknown): LoadedMatch | null {
  if(!isRecord(input) || input.version!==1 || ![9,13,19].includes(input.size as number)
    || !isRecord(input.game))return null;
  const saved=input.game;
  const size=input.size as BoardSize;
  if(!activeModes.includes(saved.mode as GameMode)
    || !Array.isArray(saved.board) || saved.board.length!==size*size
    || saved.board.some(x=>![0,BLACK,WHITE].includes(x))
    || !Array.isArray(saved.seen) || !saved.seen.every(x=>typeof x==='string')
    || (saved.mode!=='done' && !saved.seen.includes(boardKey(Uint8Array.from(saved.board))))
    || !['burst','unlimited'].includes(saved.turnMode as TurnMode)
    || ![24,48,96].includes(saved.visits as number)
    || !Number.isInteger(saved.perTurn) || (saved.perTurn as number)<1 || (saved.perTurn as number)>5
    || !isRecord(saved.charges) || !isRecord(saved.enabledPowers)
    || !Array.isArray(saved.deadStones) || !Array.isArray(saved.scoringSuggested)
    || (saved.mode==='done' && !isRecord(saved.result)))return null;
  return {size,hint:Boolean(input.hint),saved:saved as unknown as StoredGame};
}
