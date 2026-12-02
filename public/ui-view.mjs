import { resultQuip } from './result-quip.mjs';
import { strengthLabel } from './share-image.mjs';
import { BLACK, WHITE, EMPTY, boardKey, scoreArea } from './rules.mjs';
import { formatSituation } from './situation.mjs';
import { planBlackTurn, immediateBlackCaptureThreats, suggestImmediateBlackRescue } from './tactics.mjs';
import { passToWinEstimate } from './match-result.mjs';
import { renderBoardMarkup } from './board-view.mjs';
import { MATCH_PRESETS, matchPreset } from './match-presets.mjs';
import { LESSON_STEPS } from './tutorial.mjs';
const LETTERS = 'ABCDEFGHJKLMNOPQRST';
const $ = (id) => document.getElementById(id);
export function formatPosition(index, size) {
    return index < 0 ? 'パス' : LETTERS[index % size] + (size - Math.floor(index / size));
}
/** A player correction can also restore an AI-excluded group. */
function selectedDiffersFromSuggestion(game) {
    return game.deadStones.size !== game.scoringSuggested.size ||
        [...game.deadStones].some(point => !game.scoringSuggested.has(point));
}
function renderGuide(game, tutorial) {
    const panel = $('guidePanel');
    const active = Boolean(tutorial) && game.mode === 'tutorial';
    panel.hidden = !active;
    for (const item of document.querySelectorAll('.guide-target'))
        item.classList.remove('guide-target');
    if (!active || !tutorial)
        return;
    const stage = tutorial.stage;
    const step = LESSON_STEPS[stage];
    $('guideProgress').textContent = stage === 3 ? '練習完了' : (stage + 1) + ' / 3';
    $('guideTitle').textContent = step.title;
    $('guideText').textContent = step.text;
    $('guideNext').hidden = stage !== 3;
    $('guideNext').textContent = '対戦条件を選ぶ →';
    const target = stage === 2 && !tutorial.burstArmed ? '#burstBtn' : '#boardContainer';
    document.querySelector(target)?.classList.add('guide-target');
    $('guideFeedback').textContent = stage === 2
        ? tutorial.burstArmed ? `${tutorial.placed}/3手。白石の空いている逃げ道を塞ごう！` : 'まず3連打を発動しよう！'
        : step.action;
}
function renderBoard(game, SIZE, tutorial, keyboardIndex) {
    $('board').setAttribute('aria-label', SIZE + '路囲碁盤。矢印キーで移動、Enterで決定');
    $('board').innerHTML = renderBoardMarkup(game, SIZE, tutorial, keyboardIndex);
}
/** Memoize tactical searches until the board, history or NN policy changes.
 * A render may run repeatedly without the player making a move. */
