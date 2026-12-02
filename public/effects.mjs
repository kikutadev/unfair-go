import { boardGeometry } from './board-view.mjs';
// Board-space, pointer-transparent effects triggered by actual move outcomes.
// Short CSS animations run independently from the SVG board and AI worker.
let replayEffects = false;
export function setEffectTarget(replay) { replayEffects = replay; }
const fx = () => document.getElementById(replayEffects ? 'replayFxLayer' : 'fxLayer');
const board = () => document.getElementById(replayEffects ? 'replayBoard' : 'board');
const container = () => document.getElementById(replayEffects ? 'replayBoardContainer' : 'boardContainer');
function center(index, size) {
    // getScreenCTM includes SVG viewBox letterboxing, zoom and actual CSS size.
    // Using the width/height rectangle alone displaced effects on desktop.
    const svg = board();
    const transform = svg.getScreenCTM();
    if (!transform)
        throw new Error('The board is not visible');
    const { begin, step } = boardGeometry(size);
    const point = svg.createSVGPoint();
    point.x = begin + (index % size) * step;
    point.y = begin + Math.floor(index / size) * step;
    const screenPoint = point.matrixTransform(transform);
    const layerRect = fx().getBoundingClientRect();
    return { x: screenPoint.x - layerRect.left, y: screenPoint.y - layerRect.top };
}
function element(cls, x, y, content = '') {
    const node = document.createElement('div');
    node.className = cls;
    node.style.left = x + 'px';
    node.style.top = y + 'px';
    if (content)
        node.textContent = content;
    fx().appendChild(node);
    setTimeout(() => node.remove(), 1700);
    return node;
}
function shake() {
    const el = container();
    el.classList.remove('board-shake');
    void el.offsetWidth;
    el.classList.add('board-shake');
    setTimeout(() => el.classList.remove('board-shake'), 480);
}
/** Stone impacts have visible weight, even during ordinary turns. */
export function stoneImpact(index, size, color = 'black') {
    const { x, y } = center(index, size);
    element('fx-impact fx-' + color, x, y);
    for (let n = 0; n < 8; n++) {
        const angle = n * Math.PI / 4;
        const speed = 25 + (n % 3) * 11;
        const node = element('fx-grit', x, y);
        node.style.setProperty('--tx', Math.cos(angle) * speed + 'px');
        node.style.setProperty('--ty', Math.sin(angle) * speed + 'px');
    }
}
/** Captures celebrate the exact stones removed, with a different warning when Black loses.
 *  Extra energy is reserved for groups of 3+ and 8+, not ordinary single stones. */
