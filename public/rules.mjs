// Pure rules for an intentionally unfair Go game. No AI or DOM dependencies.
export const BLACK = 1;
export const WHITE = 2;
export const EMPTY = 0;
/** Return adjacent intersections on a square board, without wrapping across rows. */
export function adjacent(index, size) {
    if (!Number.isInteger(index) || index < 0 || index >= size * size)
        return [];
    const x = index % size, y = Math.floor(index / size);
    const out = [];
    if (x > 0)
        out.push(index - 1);
    if (x < size - 1)
        out.push(index + 1);
    if (y > 0)
        out.push(index - size);
    if (y < size - 1)
        out.push(index + size);
    return out;
}
/** Identify a connected group and all liberties so captures can be handled accurately. */
export function groupAt(board, size, start) {
    const color = board[start];
    if (color !== BLACK && color !== WHITE)
        return { stones: [], liberties: new Set() };
    const visited = new Set([start]);
    const stack = [start];
    const liberties = new Set();
    while (stack.length) {
        const point = stack.pop();
        for (const next of adjacent(point, size)) {
            if (board[next] === EMPTY)
                liberties.add(next);
            else if (board[next] === color && !visited.has(next)) {
                visited.add(next);
                stack.push(next);
            }
        }
    }
    return { stones: [...visited], liberties };
}
/** Serialize a full board for positional superko checks and game-history tracking. */
export function boardKey(board) {
    return Array.from(board).join('');
}
/** Place one stone, capture dead opponent groups, disallow suicide and repeated positions. */
export function placeStone(board, size, index, color, seen = new Set()) {
    if (![BLACK, WHITE].includes(color) || !Number.isInteger(index) || index < 0 || index >= size * size) {
        return { ok: false, error: '範囲外の着手です' };
    }
    if (board[index] !== EMPTY)
        return { ok: false, error: '石のある場所には置けません' };
    const next = board.slice();
    next[index] = color;
    const opponent = color === BLACK ? WHITE : BLACK;
    let captured = 0;
    for (const neighbor of adjacent(index, size)) {
        if (next[neighbor] !== opponent)
            continue;
        const group = groupAt(next, size, neighbor);
        if (group.liberties.size === 0) {
            for (const point of group.stones)
                next[point] = EMPTY;
            captured += group.stones.length;
        }
    }
    if (groupAt(next, size, index).liberties.size === 0) {
        return { ok: false, error: '自殺手です' };
    }
    const key = boardKey(next);
    if (seen.has(key))
        return { ok: false, error: 'コウ・同形反復は禁止です' };
    return { ok: true, board: next, captured, key };
}
/** Normalize liberties after a magic edit; remove opponent dead groups before own dead groups. */
export function normalizeMagic(board, size, actor = BLACK) {
    const next = board.slice();
    for (const color of [actor === BLACK ? WHITE : BLACK, actor]) {
        const visited = new Set();
        for (let i = 0; i < next.length; i++) {
            if (next[i] !== color || visited.has(i))
                continue;
            const group = groupAt(next, size, i);
            group.stones.forEach(point => visited.add(point));
            if (group.liberties.size === 0)
                group.stones.forEach(point => { next[point] = EMPTY; });
        }
    }
    return next;
}
/** Apply one unfair special power while preserving a stable Go-board representation. */
export function useMagic(board, size, type, target) {
    if (!Number.isInteger(target) || target < 0 || target >= size * size) {
        return { ok: false, error: '碁盤上を選んでください' };
    }
    const next = board.slice();
    if (type === 'bomb') {
        const x = target % size, y = Math.floor(target / size);
        for (let dy = -1; dy <= 1; dy++)
            for (let dx = -1; dx <= 1; dx++) {
                if (x + dx >= 0 && x + dx < size && y + dy >= 0 && y + dy < size) {
                    next[(y + dy) * size + x + dx] = EMPTY;
                }
            }
    }
    else if (type === 'convert') {
        if (next[target] !== WHITE)
            return { ok: false, error: '白石を選んでください' };
        next[target] = BLACK;
    }
    else if (type === 'drop') {
        if (next[target] !== EMPTY)
            return { ok: false, error: '空点を選んでください' };
        next[target] = BLACK;
    }
    else {
        return { ok: false, error: '不明な反則技です' };
    }
    const normalized = normalizeMagic(next, size, BLACK);
    return { ok: true, board: normalized, key: boardKey(normalized) };
}
/** Score by area: stones plus wholly-surrounded vacant points (Tromp–Taylor style). */
export function scoreArea(board, size, blackBonus = 0, komi = 7.5) {
    let black = 0, white = komi;
    const visited = new Set();
    for (let i = 0; i < board.length; i++) {
        if (board[i] === BLACK) {
            black++;
            continue;
        }
        if (board[i] === WHITE) {
            white++;
            continue;
        }
        if (visited.has(i))
            continue;
        const group = [i], owners = new Set();
        visited.add(i);
        for (let j = 0; j < group.length; j++) {
            for (const neighbor of adjacent(group[j], size)) {
                if (board[neighbor] === EMPTY && !visited.has(neighbor)) {
                    visited.add(neighbor);
                    group.push(neighbor);
                }
                else if (board[neighbor] !== EMPTY)
                    owners.add(board[neighbor]);
            }
        }
        if (owners.size === 1 && owners.has(BLACK))
            black += group.length;
        if (owners.size === 1 && owners.has(WHITE))
            white += group.length;
    }
    return { black: black + blackBonus, white, winner: black + blackBonus > white ? BLACK : WHITE };
}
/** High-confidence dead-group suggestions from KataGo's point ownership prediction.
 * Ownership is positive for black and negative for white. A suggestion is NOT
 * proof of death; it must be inspected by the player after both sides pass. */