let planCache = null;
function cachedPlan(game, size, allowance, policy = null) {
    const currentPolicy = game.situation?.key === boardKey(game.board) ? game.situation.policy : null;
    if (!planCache || planCache.game !== game || planCache.board !== game.board
        || planCache.historySize !== game.seen.size || planCache.size !== size
        || planCache.policy !== currentPolicy) {
        planCache = { game, board: game.board, historySize: game.seen.size, size, policy: currentPolicy, plans: new Map() };
    }
    const key = `${allowance}:${policy === null ? 'local' : 'policy'}`;
    const existing = planCache.plans.get(key);
    if (existing)
        return existing;
    const plan = planBlackTurn(game.board, size, allowance, game.seen, policy);
    planCache.plans.set(key, plan);
    return plan;
}
/** Detect a confirmed tactical opportunity to spend the player’s burst. */
function burstAdvice(game, SIZE) {
    if (game.mode !== 'player' || game.turnMode !== 'burst' || !$('hint').checked)
        return null;
    if (game.burstActive)
        return cachedPlan(game, SIZE, game.remaining);
    if (game.burstsLeft > 0)
        return cachedPlan(game, SIZE, game.perTurn);
    return null;
}
export function renderGameView(game, SIZE, engineReady, tutorial, KOMI, engineLoading = false, keyboardIndex = -1, scoringAdjustOpen = false) {
    const winPassScore = passToWinEstimate(game, SIZE, KOMI);
    const recommendPass = $('hint').checked && winPassScore !== null;
    const advice = recommendPass ? null : burstAdvice(game, SIZE);
    const opportunity = advice?.kind === 'capture' && !game.burstActive && advice.moves.length > game.remaining ? advice : null;
    if (game.mode === 'player') {
        game.opportunity = advice;
        game.tactic = $('hint').checked
            ? cachedPlan(game, SIZE, game.remaining, game.situation?.key === boardKey(game.board) ? game.situation.policy : null)
            : null;
        game.hints = recommendPass ? [] : game.tactic?.moves.map(index => ({ index })) ?? [];
    }
    else {
        game.tactic = null;
        game.opportunity = null;
    }
    game.safetyThreats = game.mode === 'player' && $('hint').checked
        ? immediateBlackCaptureThreats(game.board, SIZE, game.seen) : [];
    const rescue = game.safetyThreats.length && !recommendPass
        ? suggestImmediateBlackRescue(game.board, SIZE, game.seen, game.safetyThreats) : null;
    if (recommendPass)
        game.hints = [];
    else if (rescue)
        game.hints = [{ index: rescue.point }];
    if (!$('hint').checked)
        $('hintNote').textContent = 'ONにすると、白石の捕獲候補と危険な着手を表示します。';
    else if (game.mode === 'player')
        $('hintNote').textContent = game.tactic?.description ||
            '白石を囲める着手と、黒石を取られる危険な手を案内します。';
    else
        $('hintNote').textContent = '捕獲の手順と、次の白1手で黒3子以上が取られる危険を表示します。';
    renderBoard(game, SIZE, tutorial, keyboardIndex);
    const setup = game.mode === 'setup';
    const playing = game.mode === 'player' && !game.busy;
    const done = game.mode === 'done';
    const training = game.mode === 'tutorial';
    document.querySelector('.shell').classList.toggle('training-mode', training);
    $('setupSection').hidden = !setup;
    const danger = game.safetyThreats[0];
    const dangerText = danger
        ? `黒${danger.stones.length}子がアタリ！ 白の${formatPosition(danger.point, SIZE)}で取られます。${rescue ? formatPosition(rescue.point, SIZE) + 'なら次の1手では取られません（生存保証なし）。' : '確実な1手救出候補はありません。'}`
        : '';
    const attackText = recommendPass
        ? `パスを推奨。白はすでにパス済み。暫定得点は黒${winPassScore.black}・白${winPassScore.white}。こちらもパスして採点を確認しよう（死石未確定）。`
        : danger ? '' : opportunity
            ? '今が好機！ ' + advice.description + '。連打を発動しよう。'
            : game.burstActive && advice?.kind === 'capture'
                ? '連打中！ ' + advice.description + '。番号の順に打とう。'
                : advice?.kind === 'pressure'
                    ? '狙い：' + advice.description + '。連打は捕獲できる場面まで温存。'
                    : advice?.kind === 'opening'
                        ? '狙い：白石の逃げ道を減らそう。序盤は中央付近の石をつなげると有利。'
                        : game.tactic?.kind === 'none' ? '' : game.tactic?.description || '';
    $('tacticLine').hidden = game.mode !== 'player' || (!dangerText && !attackText);
    $('tacticLine').textContent = [dangerText, attackText].filter(Boolean).join('　/　');
    $('tacticLine').classList.toggle('has-danger', Boolean(dangerText) && !recommendPass);
    $('passBtn').textContent = winPassScore ? 'パスして勝利' : 'パス';
    $('passBtn').classList.toggle('pass-to-win', winPassScore !== null);
    $('passBtn').classList.toggle('recommended', Boolean(recommendPass));
    $('secondarySection').hidden = training || done;
    $('recordSection').hidden = training;
    const anyPowers = Object.values(game.enabledPowers).some(Boolean);
    $('powersSection').hidden = setup || game.mode === 'scoring' || training || !anyPowers;
    $('situation').hidden = setup || game.mode === 'scoring' || training || done;
    $('startBtn').hidden = !setup;
    $('burstBtn').hidden = !(game.turnMode === 'burst' && (playing || game.mode === 'ai')) && !(training && tutorial?.stage === 2);
    $('burstBtn').disabled = training ? tutorial?.stage !== 2 || tutorial?.burstArmed : !engineReady || !playing || game.turnPlayed || game.burstActive || game.burstsLeft === 0;
    $('burstBtn').textContent = training ? '3連打 発動！' : game.burstActive
        ? game.perTurn + '連打中 · あと' + game.remaining + '手'
        : game.perTurn + '連打 ×' + game.burstsLeft;
    $('burstBtn').classList.toggle('urgent', Boolean(opportunity));
    $('turnMode').disabled = !setup;
    $('burstMax').disabled = !setup;
    $('burstCountField').hidden = game.turnMode !== 'burst';
    $('turnModeNote').textContent = game.turnMode === 'burst'
        ? '普段は1手。連打の使用回数をいつ切るかが勝負。'
        : '自由モード。毎ターン' + game.perTurn + '手まで打てる。';
    $('multiTitle').textContent = game.turnMode === 'burst' ? '連打中に置ける石' : '毎ターン置ける石';
    // A normal one-stone turn auto-ends. Only display End Turn if there's
    // a remaining decision (cheat action, active combo, or unlimited mode).
    $('endTurn').hidden = !playing || setup || done || training
        || (game.turnMode === 'burst' && !game.turnPlayed && !game.burstActive);
    $('passBtn').hidden = setup || done || training || (game.turnMode === 'burst' && (game.turnPlayed || game.burstActive));
    $('reset').hidden = setup || done || training;
    $('mainActions').classList.toggle('done-actions', done);
    $('startBtn').disabled = !setup || !engineReady;
    $('endTurn').disabled = !playing || !engineReady;
    $('passBtn').disabled = !playing || !engineReady || game.turnPlayed;
    $('size').disabled = !setup;
    $('aiVisits').disabled = !setup;
    for (const id of ['handicap', 'multi', 'bonus'])
        $(id).disabled = !setup;
    for (const button of document.querySelectorAll('[data-power]')) {
        const type = button.dataset.power;
        button.disabled = !setup && (!engineReady || !playing || game.charges[type] <= 0);
        button.setAttribute('aria-pressed', String(setup ? game.enabledPowers[type] : game.selectedPower === type));
        button.classList.toggle('chosen', setup ? game.enabledPowers[type] : game.selectedPower === type);
        $('charge-' + type).textContent = setup ? (game.enabledPowers[type] ? 'ON' : 'OFF') : game.enabledPowers[type] ? game.charges[type] + '回' : 'OFF';
        for (const count of document.querySelectorAll('[data-charge="' + type + '"]'))
            count.textContent = game.enabledPowers[type] ? '×' + game.charges[type] : 'OFF';
    }
    $('powerHelp').textContent = setup ? '使いたい技をタップしてON / OFFを切り替え' : game.selectedPower
        ? '選択中：' + ({ freeze: 'AIの手番停止', bomb: '爆弾を落とす場所', convert: '寝返らせる白石', drop: '黒石を置く空点' })[game.selectedPower] + 'をタップ'
        : '技を選んで使う位置をタップ。もう一度押すと解除できます。';
    $('handicapLabel').textContent = game.handicap + '個';
    $('multiLabel').textContent = game.perTurn + '手';
    $('burstMaxLabel').textContent = game.burstMax + '回';
    $('bonusLabel').textContent = game.bonus + '目';
    $('hintQuick').textContent = 'ヒント';
    $('hintQuick').setAttribute('aria-pressed', String($('hint').checked));
    $('hintQuick').setAttribute('aria-label', $('hint').checked ? 'ヒントをオフにする' : 'ヒントをオンにする');
    $('hintQuick').disabled = !engineReady || !playing;
    $('movesLeft').hidden = (setup && game.handicap === 0) || game.mode === 'scoring';
    $('setupNote').hidden = game.handicap === 0;
    $('movesLeft').textContent = training ? (tutorial?.stage === 2 ? '黒 ' + tutorial.placed + '/3連打' : '練習中') : setup
        ? '先置き ' + game.setupPlaced + '/' + game.handicap
        : done ? '対局終了' : game.turnMode === 'burst'
            ? (game.burstActive ? '連打中 ' : '通常 ') + '残り ' + game.remaining + '/' + game.turnAllowance + '手'
            : '残り ' + game.remaining + '/' + game.perTurn + '手';
    $('roundCounter').hidden = game.mode === 'scoring';
    $('roundCounter').textContent = training ? '9路の練習盤' : setup
        ? SIZE + '路・' + (game.turnMode === 'burst' ? game.perTurn + '連打 × ' + game.burstMax + '回' : '毎ターン' + game.perTurn + '手')
        : done ? '双方パスで終局'
            : game.mode === 'scoring' ? '双方パス・採点確認中' : (game.aiTurns + 1) + '巡目';
    $('turnLabel').textContent = ({ tutorial: '操作練習', setup: '対局準備', player: 'あなたの番', ai: 'AIの番', scoring: '終局', done: '対局終了' })[game.mode];
    $('gamePhase').textContent = ({ tutorial: '練習', setup: '対局準備', player: '黒番', ai: 'AI思考中', scoring: '採点確認', done: '勝負あり' })[game.mode];
    const blackStones = game.board.filter(color => color === BLACK).length;
    const whiteStones = game.board.filter(color => color === WHITE).length;
    const areaLabel = done && game.result
        ? '最終得点 黒 ' + game.result.black.toFixed(1) + ' / 白 ' + game.result.white.toFixed(1)
        : '盤上の石 黒 ' + blackStones + ' / 白 ' + whiteStones;
    $('scoreLabel').textContent = areaLabel;
    $('areaNow').textContent = areaLabel;
    const reading = game.mode === 'tutorial' ? (game.situation?.key === boardKey(game.board) ? game.situation : null) : game.displaySituation;
    $('situationState').textContent = done ? '対局終了' : !engineReady ? '準備中' : reading && (game.turnPlayed || game.mode === 'ai' || (game.mode === 'player' && reading.key !== boardKey(game.board))) ? '前手番の参考値' : reading ? '通常ルールでの参考値' : '解析待ち';
    const evaluated = reading ? formatSituation(reading.value, game.bonus, SIZE) : null;
    if (reading && !evaluated)
        $('situationState').textContent = 'AI評価が不正なため非表示';
    $('blackWinLabel').textContent = evaluated?.blackLabel ?? '黒 —';
    $('whiteWinLabel').textContent = evaluated?.whiteLabel ?? '白 —';
    $('leadEstimate').textContent = evaluated?.leadLabel ?? '予想目数差 —';
    $('blackWinBar').style.width = (evaluated?.blackPercent ?? 50) + '%';
    $('matchOutlook').hidden = setup || training || done || game.mode === 'scoring';
    $('outlookState').textContent = $('situationState').textContent;
    $('outlookBlack').textContent = evaluated?.blackLabel ?? '黒 —';
    $('outlookWhite').textContent = evaluated?.whiteLabel ?? '白 —';
    $('outlookBlackBar').style.width = (evaluated?.blackPercent ?? 50) + '%';
    $('territoryToggle').setAttribute('aria-pressed', String(game.ownershipView));
    $('territoryToggle').textContent = game.ownershipView ? '陣地を隠す' : '陣地を表示';
    $('territoryToggle').disabled = !engineReady || setup || game.mode === 'scoring' || training;
    const failedWhiteTurn = game.mode === 'ai' && !game.busy;
    const restartable = !engineReady && !engineLoading && (setup || playing);
    $('situationRefresh').textContent = failedWhiteTurn ? 'AI再試行'
        : restartable ? 'AI再起動' : '更新';
    $('situationRefresh').disabled = failedWhiteTurn ? false
        : restartable ? false
            : !engineReady || setup || game.busy || game.mode === 'scoring' || training;
    renderGuide(game, tutorial);
    $('mainActions').hidden = done || training || game.mode === 'scoring';
    $('scoringPanel').hidden = game.mode !== 'scoring';
    if (game.mode === 'scoring') {
        const preview = reviewedScore(game, SIZE, KOMI);
        $('scoringScore').textContent = '黒 ' + preview.black.toFixed(1) + '目 / 白 ' + preview.white.toFixed(1) + '目';
        const pending = game.scoringEvaluation === 'pending';
        const suggested = game.scoringSuggested.size;
        const changed = selectedDiffersFromSuggestion(game);
        const failed = game.scoringEvaluation === 'failed';
        $('confirmScore').disabled = pending;
        $('confirmScore').textContent = pending ? '採点中…' : '結果を確定';
        const note = pending ? 'AIが採点しています…'
            : failed ? 'AIの採点に失敗しました。この結果は参考扱いです。'
                : changed ? '修正した結果は戦績に残りません'
                    : suggested ? 'AIが' + suggested + '子を除外して採点しました' : 'AIによる採点結果';
        $('scoringAdvice').textContent = note;
        $('scoringAdvice').hidden = false;
        $('scoringAdvice').classList.toggle('scoring-warning', failed || changed);
        $('adjustScoring').hidden = pending;
        $('adjustScoring').textContent = scoringAdjustOpen ? '修正を閉じる' : '採点を修正';
        $('adjustScoring').setAttribute('aria-expanded', String(scoringAdjustOpen));
        $('scoringEdit').hidden = !scoringAdjustOpen || pending;
        $('useScoringAdvice').hidden = !scoringAdjustOpen || failed || !changed;
        $('useScoringAdvice').textContent = 'AIの採点に戻す';
    }
    $('quickPowers').hidden = setup || done || game.mode === 'scoring' || training || !anyPowers;
    $('message').hidden = done || training;
    $('gameStatus').classList.toggle('is-done', done);
    $('resultPanel').hidden = !done;
    $('resultPanel').classList.toggle('won', Boolean(game.result?.won && !game.result?.provisional));
    if (done && game.result) {
        const result = game.result;
        const quip = resultQuip(game);
        $('resultPanel').classList.toggle('clean-win', quip.cleanWin);
        $('resultKicker').textContent = quip.cleanWin ? 'NO CHEATS / 反則なしの勝利' : 'MATCH RESULT / 対局結果';
        $('resultQuip').textContent = '「' + quip.line + '」';
        $('resultTitle').textContent = result.provisional ? '参考採点' : result.won ? 'あなたの勝ち。' : 'AIの勝ち。';
        $('resultMargin').textContent = Math.abs(result.black - result.white).toFixed(1) + '目差';
        $('resultDetail').textContent = '黒 ' + result.black.toFixed(1) + '目 / 白 ' + result.white.toFixed(1) + '目';
        $('resultBoardSize').textContent = SIZE + '路';
        $('resultHandicap').textContent = '先置き ' + game.handicap + '子';
        $('resultCheat').textContent = game.turnMode === 'burst'
            ? game.perTurn + '連打 ' + game.burstsUsed + '/' + game.burstMax + '回使用'
            : '毎ターン ' + game.perTurn + '手';
        $('resultVisits').textContent = 'AI ' + strengthLabel(game.visits);
    }
}
function reviewedScore(game, SIZE, KOMI) {
    const board = game.board.slice();
    for (const point of game.deadStones)
        board[point] = EMPTY;
    return scoreArea(board, SIZE, game.bonus, KOMI);
}
/** Show real loading stages by the disabled start action, and a retry if initialization fails. */
export function renderEngineLoading(game, status) {
    const visible = !status.ready && game.mode !== 'tutorial' && game.mode !== 'done';
    $('engineLoadingPanel').hidden = !visible;
    $('engineLoadingPanel').classList.toggle('failed', !status.loading);
    $('engineLoadingTitle').textContent = status.loading ? 'プロ級AIを準備しています' : 'AIを起動できません';
    $('engineLoadingDetail').textContent = status.loading ? status.phase : status.failure || '通信状況を確認して再試行してください。';
    $('engineRetry').hidden = status.loading;
    $('gamePhase').hidden = game.mode === 'setup' && status.ready;
    if (game.mode === 'setup') {
        $('gamePhase').textContent = status.ready ? '' : status.loading ? 'AI読み込み中' : 'AI起動失敗';
        $('gamePhase').hidden = status.ready;
        $('message').hidden = !game.handicap || game.setupPlaced === game.handicap;
    }
    $('startBtn').textContent = 'ルールを確定';
    $('setupEngineStatus').textContent = status.ready ? '' : status.loading ? 'AIを準備中…' : status.failure ? 'AIの起動に失敗しました' : 'AIの起動待ち';
    $('setupRetry').hidden = !status.failure || status.loading || status.ready;
}
/** Render shell, rule selection, board zoom and replay affordances from game state. */
export function renderFrameView(game, size, options) {
    const shell = document.querySelector('.shell');
    shell.classList.toggle('preparing', game.mode === 'setup');
    shell.classList.toggle('result-mode', game.mode === 'done');
    const playing = game.mode === 'player' || game.mode === 'ai';
    shell.classList.toggle('playing', playing);
    if (game.mode !== 'done')
        shell.classList.remove('result-reveal');
    const setup = game.mode === 'setup';
    $('setupScreen').hidden = !setup;
    $('setupConfirmBar').hidden = !setup;
    $('setupCustomization').hidden = !options.customExpanded || !setup;
    $('customToggle').setAttribute('aria-expanded', String(options.customExpanded));
    const currentPreset = matchPreset({ size, visits: game.visits, handicap: game.handicap,
        bonus: game.bonus, turnMode: game.turnMode, perTurn: game.perTurn,
        burstMax: game.burstMax, enabledPowers: game.enabledPowers });
    for (const button of document.querySelectorAll('[data-preset]')) {
        button.setAttribute('aria-pressed', String(button.dataset.preset === currentPreset));
    }
    $('currentRules').textContent = currentPreset
        ? '「' + MATCH_PRESETS.find(p => p.id === currentPreset).title + '」を選択中' : 'カスタム設定中';
    for (const button of document.querySelectorAll('[data-setup-power]')) {
        const type = button.dataset.setupPower;
        const selected = game.enabledPowers[type];
        button.setAttribute('aria-pressed', String(selected));
        button.querySelector('small').textContent = selected ? 'ON' : 'OFF';
    }
    $('handicapPlacement').hidden = !setup || game.handicap === 0;
    if (setup) {
        $('handicapBoard').innerHTML = renderBoardMarkup(game, size);
        $('handicapProgress').textContent = '配置済み ' + game.setupPlaced + ' / ' + game.handicap + '子';
    }
    $('boardZoom').hidden = size === 9;
    $('boardZoom').setAttribute('aria-pressed', String(options.boardZoomed));
    $('boardZoom').textContent = options.boardZoomed ? '全体表示' : '拡大して打つ';
    $('boardZoomHelp').hidden = !options.boardZoomed || size === 9;
    $('boardContainer').classList.toggle('zoomed', options.boardZoomed && size > 9 && game.mode !== 'done');
    $('boardContainer').classList.toggle('size-13', size === 13);
    $('boardContainer').classList.toggle('size-19', size === 19);
    $('boardCursorStatus').textContent = options.keyboardIndex >= 0 && options.keyboardIndex < game.board.length
        ? formatPosition(options.keyboardIndex, size) + ' ' + { 0: '空点', 1: '黒石', 2: '白石' }[game.board[options.keyboardIndex]] : '';
    $('matchExportPanel').hidden = ['setup', 'tutorial'].includes(game.mode);
    $('recordCopy').hidden = ['setup', 'tutorial'].includes(game.mode);
    $('diagnosticCopy').hidden = ['setup', 'tutorial'].includes(game.mode);
}
/** Worker status is a visual concern; Worker lifecycle remains in LocalAiSession. */
export function renderAiIndicator(status) {
    $('engineState').textContent = status.ready ? status.backend
        : status.loading ? '読み込み中' : status.failure ? '起動できません' : '未起動';
    $('engineIndicator').classList.toggle('ready', status.ready);
}
/** The shape sheet is a mobile-only projection of the controller's open state. */
export function renderDetailsPanel(game, requestedOpen) {
    const compact = window.matchMedia('(max-width:850px)').matches;
    const playing = game.mode === 'player' || game.mode === 'ai';
    const open = compact && playing && requestedOpen;
    $('hintQuick').hidden = !playing;
    $('detailsToggle').hidden = !(compact && playing);
    $('detailsToggle').setAttribute('aria-expanded', String(open));
    $('detailsDismiss').hidden = !open;
    $('detailsClose').hidden = !open;
    $('gameSidebar').hidden = compact && playing && !open;
    document.querySelector('.shell').classList.toggle('details-open', open);
    return open;
}
