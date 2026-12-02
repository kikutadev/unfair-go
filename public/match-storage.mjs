import { boardKey, BLACK, WHITE } from './rules.mjs';
const activeModes = ['player', 'ai', 'scoring', 'done'];
const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
/** Only persistent fields survive: search/hint caches are deliberately discarded. */
export function makeSavedMatch(game, size, hint) {
    if (!activeModes.includes(game.mode))
        return null;
    const { board, seen, deadStones, scoringSuggested, situation, displaySituation, tactic, opportunity, hints, safetyThreats, ...state } = game;
    return { version: 1, size, hint, game: { ...state, board: [...board], seen: [...seen],
            deadStones: [...deadStones], scoringSuggested: [...scoringSuggested] } };
}
/** Check the JSON boundary before allocating board/history or trusting saved settings. */
export function readSavedMatch(input) {
    if (!isRecord(input) || input.version !== 1 || ![9, 13, 19].includes(input.size)
        || !isRecord(input.game))
        return null;
    const saved = input.game;
    const size = input.size;
    if (!activeModes.includes(saved.mode)
        || !Array.isArray(saved.board) || saved.board.length !== size * size
        || saved.board.some(x => ![0, BLACK, WHITE].includes(x))
        || !Array.isArray(saved.seen) || !saved.seen.every(x => typeof x === 'string')
        || (saved.mode !== 'done' && !saved.seen.includes(boardKey(Uint8Array.from(saved.board))))
        || !['burst', 'unlimited'].includes(saved.turnMode)
        || ![24, 48, 96].includes(saved.visits)
        || !Number.isInteger(saved.perTurn) || saved.perTurn < 1 || saved.perTurn > 5
        || !isRecord(saved.charges) || !isRecord(saved.enabledPowers)
        || !Array.isArray(saved.deadStones) || !Array.isArray(saved.scoringSuggested)
        || (saved.mode === 'done' && !isRecord(saved.result)))
        return null;
    return { size, hint: Boolean(input.hint), saved: saved };
}