export function suggestDeadGroups(board, size, ownership, threshold = 0.8) {
    if (!ownership || ownership.length !== size * size || board.length !== size * size)
        return [];
    const visited = new Set(), out = [];
    for (let i = 0; i < board.length; i++) {
        if (board[i] === EMPTY || visited.has(i))
            continue;
        const stones = groupAt(board, size, i).stones;
        stones.forEach(p => visited.add(p));
        const ownerSum = stones.reduce((sum, p) => sum + Number(ownership[p]), 0);
        const mean = ownerSum / stones.length;
        if (!Number.isFinite(mean))
            continue;
        const opponentConfidence = board[i] === BLACK ? -mean : mean;
        if (opponentConfidence >= threshold)
            out.push({ color: board[i], stones, confidence: opponentConfidence });
    }
    return out;
}
/** Produce legal top-N intersections in decreasing raw-policy order. */
export function legalCandidates(board, size, color, logits, seen, count = 3) {
    if (!logits || logits.length < size * size + 1)
        return [];
    return Array.from({ length: size * size }, (_, index) => ({ index, weight: Number(logits[index]) }))
        .filter(({ index, weight }) => Number.isFinite(weight) && board[index] === EMPTY)
        .sort((a, b) => b.weight - a.weight)
        .filter(({ index }) => placeStone(board, size, index, color, seen).ok)
        .slice(0, count);
}
/** Fill unspecified opening handicaps on familiar star points, preserving any manual placements. */
export function automaticHandicapLocations(board, size, count) {
    const margin = size === 9 ? 2 : 3;
    const far = size - margin - 1;
    const mid = Math.floor(size / 2);
    const preferred = [
        [margin, margin], [far, far], [margin, far], [far, margin],
        [mid, mid], [margin, mid], [far, mid], [mid, margin], [mid, far],
    ];
    return preferred
        .map(([x, y]) => y * size + x)
        .filter(index => board[index] === EMPTY)
        .slice(0, count);
}
