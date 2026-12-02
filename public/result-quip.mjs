import { powerUsage } from './match-state.mjs';
/** A clean win describes actual play, not just which buttons were enabled. */
function playedExtraMoves(game) {
    if (game.turnMode !== 'unlimited' || game.perTurn <= 1)
        return false;
    // With no verified move log, do not award a clean-win distinction.
    if (!game.replay?.length)
        return true;
    let played = 0;
    for (const frame of game.replay) {
        if (frame.kind === 'stone') {
            if (frame.color === 1) {
                played++;
                if (played > 1)
                    return true;
            }
            else
                played = 0;
        }
        else if (frame.kind === 'pass' && frame.label.includes('AIがパス')) {
            played = 0;
        }
        else if (frame.kind === 'pass' && frame.label.includes('黒がパス')) {
            played = 0;
        }
    }
    return false;
}
export function resultQuip(game) {
    const provisional = Boolean(game.result?.provisional);
    const won = Boolean(game.result?.won);
    const used = powerUsage(game);
    const usedPower = Object.values(used).some(count => count > 0);
    const cheated = game.handicap > 0 || game.bonus > 0 || game.burstsUsed > 0 || usedPower || playedExtraMoves(game);
    const cleanWin = won && !provisional && !cheated;
    if (provisional)
        return { line: '判定は保留。勝利宣言はまだ早い。', cleanWin: false };
    if (cleanWin)
        return { line: '正攻法で勝っただと？ このゲームで？', cleanWin: true };
    if (!won)
        return {
            line: cheated
                ? (game.aiTurns % 2 ? 'ルールまで破ったのに、まだ強いのか。' : 'ズルしても勝てない。AI、容赦なし。')
                : (game.aiTurns % 2 ? 'まともに囲碁をしたのが敗因かもしれない。' : 'ルールを守った。AIも守った。負けた。'),
            cleanWin: false,
        };
    const completedBurst = Boolean(game.replay?.some(frame => frame.kind === 'combo' && (frame.combo ?? 0) >= 3));
    // The standout action determines the line. Tie-breaking is deterministic,
    // so reopening one result never changes its quote.
    const line = used.bomb
        ? '盤面ごと壊せば、負けようがない。'
        : used.convert ? '敵を倒すより、味方にすればいい。'
            : used.freeze ? '考える時間を与えるとは言っていない。'
                : used.drop ? '石が足りない？ なら増やそう。'
                    : game.burstsUsed ? (game.aiTurns % 2 && completedBurst
                        ? 'AIは次の一手を読んだ。人間は3手打った。'
                        : 'これが、人類の戦い方だ。')
                        : game.handicap ? '始まる前から、少しだけ勝っていた。'
                            : game.bonus ? '勝負は盤上だけで決まると思ったか。'
                                : '一手ずつ打つとは約束していない。';
    return { line, cleanWin: false };
}
