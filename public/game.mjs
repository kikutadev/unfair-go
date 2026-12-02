import { LocalAiSession } from './local-ai-session.mjs';
import { chooseWhiteMove } from './white-move.mjs';
import { ReplayPlayer, addReplayFrame, archiveReplay, loadLastReplay, validReplay } from './replay.mjs';
import { BLACK, WHITE, EMPTY, boardKey, placeStone, useMagic, groupAt, automaticHandicapLocations } from './rules.mjs';
import { makeSavedMatch, readSavedMatch } from './match-storage.mjs';
import { archiveFinishedMatch } from './match-archive.mjs';
import { renderGameView, renderFrameView, renderEngineLoading, renderAiIndicator, renderDetailsPanel, formatPosition } from './ui-view.mjs';
import { SituationRefresher } from './situation-refresh.mjs';
import { formatMatchRecord, formatDiagnosticData } from './diagnostics.mjs';
import { matchStats, recordVerifiedLoss } from './match-stats.mjs';
import { immediateBlackCaptureThreats } from './tactics.mjs';
import { createTutorial, nextTutorialStage, lessonBoardTap, lessonBurst } from './tutorial.mjs';
import { createMatch, beginBlackTurn } from './match-state.mjs';
import { applyAutomaticScoring, reviewScore, winRecord } from './match-result.mjs';
import { bindShareActions } from './share-actions.mjs';
import { BoardInput } from './board-input.mjs';
import { bindRecordsScreen } from './records-screen.mjs';
import { MATCH_PRESETS } from './match-presets.mjs';
import { stoneImpact, captureBurst, burstStart, comboBurst, bombBurst, freezeBurst, convertBurst, resultBurst, guideSuccess, clearEffects, popup } from './effects.mjs';
let SIZE = 9;
const KOMI = 7.5;
let setupEnabledPowers = { freeze: false, bomb: false, convert: false, drop: false };
// IDs in index.html are fixed; each control exists before this module is loaded.
const $ = (id) => document.getElementById(id);
const LETTERS = 'ABCDEFGHJKLMNOPQRST';
const ai = new LocalAiSession(() => new Worker('./engine/worker.js'), progressOnly => {
    if (progressOnly)
        renderEngineLoading(game, ai.status);
    else {
        renderAiIndicator(ai.status);
        render();
    }
});
const engine = ai.engine;
let replayPlayer;
let lastReplay = loadLastReplay();
let game;
let tutorial = null;
let boardZoomed = false;
let customExpanded = false;
let detailsOpen = false;
let scoringAdjustOpen = false;
let matchStartedAtMs = 0;
let restartInProgress = false;
// A restored turn must resume after the Worker is ready, including later retries.
let pendingRestore = null;
const boardInput = new BoardInput(() => SIZE, point => tapPoint(point), () => render());
function centerZoomedBoard() {
    if (!boardZoomed)
        return;
    const element = $('boardContainer');
    element.scrollLeft = (element.scrollWidth - element.clientWidth) / 2;
    element.scrollTop = (element.scrollHeight - element.clientHeight) / 2;
}
const SAVED_MATCH_KEY = 'unfair-go-current-v1';
const CONCEPT_SEEN_KEY = 'unfair-go-concept-v1';
// undefined means this page has not synchronized storage yet; null means no active match.
let lastSavedMatch;
let saveFailureReportedFor = null;
const errorMessage = (error) => error instanceof Error ? error.message : String(error);
/** Save only actual matches, not a tutorial or a setup preview. */
function saveMatch() {
    try {
        const snapshot = makeSavedMatch(game, SIZE, $('hint').checked);
        // Multiple redraws can occur for a single change; do not write identical JSON.
        const text = snapshot ? JSON.stringify(snapshot) : null;
        if (text === lastSavedMatch)
            return;
        if (text === null)
            localStorage.removeItem(SAVED_MATCH_KEY);
        else
            localStorage.setItem(SAVED_MATCH_KEY, text);
        lastSavedMatch = text;
        saveFailureReportedFor = null;
    }
    catch (error) {
        // Repeating on every redraw would flood the UI; notify once per failure period.
        const phase = game.mode === 'setup' ? 'setup' : 'match';
        if (saveFailureReportedFor !== phase) {
            saveFailureReportedFor = phase;
            console.warn('反則囲碁: 対局の自動保存に失敗しました', error);
            say('対局の自動保存ができません。ブラウザの保存領域をご確認ください。');
        }
    }
}
/** Restore position, turn and exact cheats without silently starting over. */
function restoreMatch(snapshot) {
    const loaded = readSavedMatch(snapshot);
    if (!loaded)
        return false;
    const { saved, size, hint } = loaded;
    SIZE = size;
    boardZoomed = SIZE > 9;
    $('size').value = String(SIZE);
    for (const [id, value] of [['aiVisits', saved.visits], ['handicap', saved.handicap],
        ['multi', saved.perTurn], ['turnMode', saved.turnMode], ['burstMax', saved.burstMax],
        ['bonus', saved.bonus]])
        $(String(id)).value = String(value);
    setupEnabledPowers = { ...saved.enabledPowers };
    $('hint').checked = hint;
    const fresh = freshGame();
    game = { ...fresh, ...saved, board: Uint8Array.from(saved.board), seen: new Set(saved.seen),
        deadStones: new Set(saved.deadStones || []),
        scoringSuggested: new Set(saved.scoringSuggested || []),
        situation: null, displaySituation: null, tactic: null, opportunity: null, hints: [],
        safetyThreats: [], busy: saved.mode === 'ai', generation: fresh.generation };
    if (game.mode === 'scoring') {
        game.scoringEvaluation = 'pending';
        game.deadStones.clear();
        scoringAdjustOpen = false;
    }
    if (game.replay && !validReplay({ size: SIZE, frames: game.replay }))
        game.replay = undefined;
    pendingRestore = ['player', 'ai', 'scoring'].includes(game.mode)
        ? { generation: game.generation, mode: game.mode } : null;
    matchStartedAtMs = ['player', 'ai', 'scoring'].includes(game.mode) ? performance.now() : 0;
    say(game.mode === 'done' ? '前回の対局結果を復元しました。' : '中断した対局を復元しました。');
    render();
    if (game.mode === 'done')
        showResultScene();
    centerZoomedBoard();
    return true;
}
/** Start local KataGo with a fresh Worker, then refresh any setup guidance. */
async function loadEngine() {
    const size = SIZE;
    const generation = game.generation;
    const started = await ai.load(size);
    if (game.generation !== generation || size !== SIZE)
        return;
    if (started) {
        if (pendingRestore?.generation === generation && game.mode === pendingRestore.mode) {
            const mode = pendingRestore.mode;
            pendingRestore = null;
            if (mode === 'ai') {
                // Resume White's pending turn once, without counting another Black pass.
                game.busy = false;
                game.mode = 'player';
                void finishPlayerTurn(false, true);
            }
            else if (mode === 'scoring') {
                game.scoringEvaluation = 'pending';
                render();
                void analyzeScoring();
            }
            else {
                say('対局を復元しました。あなたの番です。');
                void refreshSituation();
            }
        }
        else if (game.mode === 'setup') {
            say(game.handicap > game.setupPlaced
                ? `先置きする黒石をあと${game.handicap - game.setupPlaced}個置いてください。` : '');
        }
    }
    else if (ai.status.failure) {
        if (pendingRestore?.generation === generation) {
            if (game.mode === 'ai')
                game.busy = false;
            if (game.mode === 'scoring')
                game.scoringEvaluation = 'failed';
            render();
        }
        say('AIの起動に失敗: ' + ai.status.failure);
    }
}
/** A first-run guided training match, not a sequence of text slides. */
function finishGuide() {
    if (!tutorial)
        return;
    tutorial = null;
    clearEffects();
    try {
        localStorage.setItem('unfair-go-hands-on-v4', 'done');
    }
    catch (_) { }
    reset();
    if (!ai.status.ready && !ai.status.loading)
        void loadEngine();
    $('guidePanel').hidden = true;
    $('setupScreen').scrollTop = 0;
    $('setupTitle').focus({ preventScroll: true });
}
function beginGuide() {
    tutorial = null;
    const sizeChanged = SIZE !== 9;
    if (sizeChanged) {
        SIZE = 9;
        $('size').value = '9';
        $('aiVisits').value = '48';
    }
    const reloading = reset();
    if (sizeChanged && !reloading)
        void loadEngine();
    tutorial = createTutorial();
    game.mode = 'tutorial';
    game.board = tutorial.board;
    game.ownershipView = false;
    game.situation = null;
    game.seen = new Set([boardKey(game.board)]);
    clearEffects();
    say('まず光る交点をタップ！');
    render();
    $('guidePanel').scrollIntoView({ block: 'start', behavior: 'smooth' });
}
function tutorialAdvance() {
    const origin = tutorial;
    const stage = tutorial?.stage;
    setTimeout(() => {
        if (!origin || tutorial !== origin || origin.stage !== stage)
            return;
        nextTutorialStage(tutorial);
        game.board = tutorial.board;
        game.situation = null;
        game.ownershipView = false;
        game.last = -1;
        game.hints = [];
        game.seen = new Set([boardKey(game.board)]);
        render();
    }, 950);
}
function tutorialBoardClick(index) {
    if (!tutorial)
        return;
    const event = lessonBoardTap(tutorial, index);
    if (!event.ok) {
        $('guideFeedback').textContent = event.message;
        return;
    }
    game.board = tutorial.board;
    game.last = index;
    game.seen = new Set([boardKey(game.board)]);
    render();
    stoneImpact(index, SIZE, 'black');
    if (event.captured.length)
        captureBurst(index, SIZE, event.captured);
    if (tutorial.stage === 2 && event.done) {
        comboBurst(3);
        guideSuccess('3連打で白石を捕獲！');
    }
    $('guideFeedback').textContent = event.captured.length
        ? tutorial.stage === 2 ? '白石を取った！ この瞬間に連打を使うのがコツ。' : '白石を取った！ 正解！'
        : tutorial.stage === 2 ? `${tutorial.placed}/3手。残りの逃げ道を塞ごう！` : '成功！';
    if (event.done)
        tutorialAdvance();
}
function guideContinue() {
    if (tutorial?.stage === 3)
        finishGuide();
}
/** DOM settings are converted once into a fresh, independently testable match. */
function freshGame() {
    return createMatch(SIZE, {
        handicap: Number($('handicap').value),
        perTurn: Number($('multi').value),
        turnMode: $('turnMode').value,
        burstMax: Number($('burstMax').value),
        bonus: Number($('bonus').value),
        visits: Number($('aiVisits').value),
        enabledPowers: setupEnabledPowers,
    }, (game?.generation ?? 0) + 1);
}
/** Reset game settings and clear any deferred AI analysis results. */
function reset() {
    pendingRestore = null;
    scoringAdjustOpen = false;
    const wasBusy = game?.busy;
    if (game && game.mode !== 'setup')
        customExpanded = false;
    tutorial = null;
    detailsOpen = false;
    boardInput.reset();
    matchStartedAtMs = 0;
    $('gameMenu').open = false;
    clearEffects();
    $('share').textContent = '共有';
    $('imageCopy').textContent = '画像コピー';
    $('imageSave').textContent = '画像保存';
    document.getElementById('resultCurtain').hidden = true;
    game = freshGame();
    situationRefresher.clearQueued();
    game.seen.add(boardKey(game.board));
    say(game.handicap ? `先置きする黒石をあと${game.handicap}個置いてください。` : '');
    showRecord();
    render();
    return wasBusy ? loadEngine() : null;
}
/** Format one board point in standard GTP-like coordinates. */
function positionName(index) { return formatPosition(index, SIZE); }
/** Safely display short status text without injecting HTML. */
function say(message, important = false) {
    $('message').textContent = message;
    $('gameStatus').classList.toggle('is-important', important);
}
/** Keep panel state in the controller; its DOM projection belongs to ui-view. */
function syncPanels() {
    detailsOpen = renderDetailsPanel(game, detailsOpen);
}
function closeDetails(restoreFocus = false) {
    if (!detailsOpen)
        return;
    detailsOpen = false;
    syncPanels();
    if (restoreFocus)
        $('detailsToggle').focus();
}
function toggleDetails() {
    detailsOpen = !detailsOpen;
    syncPanels();
    if (detailsOpen)
        $('detailsClose').focus();
    else
        $('detailsToggle').focus();
}
function handlePanelKeys(event) {
    if (event.key === 'Escape') {
        if (detailsOpen) {
            event.preventDefault();
            closeDetails(true);
        }
        return;
    }
    if (event.key !== 'Tab' || !detailsOpen)
        return;
    const controls = Array.from($('gameSidebar').querySelectorAll('button:not([hidden]):not(:disabled),input:not(:disabled),select:not(:disabled),a[href],summary')).filter(element => element.getClientRects().length > 0);
    if (controls.length === 0)
        return;
    const first = controls[0], last = controls[controls.length - 1];
    if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
    }
    else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
    }
    else if (!controls.includes(document.activeElement)) {
        event.preventDefault();
        first.focus();
    }
}
/** A draw updates UI first, then stores a snapshot of the active game only. */
function render() {
    renderGameView(game, SIZE, ai.status.ready, tutorial, KOMI, ai.status.loading, boardInput.index, scoringAdjustOpen);
    renderEngineLoading(game, ai.status);
    renderFrameView(game, SIZE, {
        customExpanded, boardZoomed, keyboardIndex: boardInput.index,
    });
    syncPanels();
    saveMatch();
}
/** Commit an edited board to history; magic intentionally ignores normal turn alternation. */
function setBoard(board, key) {
    game.board = board;
    game.last = -1;
    game.preview = -1;
    game.seen.add(key || boardKey(board));
    game.hints = [];
    game.tactic = null;
    game.consecutivePasses = 0;
    render();
}
/** Apply the selected power at a chosen intersection, consuming it only on success. */
function magicAt(index) {
    const type = game.selectedPower;
    if (!type)
        return;
    const result = useMagic(game.board, SIZE, type, index);
    if (!result.ok) {
        say(result.error);
        return;
    }
    // Report real changes so spectacular powers still have understandable consequences.
    let blackRemoved = 0, whiteRemoved = 0;
    for (let p = 0; p < game.board.length; p++) {
        if (game.board[p] === BLACK && result.board[p] === EMPTY)
            blackRemoved++;
        if (game.board[p] === WHITE && result.board[p] !== WHITE)
            whiteRemoved++;
    }
    const changedPoints = Array.from(game.board.keys()).filter(point => game.board[point] !== result.board[point]);
    game.charges[type]--;
    game.turnPlayed = true;
    setBoard(result.board, boardKey(result.board));
    addReplayFrame(game, 'power', { bomb: '爆弾で盤面を吹き飛ばした', convert: '白石が寝返った', drop: '黒石を追加した', freeze: '時間停止' }[type], { point: index, power: type === 'freeze' ? undefined : type, captured: changedPoints });
    const feedback = {
        bomb: '爆弾！ 黒' + blackRemoved + '個・白' + whiteRemoved + '個を消去。',
        convert: '寝返り成功。白石' + whiteRemoved + '個が消えた。',
        drop: '黒石を追加。残り' + game.charges.drop + '回。',
    };
    say(feedback[type] ?? '反則技を使用しました。');
    if (type === 'bomb')
        bombBurst(index, SIZE, changedPoints);
    else if (type === 'convert')
        convertBurst(index, SIZE);
    else
        stoneImpact(index, SIZE, 'black');
    if (game.charges[type] === 0 || type !== 'drop')
        game.selectedPower = null;
    render();
    // Keep the single evaluation at the beginning of the turn; tactics update locally.
}
/** Process board interactions, whether setting up, cheating, or playing normal moves. */
function tapPoint(index) {
    if (game.busy)
        return;
    if (game.mode === 'tutorial') {
        tutorialBoardClick(index);
        return;
    }
    if (game.mode === 'scoring') {
        toggleDeadGroup(index);
        return;
    }
    if (game.mode === 'player' && !ai.status.ready) {
        say('AIの準備が完了すると着手できます。');
        return;
    }
    // When hint assistance is enabled, confirm only provably dangerous moves.
    // Check the player's actual post-move board, not an estimate from KataGo.
    // We only confirm on the FINAL black move of a turn: intermediate burst moves
    // can be rescued with the remaining uninterrupted stones.
    let danger = null;
    if (game.mode === 'player' && !game.selectedPower && $('hint').checked
        && game.remaining === 1) {
        const previewMove = placeStone(game.board, SIZE, index, BLACK, game.seen);
        if (previewMove.ok) {
            danger = immediateBlackCaptureThreats(previewMove.board, SIZE, new Set([...game.seen, previewMove.key])).find(item => item.captured >= 3) || null;
        }
    }
    const confirmSmallIntersection = SIZE === 19 && matchMedia('(pointer: coarse)').matches
        && (game.mode === 'setup' || game.mode === 'player');
    if ((confirmSmallIntersection || danger) && game.preview !== index) {
        game.preview = index;
        say(danger
            ? `危険：手番終了後、白${positionName(danger.point)}で黒${danger.captured}子が取られます。同じ場所をもう一度タップ。`
            : positionName(index) + ' へ置きますか？ 同じ位置をもう一度タップ。', Boolean(danger));
        render();
        return;
    }
    game.preview = -1;
    if (game.mode === 'setup') {
        if (game.board[index] === BLACK) {
            game.board[index] = EMPTY;
            game.setupPlaced--;
        }
        else if (game.board[index] === EMPTY && game.setupPlaced < game.handicap) {
            game.board[index] = BLACK;
            game.setupPlaced++;
        }
        say(game.setupPlaced === game.handicap ? '' : `先置きする黒石をあと${game.handicap - game.setupPlaced}個置いてください。`);
        render();
        return;
    }
    if (game.mode !== 'player')
        return;
    if (game.selectedPower) {
        magicAt(index);
        return;
    }
    if (game.remaining <= 0) {
        say('今の手番は終了しています。');
        return;
    }
    const move = placeStone(game.board, SIZE, index, BLACK, game.seen);
    if (!move.ok) {
        say(move.error);
        return;
    }
    const capturedPoints = Array.from(game.board.keys()).filter(point => game.board[point] === WHITE && move.board[point] === EMPTY);
    game.board = move.board;
    game.seen.add(move.key);
    game.captures[BLACK] += move.captured;
    game.last = index;
    game.remaining--;
    game.turnPlayed = true;
    game.consecutivePasses = 0;
    addReplayFrame(game, 'stone', `黒 ${positionName(index)}${capturedPoints.length ? '・' + capturedPoints.length + '子捕獲' : ''}`, { point: index, color: BLACK, captured: capturedPoints });
    game.hints = [];
    say(`${positionName(index)} に着手。${move.captured ? ' 白石を' + move.captured + '個取った！' : ''}`);
    render();
    stoneImpact(index, SIZE, 'black');
    if (capturedPoints.length)
        captureBurst(index, SIZE, capturedPoints);
    if (game.turnAllowance > 1 && game.remaining === 0) {
        comboBurst(game.turnAllowance);
        addReplayFrame(game, 'combo', `${game.turnAllowance}連打 完遂！`, { combo: game.turnAllowance });
        render();
    }
    // Limited burst mode is an upfront choice: a normal stone immediately ends the turn.
    // An active burst ends automatically after all its stones are placed.
    if (game.remaining === 0)
        void finishPlayerTurn();
}
/** Evaluate position and hints through one per-board asynchronous coordinator. */
const situationRefresher = new SituationRefresher({
    context: () => ({ game, size: SIZE, ready: ai.status.ready }),
    engine,
    render: () => render(),
    save: () => saveMatch(),
    error: () => {
        $('situationState').textContent = 'AI評価が取得できません';
        $('hintNote').textContent = 'AI評価が不正か取得失敗しました。更新で再試行できます。';
    },
}, KOMI);
function refreshSituation(forceSnapshot = false) {
    return situationRefresher.refresh(forceSnapshot);
}
/** Recompute the derived hints once in render, not before and during render. */
function updateHints() {
    render();
    if ($('hint').checked && game.mode === 'player' && game.situation?.key !== boardKey(game.board)) {
        void refreshSituation();
    }
}
/** End the human turn and let KataGo place one white stone or lose a turn to freeze. */
async function finishPlayerTurn(forcePass = false, resumedWhite = false) {
    if (game.mode !== 'player' || game.busy)
        return;
    if (!ai.status.ready) {
        say('AIの準備が完了するまで着手を待っています。');
        return;
    }
    if (forcePass && game.turnPlayed) {
        say('この手番ではすでに着手済みです。「ターン終了」を押してください。');
        return;
    }
    game.selectedPower = null;
    // Passing means no board-changing action (or an explicit press of Pass).
    // End-turn after placing stones is NOT a pass.
    if (!resumedWhite) {
        if (forcePass || !game.turnPlayed) {
            game.consecutivePasses++;
            addReplayFrame(game, 'pass', '黒がパス');
            if (game.consecutivePasses >= 2) {
                beginScoring('ai');
                return;
            }
        }
        else {
            game.consecutivePasses = 0;
        }
    }
    game.mode = 'ai';
    game.busy = true;
    game.hints = [];
    const gen = game.generation;
    render();
    if (game.frozen > 0) {
        game.frozen--;
        game.aiTurns++;
        addReplayFrame(game, 'freeze', '時間停止でAIの手番をスキップ');
        game.consecutivePasses = 0;
        beginBlackTurn(game);
        game.busy = false;
        say('時間停止。AIの手番を飛ばした。');
        freezeBurst();
        render();
        void refreshSituation();
        return;
    }
    say('AIが盤面を読んでいます…');
    try {
        const decision = await chooseWhiteMove({
            board: game.board, replay: game.replay, size: SIZE, seen: game.seen, visits: game.visits,
            komi: KOMI, engine,
            isCurrent: () => game.generation === gen,
        });
        if (!decision || game.generation !== gen)
            return;
        const { location, move: nextMove, visits } = decision;
        if (location < 0) {
            game.consecutivePasses++;
            addReplayFrame(game, 'pass', 'AIがパス');
            say('AIがパスした。');
        }
        else if (!nextMove?.ok) {
            throw new Error('探索した着手が合法でありません');
        }
        else {
            const blackLost = Array.from(game.board.keys()).filter(p => game.board[p] === BLACK && nextMove.board[p] === EMPTY);
            game.board = nextMove.board;
            game.seen.add(nextMove.key);
            game.captures[WHITE] += nextMove.captured;
            game.last = location;
            game.consecutivePasses = 0;
            addReplayFrame(game, 'stone', `白 ${positionName(location)}${blackLost.length ? '・黒' + blackLost.length + '子を捕獲' : ''}`, { point: location, color: WHITE, captured: blackLost });
            stoneImpact(location, SIZE, 'white');
            if (blackLost.length)
                captureBurst(location, SIZE, blackLost, 'black');
            say(`AIは${positionName(location)}に着手。${nextMove.captured ? ' 黒石' + nextMove.captured + '個を取られた！' : ''}`);
        }
        game.busy = false;
        game.aiTurns++;
        if (game.consecutivePasses >= 2)
            beginScoring('player');
        else {
            beginBlackTurn(game);
            render();
            void refreshSituation();
        }
    }
    catch (error) {
        if (game.generation !== gen)
            return;
        // The player already finished this turn. Never let a retry count another black pass.
        game.busy = false;
        say('AIエラー: ' + errorMessage(error) + '。「AI再試行」で白の応手だけをやり直せます。');
        render();
    }
}
/** Two consecutive passes enter review, not an automatic irreversible judgment. */
function beginScoring(nextTurn) {
    scoringAdjustOpen = false;
    game.mode = 'scoring';
    game.busy = false;
    game.scoringNext = nextTurn;
    game.deadStones.clear();
    game.scoringSuggested.clear();
    game.scoringEvaluation = 'pending';
    game.selectedPower = null;
    game.ownershipView = false;
    addReplayFrame(game, 'scoring', '双方パス・採点');
    say('双方パス。AIが採点しています。');
    render();
    void analyzeScoring();
}
/** Request genuine KataGo ownership predictions; they are suggestions, not an agreement. */
async function analyzeScoring() {
    const generation = game.generation;
    const key = boardKey(game.board);
    try {
        const data = await engine.call({ type: 'eval', board: Array.from(game.board), color: BLACK,
            komi: KOMI, includeOwnership: true });
        if (game.generation !== generation || game.mode !== 'scoring' || boardKey(game.board) !== key)
            return;
        applyAutomaticScoring(game, SIZE, data.ownership);
    }
    catch (_) {
        if (game.generation !== generation || game.mode !== 'scoring')
            return;
        game.scoringEvaluation = 'failed';
    }
    render();
}
/** Dead stones are marked as whole connected groups, never isolated intersections. */
function toggleDeadGroup(index) {
    if (game.mode !== 'scoring' || !scoringAdjustOpen || game.scoringEvaluation === 'pending'
        || game.board[index] === EMPTY)
        return;
    const stones = groupAt(game.board, SIZE, index).stones;
    const unmark = stones.every(point => game.deadStones.has(point));
    for (const point of stones) {
        if (unmark)
            game.deadStones.delete(point);
        else
            game.deadStones.add(point);
    }
    render();
}
/** A disputed group can be played out; return to the actual next side to move. */
function resumeFromScoring() {
    if (game.mode !== 'scoring')
        return;
    scoringAdjustOpen = false;
    const next = game.scoringNext;
    game.deadStones.clear();
    game.scoringSuggested.clear();
    game.scoringNext = null;
    game.consecutivePasses = 0;
    beginBlackTurn(game);
    if (next === 'ai' && !ai.status.ready) {
        // Black already passed. Do not silently skip White while KataGo is offline.
        pendingRestore = { generation: game.generation, mode: 'ai' };
        game.mode = 'ai';
        game.busy = false;
        say('AIを再起動して白の手番を再開します。');
        render();
        if (!ai.status.loading)
            void loadEngine();
        return;
    }
    pendingRestore = null;
    say('対局再開。争いのある石を実際に取り切ってください。');
    render();
    if (next === 'ai')
        void finishPlayerTurn(false, true);
    else if (ai.status.ready)
        void refreshSituation();
    else if (!ai.status.loading)
        void loadEngine();
}
/** Finish the game with area scoring, preserving the exact handicap/cheat settings. */
function finishGame() {
    if (game.scoringEvaluation === 'pending')
        return;
    scoringAdjustOpen = false;
    game.mode = 'done';
    game.busy = false;
    const reviewed = reviewScore(game, SIZE, KOMI);
    game.board = reviewed.board;
    game.deadStones.clear();
    game.scoringNext = null;
    const result = reviewed.result;
    const won = result.won;
    const provisional = Boolean(result.provisional);
    game.result = result;
    const diff = Math.abs(result.black - result.white);
    say('最終判定：黒 ' + result.black + '目 / 白 ' + result.white + '目。');
    addReplayFrame(game, 'result', `${won ? '勝利' : '敗北'}！ 黒${result.black}目 対 白${result.white}目`);
    if (game.replay?.length) {
        lastReplay = { size: SIZE, frames: game.replay, result: { black: result.black, white: result.white, won, provisional } };
        archiveReplay(lastReplay);
    }
    if (won && !provisional) {
        try {
            const previous = JSON.parse(localStorage.getItem('unfair-go-records') || '[]');
            const entry = winRecord(game, SIZE, result, new Date().toISOString());
            localStorage.setItem('unfair-go-records', JSON.stringify([...previous, entry].slice(-30)));
        }
        catch (_) { /* Storage may be blocked by private browsing. */ }
    }
    if (!won && !provisional)
        recordVerifiedLoss(SIZE, game.visits, diff);
    const durationSeconds = matchStartedAtMs > 0 ? (performance.now() - matchStartedAtMs) / 1000 : 0;
    void archiveFinishedMatch(game, SIZE, durationSeconds).catch(error => {
        console.error('反則囲碁: 棋譜の端末保存に失敗しました', error);
        say('棋譜の端末保存に失敗しました。ブラウザの保存領域をご確認ください。');
    });
    matchStartedAtMs = 0;
    showRecord();
    clearEffects();
    render();
    resultBurst(won, { black: result.black, white: result.white }, provisional);
}
/** Display persisted wins without requiring an account or backend. */
function showRecord() {
    const stats = matchStats();
    const base = `${stats.wins}勝 ${stats.losses}敗`;
    const matching = stats.winningRecords.filter(item => item.size === SIZE && item.visits === Number($('aiVisits').value) && item.turnMode === game.turnMode);
    $('record').textContent = stats.wins + stats.losses === 0 ? 'まだ対局記録はありません。'
        : matching.length === 0 ? base
            : `${base} · この条件では${matching.length}勝`;
}
/** Start a match from current rules, shared by the setup button and restart. */
function beginMatch() {
    if (!ai.status.ready || game.mode !== 'setup')
        return;
    const missing = game.handicap - game.setupPlaced;
    if (missing > 0) {
        const positions = automaticHandicapLocations(game.board, SIZE, missing);
        for (const point of positions)
            game.board[point] = BLACK;
        game.setupPlaced += positions.length;
    }
    if (game.setupPlaced !== game.handicap) {
        say('先置きする場所が足りません。');
        return;
    }
    game.seen = new Set([boardKey(game.board)]);
    game.replay = [];
    addReplayFrame(game, 'start', game.handicap ? `先置き${game.handicap}子で対局開始` : '対局開始');
    game.mode = 'player';
    matchStartedAtMs = performance.now();
    game.turnAllowance = game.turnMode === 'burst' ? 1 : game.perTurn;
    game.remaining = game.turnAllowance;
    say(game.turnMode === 'burst'
        ? '対局開始。普段は黒1手。ここぞで' + game.perTurn + '連打を' + game.burstMax + '回使おう。'
        : '開始。あなたは最大' + game.perTurn + '手、AIは1手。');
    render();
    void refreshSituation();
}
/** Start the same rules again, including when the AI Worker is being replaced. */
async function restartMatch() {
    if (restartInProgress)
        return;
    restartInProgress = true;
    try {
        const reloading = reset();
        const generation = game.generation;
        if (reloading)
            await reloading;
        else if (!ai.status.ready)
            await loadEngine();
        if (game.generation !== generation || game.mode !== 'setup')
            return;
        if (ai.status.ready)
            beginMatch();
        else
            $('setupTitle').focus({ preventScroll: true });
    }
    finally {
        restartInProgress = false;
    }
}
/** In-app confirmation works after mobile suspension, unlike native browser prompts. */
function discardActiveMatch(action) {
    const proceed = () => {
        if (action === 'title') {
            const sizeChanged = SIZE !== MATCH_PRESETS[0].settings.size;
            applyPreset(MATCH_PRESETS[0]);
            const reloading = reset();
            // A 13/19-road Worker cannot play on the default 9-road board.
            // Invalidate its search state before the next setup can begin a match.
            if (sizeChanged && !reloading)
                void loadEngine();
            showConcept();
        }
        else
            beginGuide();
    };
    if (!['player', 'ai', 'scoring'].includes(game.mode)) {
        proceed();
        return;
    }
    const dialog = $('leaveDialog');
    if (dialog.open)
        return;
    $('leaveTitle').textContent = action === 'title' ? 'タイトルへ戻りますか？' : '操作ガイドを始めますか？';
    $('leaveMessage').textContent = '進行中の対局を破棄します。';
    $('leaveProceed').textContent = action === 'title' ? '破棄して戻る' : '破棄して練習';
    dialog.addEventListener('close', () => {
        if (dialog.returnValue === 'discard')
            proceed();
    }, { once: true });
    dialog.showModal();
}
function returnToTitle() {
    discardActiveMatch('title');
}
/** Populate the existing controls from a preset without changing its gameplay values. */
function applyPreset(preset) {
    const p = preset.settings;
    SIZE = p.size;
    boardZoomed = false;
    for (const [id, value] of Object.entries({ size: p.size, aiVisits: p.visits, handicap: p.handicap,
        bonus: p.bonus, turnMode: p.turnMode, multi: p.perTurn, burstMax: p.burstMax })) {
        $(id).value = String(value);
    }
    $('multi').min = p.turnMode === 'burst' ? '2' : '1';
    setupEnabledPowers = { ...p.enabledPowers };
    $('hint').checked = preset.hintDefault;
}
/** Bind all user actions, keeping the board as the primary mobile interaction surface. */
function showResultScene(animate = false) {
    if (game.mode !== 'done' || !game.result)
        return;
    document.querySelector('.shell').classList.toggle('result-reveal', animate);
    window.scrollTo({ top: 0, behavior: 'instant' });
    $('resultTitle').focus({ preventScroll: true });
}
function bindEvents() {
    boardInput.bind($('board'), $('handicapBoard'));
    $('detailsToggle').addEventListener('click', toggleDetails);
    $('detailsClose').addEventListener('click', () => closeDetails(true));
    $('detailsDismiss').addEventListener('click', () => closeDetails(true));
    document.addEventListener('keydown', handlePanelKeys);
    window.addEventListener('resize', () => {
        const wasOpen = detailsOpen;
        syncPanels();
        if (wasOpen && !detailsOpen && $('gameSidebar').contains(document.activeElement))
            $('menuToggle').focus();
    });
    $('customToggle').addEventListener('click', () => {
        customExpanded = !customExpanded;
        render();
    });
    for (const button of document.querySelectorAll('[data-preset]')) {
        button.addEventListener('click', () => {
            if (game.mode !== 'setup')
                return;
            const selected = MATCH_PRESETS.find(p => p.id === button.dataset.preset);
            if (!selected)
                return;
            const sizeChanged = SIZE !== selected.settings.size;
            applyPreset(selected);
            reset();
            if (sizeChanged)
                void loadEngine();
        });
    }
    for (const button of document.querySelectorAll('[data-setup-power]')) {
        button.addEventListener('click', () => {
            if (game.mode !== 'setup')
                return;
            const type = button.dataset.setupPower;
            setupEnabledPowers[type] = !setupEnabledPowers[type];
            reset();
        });
    }
    $('setupRetry').addEventListener('click', () => { if (!ai.status.loading)
        void loadEngine(); });
    $('boardZoom').addEventListener('click', () => {
        boardZoomed = !boardZoomed;
        render();
        centerZoomedBoard();
    });
    for (const id of ['handicap', 'multi', 'bonus', 'burstMax']) {
        $(id).addEventListener('input', () => { if (game.mode === 'setup')
            reset(); });
    }
    $('turnMode').addEventListener('change', () => {
        $('multi').min = $('turnMode').value === 'burst' ? '2' : '1';
        reset();
    });
    $('burstBtn').addEventListener('click', () => {
        if (game.mode === 'tutorial') {
            if (tutorial && lessonBurst(tutorial).ok) {
                popup('3連打!!', 'bomb');
                render();
            }
            return;
        }
        if (game.mode !== 'player' || game.busy || !ai.status.ready || game.turnMode !== 'burst'
            || game.burstActive || game.burstsLeft <= 0 || game.turnPlayed)
            return;
        game.burstActive = true;
        game.burstsLeft--;
        game.burstsUsed++;
        addReplayFrame(game, 'burst', `${game.perTurn}連打 発動！`, { combo: game.perTurn });
        game.turnAllowance = game.perTurn;
        game.remaining = game.perTurn;
        burstStart(game.perTurn);
        say('連打発動！ 黒石をあと' + game.remaining + '個置ける。');
        render();
    });
    $('aiVisits').addEventListener('change', () => {
        if (game.mode === 'setup')
            reset();
    });
    $('startBtn').addEventListener('click', beginMatch);
    $('endTurn').addEventListener('click', () => { if (game.mode === 'player' && ai.status.ready)
        void finishPlayerTurn(); });
    $('passBtn').addEventListener('click', () => {
        if (game.mode === 'player' && !game.busy && ai.status.ready)
            void finishPlayerTurn(true);
    });
    $('confirmScore').addEventListener('click', () => {
        if (game.mode === 'scoring')
            finishGame();
    });
    $('adjustScoring').addEventListener('click', () => {
        if (game.mode !== 'scoring' || game.scoringEvaluation === 'pending')
            return;
        scoringAdjustOpen = !scoringAdjustOpen;
        render();
    });
    $('useScoringAdvice').addEventListener('click', () => {
        if (game.mode !== 'scoring' || game.scoringEvaluation !== 'ready')
            return;
        game.deadStones = new Set(game.scoringSuggested);
        render();
    });
    $('resumeGame').addEventListener('click', resumeFromScoring);
    $('reset').addEventListener('click', returnToTitle);
    $('resultCurtainNext').addEventListener('click', () => {
        $('resultCurtain').hidden = true;
        showResultScene(true);
    });
    $('retry').addEventListener('click', () => {
        void restartMatch();
    });
    $('goTitle').addEventListener('click', returnToTitle);
    $('brandToTitle').addEventListener('click', returnToTitle);
    $('menuToTitle').addEventListener('click', returnToTitle);
    $('setupBackTitle').addEventListener('click', returnToTitle);
    $('size').addEventListener('change', async () => {
        boardInput.reset();
        if (game.mode !== 'setup')
            return;
        SIZE = Number($('size').value);
        boardZoomed = SIZE > 9;
        $('aiVisits').value = SIZE === 9 ? '48' : '24';
        reset();
        centerZoomedBoard();
        await loadEngine();
    });
    bindShareActions(() => ({ game, size: SIZE }));
    $('hint').addEventListener('change', () => { game.hints = []; updateHints(); });
    $('engineRetry').addEventListener('click', () => {
        if (ai.status.loading)
            return;
        if (pendingRestore?.generation === game.generation)
            void loadEngine();
        else if (game.mode === 'ai' && !game.busy)
            $('situationRefresh').click();
        else
            void loadEngine();
    });
    $('situationRefresh').addEventListener('click', () => {
        if (pendingRestore?.generation === game.generation && !ai.status.loading) {
            void loadEngine();
            return;
        }
        if (!ai.status.ready && !ai.status.loading && game.mode !== 'ai') {
            void loadEngine().then(() => {
                if (ai.status.ready && game.mode === 'player')
                    void refreshSituation(true);
            });
            return;
        }
        if (game.mode === 'ai' && !game.busy) {
            // A failed White reply is pending. Do not treat it as a new Black pass.
            const generation = game.generation;
            game.busy = true;
            render();
            void (async () => {
                if (!ai.status.ready)
                    await loadEngine();
                if (game.generation !== generation || game.mode !== 'ai')
                    return;
                game.busy = false;
                if (!ai.status.ready) {
                    say('AIの再起動に失敗しました。「AI再試行」でやり直せます。');
                    render();
                    return;
                }
                game.mode = 'player';
                void finishPlayerTurn(false, true);
            })();
            return;
        }
        game.situation = null;
        void refreshSituation(true);
    });
    $('territoryToggle').addEventListener('click', () => {
        if (game.mode === 'setup' || game.mode === 'scoring' || game.mode === 'tutorial' || !ai.status.ready)
            return;
        game.ownershipView = !game.ownershipView;
        render();
        if (!game.situation || game.situation.key !== boardKey(game.board) || (game.ownershipView && !game.situation.ownership))
            void refreshSituation();
    });
    const menu = $('gameMenu');
    const closeMenu = () => { menu.open = false; };
    menu.addEventListener('toggle', () => {
        $('menuToggle').setAttribute('aria-label', menu.open ? 'メニューを閉じる' : 'メニューを開く');
    });
    document.addEventListener('pointerdown', event => {
        if (menu.open && !menu.contains(event.target))
            closeMenu();
    });
    document.addEventListener('keydown', event => {
        if (event.key === 'Escape' && menu.open) {
            closeMenu();
            $('menuToggle').focus();
        }
    });
    let returnFocusToMenu = true;
    $('helpOpen').addEventListener('click', () => {
        returnFocusToMenu = true;
        closeMenu();
        $('helpDialog').showModal();
    });
    $('helpDialog').addEventListener('close', () => {
        if (returnFocusToMenu)
            $('menuToggle').focus();
    });
    const closeHelp = () => { $('helpDialog').close(); };
    $('helpClose').addEventListener('click', closeHelp);
    $('helpDone').addEventListener('click', closeHelp);
    $('guideSkip').addEventListener('click', finishGuide);
    $('guideNext').addEventListener('click', guideContinue);
    $('guideReplay').addEventListener('click', () => {
        returnFocusToMenu = false;
        $('helpDialog').close();
        discardActiveMatch('guide');
    });
    const copyData = async (text, description) => {
        try {
            await navigator.clipboard.writeText(text);
            say(description + 'をコピーしました。このチャットに貼り付けられます。');
        }
        catch (_) {
            say('コピーに失敗しました。ブラウザのクリップボード権限を確認してください。');
        }
    };
    $('recordCopy').addEventListener('click', () => {
        void copyData(formatMatchRecord(game, SIZE), '棋譜');
        closeMenu();
        $('menuToggle').focus();
    });
    $('diagnosticCopy').addEventListener('click', () => {
        void copyData(formatDiagnosticData(game, SIZE, ai.status.backend), '診断データ');
        closeMenu();
        $('menuToggle').focus();
    });
    $('hintQuick').addEventListener('click', () => {
        $('hint').checked = !$('hint').checked;
        $('hint').dispatchEvent(new Event('change', { bubbles: true }));
        render();
    });
    for (const button of document.querySelectorAll('[data-power]')) {
        button.addEventListener('click', () => {
            const type = button.dataset.power;
            if (game.mode === 'tutorial')
                return;
            if (game.mode === 'setup') {
                setupEnabledPowers[type] = !setupEnabledPowers[type];
                reset();
                return;
            }
            if (game.mode !== 'player' || game.busy)
                return;
            if (!game.charges[type])
                return;
            if (type === 'freeze') {
                game.charges.freeze--;
                game.frozen += 3;
                addReplayFrame(game, 'freeze', '時間停止 発動！');
                freezeBurst();
                say('時間停止！ AIの次の3手を飛ばせる。');
            }
            else {
                game.selectedPower = game.selectedPower === type ? null : type;
                say(game.selectedPower ? '対象の交点をタップしてください。' : '技をキャンセルしました。');
            }
            render();
            if (game.selectedPower && matchMedia('(max-width: 850px)').matches)
                $('boardContainer').scrollIntoView({ behavior: 'smooth', block: 'center' });
        });
    }
}
/** Explain the premise once before introducing controls to a new player. */
function showConcept() {
    let returning = false;
    try {
        returning = localStorage.getItem(CONCEPT_SEEN_KEY) === 'done';
    }
    catch (_) { }
    $('conceptDialog').classList.toggle('returning', returning);
    if (!$('conceptDialog').open)
        $('conceptDialog').showModal();
}
function closeConcept() {
    $('conceptDialog').close();
    try {
        localStorage.setItem(CONCEPT_SEEN_KEY, 'done');
    }
    catch (_) { }
}
/** The practice board can begin immediately while the real model loads. */
function boot() {
    replayPlayer = new ReplayPlayer();
    bindRecordsScreen(() => lastReplay, data => replayPlayer.open(data, game));
    bindEvents();
    $('conceptDialog').addEventListener('cancel', event => event.preventDefault());
    $('conceptPractice').addEventListener('click', () => { closeConcept(); beginGuide(); });
    $('conceptPlay').addEventListener('click', () => {
        closeConcept();
        try {
            localStorage.setItem('unfair-go-hands-on-v4', 'done');
        }
        catch (_) { }
        reset();
        if (!ai.status.ready && !ai.status.loading)
            void loadEngine();
        $('guidePanel').hidden = true;
        $('setupTitle').focus({ preventScroll: true });
    });
    let snapshot = null;
    try {
        snapshot = JSON.parse(localStorage.getItem(SAVED_MATCH_KEY) || 'null');
    }
    catch (_) { }
    applyPreset(MATCH_PRESETS[0]);
    reset();
    const resumed = restoreMatch(snapshot);
    if (!resumed) {
        try {
            if (!localStorage.getItem(CONCEPT_SEEN_KEY))
                showConcept();
            else if (!localStorage.getItem('unfair-go-hands-on-v4'))
                beginGuide();
        }
        catch (_) {
            showConcept();
        }
    }
    void loadEngine();
}
boot();
