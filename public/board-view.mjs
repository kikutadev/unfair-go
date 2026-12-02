import { BLACK, WHITE, EMPTY, boardKey } from './rules.mjs';
import { LESSON_STEPS } from './tutorial.mjs';
const LETTERS = 'ABCDEFGHJKLMNOPQRST';
/** A stone fills one intersection pitch without clipping at the outer edge.
 * Reused for move/capture effects so animation stays on the right intersection. */
export function boardGeometry(size) {
    const begin = size === 9 ? 70 : size === 13 ? 57 : 52;
    const end = 760 - begin;
    const step = (end - begin) / (size - 1);
    return { begin, end, step, stoneRadius: step * .47 };
}
// Shared stone surface: gentle body shading plus fine mineral grain.
const GRAIN_FINE = 'M2 3h1 M9 6h.8 M17 3h1 M25 9h.7 M5 15h1 M14 12h.7 M21 19h1 M3 25h.8 M12 27h1 M25 27h.8 M7 32h.7 M17 35h1 M29 35h.8 M23 2h.8 M32 17h.7 M33 29h.7';
const GRAIN_DARK = 'M5 7h.7 M13 3h1 M28 5h.8 M19 10h1 M3 21h.7 M9 23h.7 M26 16h.8 M18 27h.7 M31 25h.7 M14 34h.8 M28 36h.7 M1 37h.8';
const SURFACE = '<defs>'
    + '<radialGradient id="stone-matte-black" cx="32%" cy="24%" r="86%">'
    + '<stop offset="0%" stop-color="#373839"/>'
    + '<stop offset="42%" stop-color="#292b2c"/>'
    + '<stop offset="76%" stop-color="#202326"/>'
    + '<stop offset="100%" stop-color="#141719"/></radialGradient>'
    + '<radialGradient id="stone-matte-white" cx="32%" cy="24%" r="86%">'
    + '<stop offset="0%" stop-color="#fffbf1"/>'
    + '<stop offset="42%" stop-color="#f3eee2"/>'
    + '<stop offset="76%" stop-color="#e8e1d4"/>'
    + '<stop offset="100%" stop-color="#d4cbbd"/></radialGradient>'
    + '<pattern id="stone-grain-black" width="37" height="39" patternUnits="userSpaceOnUse">'
    + '<path d="' + GRAIN_FINE + '" stroke="#e2e0dc" stroke-width="1.2" opacity=".22"/>'
    + '<path d="' + GRAIN_DARK + '" stroke="#05090b" stroke-width="1.2" opacity=".25"/>'
    + '</pattern>'
    + '<pattern id="stone-grain-white" width="37" height="39" patternUnits="userSpaceOnUse">'
    + '<path d="' + GRAIN_FINE + '" stroke="#fffdf7" stroke-width="1.2" opacity=".28"/>'
    + '<path d="' + GRAIN_DARK + '" stroke="#847b6e" stroke-width="1" opacity=".22"/>'
    + '</pattern>'
    + '</defs>';