export function captureBurst(index, size, capturedPoints = [], stoneColor = 'white') {
    if (!capturedPoints.length)
        return;
    const lost = stoneColor === 'black', count = capturedPoints.length;
    const { x, y } = center(index, size);
    element('fx-capture-ring' + (lost ? ' fx-capture-loss' : '') + (count >= 3 ? ' fx-capture-big' : ''), x, y);
    if (count >= 3) {
        element('fx-capture-ring fx-capture-second' + (lost ? ' fx-capture-loss' : ''), x, y);
        element('fx-capture-flash' + (lost ? ' fx-capture-flash-loss' : ''), x, y);
    }
    shake();
    // Real captured coordinates; cap visual nodes when a huge group disappears.
    const visible = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : Math.min(count, 36);
    for (let k = 0; k < visible; k++) {
        const stoneIndex = Math.floor(k * count / visible);
        const point = center(capturedPoints[stoneIndex], size);
        const n = element('fx-shatter' + (lost ? ' fx-shatter-black' : ''), point.x, point.y);
        const flight = count >= 8 ? 145 : count >= 3 ? 125 : 98;
        n.style.setProperty('--tx', Math.cos(k * 2.399 + .7) * flight + 'px');
        n.style.setProperty('--ty', (Math.sin(k * 2.399 + .7) * flight - 38) + 'px');
    }
    popup(lost ? `黒石 ${count}子を失った!` : count >= 3 ? `${count}子 捕獲!!` : `${count}子 捕獲!`, lost ? 'capture-loss' : count >= 3 ? 'capture-big' : 'capture');
}
/** Activation makes the rule-breaking moment visible before the first placement. */
export function burstStart(count) {
    const bounds = board().getBoundingClientRect();
    const x = bounds.width / 2, y = bounds.height * .47;
    element('fx-burst-ignition', x, y);
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
        for (let k = 0; k < 12; k++) {
            const a = k * Math.PI / 6;
            const n = element('fx-burst-spark', x, y);
            n.style.setProperty('--tx', Math.cos(a) * Math.min(bounds.width * .38, 155) + 'px');
            n.style.setProperty('--ty', Math.sin(a) * Math.min(bounds.height * .38, 155) + 'px');
        }
    }
    popup(`${count}連打 発動!`, 'burst');
}
/** All actual free placements used, distinct from merely arming the burst. */
export function comboBurst(count) {
    const bounds = board().getBoundingClientRect();
    const node = element('fx-combo', bounds.width / 2, bounds.height * .35, count + '連打 完遂!!');
    node.dataset.combo = String(count);
    element('fx-combo-ring', bounds.width / 2, bounds.height * .52);
}
/** Bombs burst, shatter the destroyed stones, and jolt the board. */
export function bombBurst(index, size, removedPoints) {
    const { x, y } = center(index, size);
    element('fx-bomb-core', x, y);
    element('fx-bomb-ring', x, y);
    for (let i = 0; i < 18; i++) {
        const a = i * Math.PI * 2 / 18;
        const spark = element('fx-bomb-spark', x, y);
        spark.style.setProperty('--tx', Math.cos(a) * (110 + i % 3 * 30) + 'px');
        spark.style.setProperty('--ty', Math.sin(a) * (110 + i % 3 * 30) + 'px');
        spark.style.setProperty('--ang', a + 'rad');
    }
    removedPoints.forEach((p, k) => {
        const c = center(p, size);
        const stone = element('fx-shatter', c.x, c.y);
        stone.style.setProperty('--tx', Math.cos(k * 2.4) * 85 + 'px');
        stone.style.setProperty('--ty', Math.sin(k * 2.4) * 85 + 'px');
    });
    shake();
    popup('爆破!!', 'bomb');
}
/** Freezing is visible as a full-board time-stop effect, never as a static message. */
export function freezeBurst() {
    const el = container();
    el.classList.add('freeze-active');
    const bounds = board().getBoundingClientRect();
    element('fx-freeze', bounds.width * .5, bounds.height * .45, '時間停止');
    setTimeout(() => el.classList.remove('freeze-active'), 900);
}
export function convertBurst(index, size) {
    const { x, y } = center(index, size);
    element('fx-convert', x, y, '黒に寝返り!');
    for (let i = 0; i < 9; i++) {
        const spark = element('fx-bomb-spark', x, y);
        spark.style.setProperty('--tx', Math.cos(i * .698) * 60 + 'px');
        spark.style.setProperty('--ty', Math.sin(i * .698) * 60 + 'px');
    }
}
/** Spotlight a real swing in the model evaluation without inventing a number. */
export function advantageSwing(percentagePoints, blackAhead) {
    popup((blackAhead ? '黒が上昇 +' : '白が上昇 ') + Math.abs(percentagePoints).toFixed(0) + 'pt', 'swing');
    const situation = document.getElementById('situation');
    situation.classList.add('advantage-swing');
    setTimeout(() => situation.classList.remove('advantage-swing'), 850);
}
/** Keep the finish readable in the viewport even when the board is off-screen.
 * The old result effect lived only in the board and expired before the player saw it. */
export function resultBurst(won, score, provisional = false) {
    const curtain = document.getElementById('resultCurtain');
    const field = document.getElementById('resultParticles');
    const title = document.getElementById('resultCurtainTitle');
    if (!curtain || !field)
        return;
    field.replaceChildren();
    curtain.hidden = false;
    curtain.classList.toggle('is-win', won && !provisional);
    curtain.classList.toggle('is-loss', !won || provisional);
    document.getElementById('resultCurtainKicker').textContent = provisional ? 'UNVERIFIED SCORE' : won ? 'AI DEFEATED' : 'MATCH OVER';
    title.textContent = provisional ? '参考採点' : won ? '勝 利!!' : '敗 北';
    const gap = Math.abs(score.black - score.white).toFixed(1);
    document.getElementById('resultCurtainMargin').textContent = provisional
        ? '記録対象外・死石を確認してください'
        : gap + '目差で' + (won ? '勝利' : '敗北');
    document.getElementById('resultCurtainScore').textContent =
        '黒 ' + score.black.toFixed(1) + '目  /  白 ' + score.white.toFixed(1) + '目';
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const particles = reduced ? 0 : won && !provisional ? (matchMedia('(max-width:600px)').matches ? 100 : 112) : 18;
    for (let i = 0; i < particles; i++) {
        const node = document.createElement('i');
        node.className = 'result-particle';
        const angle = (i * 2.399) % (Math.PI * 2);
        const distance = 70 + (i % 9) * 42;
        node.style.setProperty('--dx', Math.cos(angle) * distance + 'px');
        node.style.setProperty('--dy', Math.sin(angle) * distance + 'px');
        node.style.setProperty('--rotation', (i * 49) + 'deg');
        node.style.setProperty('--delay', (i % 12) * 24 + 'ms');
        field.appendChild(node);
    }
    // The banner is an interactive celebration, and stays visible until dismissed.
    title.classList.remove('result-title-pop');
    void title.offsetWidth;
    title.classList.add('result-title-pop');
}
export function popup(message, variant = 'capture') {
    const bounds = board().getBoundingClientRect();
    const label = element('fx-announcement fx-announcement-' + variant, bounds.width / 2, bounds.height * .17, message);
    label.setAttribute('aria-hidden', 'true');
}
/** A completed guide action briefly highlights the success in the real board. */
export function guideSuccess(message) { popup(message, 'guide'); }
export function clearEffects() { if (fx())
    fx().replaceChildren(); }
