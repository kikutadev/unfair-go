import { BLACK, WHITE, EMPTY, placeStone } from './rules.mjs';
export const LESSON_SIZE = 9;
export const LESSON_STEPS = [
    { title: '① 黒石を置こう', text: 'あなたは黒石。線の交わる光った場所に石を置いてみよう。', action: '中央の交点をタップ', target: 40 },
    { title: '② 白石を取ろう', text: '白石の上下左右の空き場所が「呼吸点」。最後の1つを塞ぐと石を取れる。', action: '白石の真下をタップ', target: 49 },
    { title: '③ 3連打で逆転しよう！', text: '白石は逃げ道が3つある。普通は白に逃げられるけど、3連打なら一気に塞げる。「3連打 発動」を押し、白石の左右と下に打って取ろう。', action: '3連打で白石を取る', target: null },
    { title: '練習完了！', text: '本番のルールを選ぼう。反則技ぜんぶの普通モードも、AIに正面から挑む最強モードも選べるよ。', action: '対戦条件を選ぶ', target: null },
];
export function createTutorial() { return { stage: 0, board: new Uint8Array(81), placed: 0, locked: false, burstArmed: false }; }
export function nextTutorialStage(state) {
    state.stage++;
    state.placed = 0;
    state.locked = false;
    state.burstArmed = false;
    if (state.stage === 1 || state.stage === 2) {
        state.board = new Uint8Array(81);
        state.board[40] = WHITE;
        state.board[31] = BLACK;
        if (state.stage === 1)
            for (const p of [39, 41])
                state.board[p] = BLACK;
    }
    return state;
}
export function lessonBoardTap(state, index) {
    if (state.locked)
        return { ok: false, message: '演出が終わるまで待ってね' };
    if (state.stage === 0 && index !== 40)
        return { ok: false, message: '中央の光った交点をタップ' };
    if (state.stage === 1 && index !== 49)
        return { ok: false, message: '白石の真下の交点をタップ' };
    if (state.stage === 2) {
        if (!state.burstArmed)
            return { ok: false, message: 'まず「3連打 発動」を押してね' };
        if (![39, 41, 49].includes(index))
            return { ok: false, message: '白石の空いている逃げ道を塞ごう。左右と下の3か所だよ' };
    }
    if (state.stage > 2)
        return { ok: false, message: LESSON_STEPS[state.stage].action };
    const before = state.board;
    const move = placeStone(before, LESSON_SIZE, index, BLACK);
    if (!move.ok)
        return { ok: false, message: move.error };
    const captured = Array.from(before.keys()).filter(p => before[p] === WHITE && move.board[p] === EMPTY);
    state.board = move.board;
    state.placed++;
    const done = state.stage === 2 ? state.placed === 3 : true;
    if (done)
        state.locked = true;
    return { ok: true, done, kind: captured.length ? 'capture' : 'place', target: index, captured, number: state.placed };
}
export function lessonBurst(state) {
    if (state.stage !== 2 || state.locked || state.burstArmed)
        return { ok: false };
    state.burstArmed = true;
    return { ok: true };
}
