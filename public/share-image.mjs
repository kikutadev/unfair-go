import { resultQuip } from './result-quip.mjs';
const LETTERS = 'ABCDEFGHJKLMNOPQRST';
/** User-facing strength; the underlying search budgets stay unchanged. */
export function strengthLabel(visits) {
    return { 24: '普通', 48: '強い', 96: '最強' }[visits] ?? '強い';
}
export function shareText(game, url) {
    if (!game.result)
        throw new Error('対局結果がありません');
    const outcome = game.result.provisional ? '参考採点' : game.result.won ? '勝利！' : '敗北。';
    return `#反則囲碁。\n${outcome}\n${url}`;
}
/** A static portrait rendition of the result screen, without its controls.
 * Synchronous canvas export keeps mobile share/copy within the tap activation.
 */
export function drawShareCard(canvas, game, size) {
    if (!game.result)
        throw new Error('対局結果がありません');
    const ctx = canvas.getContext('2d');
    if (!ctx)
        throw new Error('画像を生成できません');
    const result = game.result;
    const quip = resultQuip(game);
    const won = Boolean(result.won && !result.provisional);
    const outcome = result.provisional ? '参考採点' : won ? 'あなたの勝ち。' : 'AIの勝ち。';
    const font = (weight, px) => weight + ' ' + px + 'px -apple-system, BlinkMacSystemFont, "Hiragino Kaku Gothic ProN", "Yu Gothic", sans-serif';
    const write = (text, x, y, px, color, weight = 900) => {
        ctx.fillStyle = color;
        ctx.font = font(weight, px);
        ctx.fillText(text, x, y);
    };
    const fill = (x, y, w, h, color) => {
        ctx.fillStyle = color;
        ctx.fillRect(x, y, w, h);
    };
    const textWidth = (text, px) => typeof ctx.measureText === 'function' ? ctx.measureText(text).width : Array.from(text).length * px;
    const wrapped = (text, x, y, px, color, maxWidth) => {
        ctx.font = font(900, px);
        let line = '';
        for (const ch of Array.from(text)) {
            if (line && textWidth(line + ch, px) > maxWidth) {
                write(line, x, y, px, color);
                y += 40;
                line = '';
            }
            line += ch;
        }
        if (line)
            write(line, x, y, px, color);
    };
    canvas.width = 1080;
    canvas.height = 1540;
    ctx.textAlign = 'left';
    fill(0, 0, 1080, 1540, '#0b141e');
    // Same wordmark and header divider as the onscreen mast. No hashtag in PNG.
    write('反則囲碁', 58, 93, 62, '#fff5d8', 1000);
    ctx.font = font(1000, 62);
    write('。', 58 + textWidth('反則囲碁', 62), 93, 62, '#f35730', 1000);
    fill(54, 120, 972, 4, '#ca9736');
    // Final board matches the unzoomed result scene, not the hint/preview board.
    const outer = 830, left = 125, top = 160, edge = 8, inner = outer - 2 * edge, pad = 50;
    fill(left, top, outer, outer, '#a7763e');
    fill(left + edge, top + edge, inner, inner, '#e0bd85');
    const startX = left + edge + pad, startY = top + edge + pad;
    const grid = inner - 2 * pad, step = grid / (size - 1);
    ctx.strokeStyle = '#785733';
    ctx.lineWidth = size === 19 ? 2 : 2.7;
    for (let i = 0; i < size; i++) {
        const offset = i * step;
        ctx.beginPath();
        ctx.moveTo(startX, startY + offset);
        ctx.lineTo(startX + grid, startY + offset);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(startX + offset, startY);
        ctx.lineTo(startX + offset, startY + grid);
        ctx.stroke();
        write(LETTERS[i], startX + offset - 7, top + 37, 17, '#826144', 700);
        write(String(size - i), left + 18, startY + offset + 6, 17, '#826144', 700);
    }
    const stars = size === 9 ? [2, 4, 6] : size === 13 ? [3, 6, 9] : [3, 9, 15];
    for (const x of stars)
        for (const y of stars) {
            ctx.fillStyle = '#785733';
            ctx.beginPath();
            ctx.arc(startX + x * step, startY + y * step, size === 19 ? 3.6 : 5, 0, Math.PI * 2);
            ctx.fill();
        }
    const radius = step * .47;
    for (let i = 0; i < size * size; i++) {
        const stone = game.board[i];
        if (stone !== 1 && stone !== 2)
            continue;
        const x = startX + i % size * step, y = startY + Math.floor(i / size) * step;
        ctx.save();
        ctx.shadowColor = '#20160f45';
        ctx.shadowBlur = 1.5;
        ctx.shadowOffsetY = 1;
        ctx.beginPath();
        ctx.arc(x, y, radius, 0, Math.PI * 2);
        const matte = ctx.createRadialGradient(x - radius * .32, y - radius * .24, 0, x, y, radius * 1.55);
        const colors = stone === 1
            ? ['#373839', '#292b2c', '#202326', '#141719']
            : ['#fffbf1', '#f3eee2', '#e8e1d4', '#d4cbbd'];
        matte.addColorStop(0, colors[0]);
        matte.addColorStop(.42, colors[1]);
        matte.addColorStop(.76, colors[2]);
        matte.addColorStop(1, colors[3]);
        ctx.fillStyle = matte;
        ctx.fill();
        ctx.shadowColor = 'transparent';
        ctx.strokeStyle = stone === 1 ? '#161a1c' : '#aba394';
        ctx.lineWidth = 1;
        ctx.stroke();
        // Tiny deterministic flecks suggest a mineral surface, without glossy spots.
        ctx.globalAlpha = stone === 1 ? .18 : .13;
        ctx.fillStyle = stone === 1 ? '#a8a6a0' : '#867b6c';
        for (let grain = 0; grain < 28; grain++) {
            const dx = (((i * 19 + grain * 37) % 103) / 102 * 1.7 - .85) * radius;
            const dy = (((i * 43 + grain * 61) % 109) / 108 * 1.7 - .85) * radius;
            if (dx * dx + dy * dy < radius * radius * .78) {
                const dot = Math.max(.7, radius * .025);
                ctx.fillRect(x + dx, y + dy, dot, dot);
            }
        }
        ctx.restore();
    }
    // The result panel contains exactly the same information as the screen,
    // while omitting the share/save/copy/retry/title buttons.
    const px = 65, py = 1030, pw = 950, ph = 438;
    fill(px + 9, py + 12, pw, ph, '#050c12');
    fill(px, py, pw, ph, won ? (quip.cleanWin ? '#2b3022' : '#28291f') : '#192b33');
    fill(px, py, pw, 7, quip.cleanWin ? '#fff0a7' : won ? '#ffc54a' : '#f6b836');
    write(quip.cleanWin ? 'NO CHEATS / 反則なしの勝利' : 'MATCH RESULT / 対局結果', px + 32, py + 45, 22, '#ffcd67', 900);
    write('VS プロ級AI', px + pw - 193, py + 45, 20, '#b7c5c9', 800);
    write(outcome, px + 32, py + 112, 61, '#fff6dc', 1000);
    write(Math.abs(result.black - result.white).toFixed(1) + '目差', px + 32, py + 219, 102, quip.cleanWin ? '#ffe78b' : '#ffc339', 1000);
    write('黒 ' + result.black.toFixed(1) + '目 / 白 ' + result.white.toFixed(1) + '目', px + 33, py + 262, 28, '#e9d9b8', 800);
    fill(px + 33, py + 279, 5, 78, quip.cleanWin ? '#fff0a7' : '#e7ad44');
    wrapped('「' + quip.line + '」', px + 54, py + 324, 32, quip.cleanWin ? '#fff5cf' : '#ffe0a0', pw - 100);
    const facts = [
        size + '路', '先置き ' + game.handicap + '子',
        game.turnMode === 'burst' ? game.perTurn + '連打 ' + game.burstsUsed + '/' + game.burstMax + '回使用'
            : '毎ターン ' + game.perTurn + '手',
        'AI ' + strengthLabel(game.visits),
    ];
    fill(px + 32, py + 367, pw - 64, 2, '#576166');
    let fx = px + 32;
    for (const fact of facts) {
        ctx.font = font(850, 21);
        const fw = textWidth(fact, 21) + 25;
        fill(fx, py + 377, fw, 31, '#293a43');
        write(fact, fx + 12, py + 400, 21, '#e9f0ee', 850);
        fx += fw + 12;
    }
    fill(px + 32, py + 417, pw - 64, 2, '#576166');
}
export function makeSharePng(game, size) {
    const canvas = document.createElement('canvas');
    drawShareCard(canvas, game, size);
    // Synchronous encoding preserves the user's click activation for share/copy on iOS Safari.
    const data = atob(canvas.toDataURL('image/png').split(',')[1]);
    const bytes = new Uint8Array(data.length);
    for (let i = 0; i < data.length; i++)
        bytes[i] = data.charCodeAt(i);
    return new Blob([bytes], { type: 'image/png' });
}
