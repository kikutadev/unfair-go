/** Validate the NN channels before ever displaying a confidence or score.
 * Invalid/broken evaluations must fail closed, not saturate at 0/100 or print quadrillions.
 * The theoretical final lead is bounded by board area, komi and handicap points.
 */
export function plausibleEvaluation(values, blackBonus = 0, size = 9) {
    if (!Array.isArray(values) || values.length !== 5 || !values.every(Number.isFinite)
        || ![9, 13, 19].includes(size) || !Number.isFinite(blackBonus))
        return false;
    const maxLead = size * size + 7.5 + Math.abs(blackBonus);
    return values.slice(0, 3).every(v => Math.abs(v) <= 80)
        && values.slice(3, 5).every(v => Math.abs(v * 20) <= maxLead);
}
/** Convert raw logits from kgeEval (always requested from Black's perspective here). */
export function blackWinProbability(values) {
    if (!Array.isArray(values) || values.length < 5 || !values.slice(0, 3).every(Number.isFinite))
        return null;
    const maxLogit = Math.max(...values.slice(0, 3));
    const weights = values.slice(0, 3).map(value => Math.exp(value - maxLogit));
    const total = weights.reduce((sum, value) => sum + value, 0);
    if (!Number.isFinite(total) || total <= 0)
        return null;
    return (weights[0] + weights[2] * .5) / total;
}
/** Express predicted score lead from the player's side, including the fixed black bonus. */
export function expectedBlackLead(values, blackBonus, size = 9) {
    if (!plausibleEvaluation(values, blackBonus, size))
        return null;
    // b10c128 (v8) has the standard KataGo lead multiplier of 20 for raw NN values.
    return blackBonus + values[4] * 20;
}
/** Produce honest labels with clearly defined units and perspectives. */
export function formatSituation(values, blackBonus, size = 9) {
    if (!plausibleEvaluation(values, blackBonus, size))
        return null;
    const blackWin = blackWinProbability(values);
    const lead = expectedBlackLead(values, blackBonus, size);
    if (blackWin === null || lead === null)
        return null;
    const blackPercent = Math.min(100, Math.max(0, blackWin * 100));
    const sign = lead >= 0 ? '黒' : '白';
    return {
        blackPercent,
        blackLabel: '黒 ' + blackPercent.toFixed(1) + '%',
        whiteLabel: '白 ' + (100 - blackPercent).toFixed(1) + '%',
        leadLabel: '予想目数差 ' + sign + ' +' + Math.abs(lead).toFixed(1) + '目',
    };
}