/** Paint a fixed-size SVG board; targets remain large enough for touch input. */
export function renderBoardMarkup(game, size, tutorial = null, keyboardIndex = -1) {
    const SIZE = size;
    const positionName = (index) => index < 0 ? 'パス' : LETTERS[index % SIZE] + (SIZE - Math.floor(index / SIZE));
    const { begin, end, step, stoneRadius } = boardGeometry(SIZE);
    const starCoords = SIZE === 9 ? [2, 4, 6] : SIZE === 13 ? [3, 6, 9] : [3, 9, 15];
    let out = SURFACE + '<rect width="760" height="760" fill="#dfbc85"/>';
    for (let i = 0; i < SIZE; i++) {
        const pos = begin + i * step;
        out += `<line class="board-line" x1="${begin}" y1="${pos}" x2="${end}" y2="${pos}"/>`;
        out += `<line class="board-line" x1="${pos}" y1="${begin}" x2="${pos}" y2="${end}"/>`;
        out += `<text x="${pos}" y="23" fill="#705134" font-size="15" text-anchor="middle">${LETTERS[i]}</text>`;
        out += `<text x="9" y="${pos + 5}" fill="#705134" font-size="15">${SIZE - i}</text>`;
    }
    for (const x of starCoords)
        for (const y of starCoords) {
            out += `<circle class="star" cx="${begin + x * step}" cy="${begin + y * step}" r="4.5"/>`;
        }
    const ranks = new Map(game.hints.map((p, index) => [p.index, index + 1]));
    const tacticalTargets = new Set(game.safetyThreats?.length ? [] : (game.tactic?.stones || game.opportunity?.stones || []));
    const endangeredLiberty = game.safetyThreats?.[0]?.point ?? -1;
    const ownership = game.ownershipView && game.situation?.key === boardKey(game.board)
        ? game.situation.ownership : null;
    for (let index = 0; index < game.board.length; index++) {
        const x = begin + (index % SIZE) * step, y = begin + Math.floor(index / SIZE) * step;
        if (ownership && game.board[index] === EMPTY && Number.isFinite(ownership[index])) {
            const control = ownership[index];
            const strength = Math.abs(control);
            if (strength > .48) {
                const type = control > 0 ? 'territory-dark' : 'territory-light';
                const width = Math.min(step * .72, 57);
                const opacity = Math.min(.35, .10 + .25 * strength);
                out += `<rect class="${type}" x="${x - width / 2}" y="${y - width / 2}" width="${width}" height="${width}" rx="5" opacity="${opacity.toFixed(2)}"/>`;
            }
        }
        if (game.board[index] === BLACK || game.board[index] === WHITE) {
            const black = game.board[index] === BLACK;
            const dead = game.deadStones.has(index) && game.mode === 'scoring' ? ' stone-dead' : '';
            out += `<circle class="stone-${black ? 'black' : 'white'}${dead}" cx="${x}" cy="${y}" r="${stoneRadius}"/>`;
            out += `<circle class="stone-grain stone-grain-${black ? 'black' : 'white'}${dead}" cx="${x}" cy="${y}" r="${stoneRadius * .97}"/>`;
        }
        if (game.mode === 'scoring' && game.deadStones.has(index)) {
            const r = stoneRadius * .54;
            out += `<path class="dead-mark" d="M${x - r},${y - r} L${x + r},${y + r} M${x + r},${y - r} L${x - r},${y + r}"/>`;
        }
        if (game.board[index] === EMPTY && index === endangeredLiberty) {
            out += `<circle class="safety-liberty" cx="${x}" cy="${y}" r="${stoneRadius * 1.13}"/>`;
            out += `<text class="safety-marker" x="${x}" y="${y + 6}">!</text>`;
        }
        if (game.board[index] === EMPTY && ranks.has(index)) {
            out += `<circle class="hint-circle" cx="${x}" cy="${y}" r="${stoneRadius * .85}"/>`;
            out += `<text class="hint-rank" x="${x}" y="${y + 6}">${ranks.get(index)}</text>`;
        }
        if (tacticalTargets.has(index) && game.board[index] === WHITE)
            out += `<circle class="tactic-target" cx="${x}" cy="${y}" r="${stoneRadius * 1.35}"/>`;
        if (game.last === index && game.board[index] !== EMPTY)
            out += `<circle class="last-ring" cx="${x}" cy="${y}" r="${stoneRadius * .5}"/>`;
        if (game.preview === index)
            out += `<circle class="preview-ring" cx="${x}" cy="${y}" r="${stoneRadius * 1.18}"/>`;
    }
    const stepSize = step;
    if (tutorial && game.mode === 'tutorial') {
        const lesson = LESSON_STEPS[tutorial.stage];
        if (lesson?.target !== null && lesson?.target !== undefined) {
            const target = lesson.target;
            const x = begin + target % SIZE * stepSize;
            const y = begin + Math.floor(target / SIZE) * stepSize;
            out += `<circle class="tutorial-target" cx="${x}" cy="${y}" r="${Math.max(25, stoneRadius * 1.65)}"/>`;
            out += `<text class="tutorial-pin" x="${x}" y="${y - 34}">ここ!</text>`;
        }
        if (tutorial.stage === 2 && tutorial.burstArmed) {
            for (const point of [39, 41, 49]) {
                if (game.board[point] !== EMPTY)
                    continue;
                const x = begin + point % SIZE * stepSize, y = begin + Math.floor(point / SIZE) * stepSize;
                out += `<circle class="tutorial-target" cx="${x}" cy="${y}" r="${Math.max(25, stoneRadius * 1.65)}"/>`;
            }
        }
    }
    if (keyboardIndex >= 0 && keyboardIndex < SIZE * SIZE) {
        const x = begin + keyboardIndex % SIZE * step, y = begin + Math.floor(keyboardIndex / SIZE) * step;
        const r = Math.max(8, Math.min(19, step * .32));
        out += `<circle class="keyboard-ring" cx="${x}" cy="${y}" r="${r + 5}"/>`;
        out += `<circle class="keyboard-ring-inner" cx="${x}" cy="${y}" r="${r + 1}"/>`;
    }
    for (let index = 0; index < SIZE * SIZE; index++) {
        const x = begin + index % SIZE * step, y = begin + Math.floor(index / SIZE) * step;
        out += `<circle data-pos="${index}" class="intersect" cx="${x}" cy="${y}" r="${step * .5}" aria-label="${positionName(index)}"/>`;
    }
    return out;
}
