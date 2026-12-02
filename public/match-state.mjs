export const POWER_USES = { freeze: 1, bomb: 1, convert: 2, drop: 3 };
export function createMatch(size, settings, generation) {
    const { handicap, perTurn, turnMode, bonus, visits } = settings;
    const allowance = turnMode === 'burst' ? 1 : perTurn;
    const enabledPowers = { ...settings.enabledPowers };
    const charges = {
        freeze: enabledPowers.freeze ? POWER_USES.freeze : 0,
        bomb: enabledPowers.bomb ? POWER_USES.bomb : 0,
        convert: enabledPowers.convert ? POWER_USES.convert : 0,
        drop: enabledPowers.drop ? POWER_USES.drop : 0,
    };
    const burstMax = turnMode === 'burst' ? settings.burstMax : 0;
    return {
        safetyThreats: [],
        board: new Uint8Array(size * size), seen: new Set(), mode: 'setup',
        handicap, setupPlaced: 0, perTurn, turnMode, remaining: allowance, turnAllowance: allowance,
        burstMax, burstsLeft: burstMax, burstsUsed: 0, burstActive: false, opportunity: null,
        bonus, visits, aiTurns: 0, consecutivePasses: 0,
        captures: { 1: 0, 2: 0 }, deadStones: new Set(), scoringNext: null,
        scoringSuggested: new Set(), scoringEvaluation: 'pending',
        enabledPowers, charges,
        frozen: 0, selectedPower: null, hints: [], turnPlayed: false,
        situation: null, displaySituation: null, tactic: null, ownershipView: false,
        last: -1, preview: -1, busy: false, generation,
    };
}
/** Restore the normal allowance and clear the preceding turn's burst flag. */
export function beginBlackTurn(game) {
    game.mode = 'player';
    game.turnAllowance = game.turnMode === 'burst' ? 1 : game.perTurn;
    game.remaining = game.turnAllowance;
    game.burstActive = false;
    game.turnPlayed = false;
}
/** Shared by results and the win record; unused but enabled powers are not cheats. */
export function powerUsage(game) {
    const used = {};
    for (const type of Object.keys(POWER_USES)) {
        used[type] = game.enabledPowers[type]
            ? Math.max(0, POWER_USES[type] - game.charges[type]) : 0;
    }
    return used;
}
