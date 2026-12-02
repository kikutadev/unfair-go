import { BLACK, WHITE, EMPTY, groupAt, placeStone, adjacent } from './rules.mjs';
/** Enumerate live white groups once. */
export function whiteTargets(board, size) {
    const seen = new Set(), groups = [];
    for (let i = 0; i < board.length; i++) {
        if (board[i] !== WHITE || seen.has(i))
            continue;
        const g = groupAt(board, size, i);
        for (const stone of g.stones)
            seen.add(stone);
        groups.push({ stones: g.stones, liberties: [...g.liberties] });
    }
    return groups;
}
/** Only proven immediate losses: a legal white reply capturing a black group.
 * This is not a full life/death estimator, and never predicts ladders or ko fights. */
export function immediateBlackCaptureThreats(board, size, seen = new Set()) {
    const visited = new Set(), warnings = [];
    for (let i = 0; i < board.length; i++) {
        if (board[i] !== BLACK || visited.has(i))
            continue;
        const group = groupAt(board, size, i);
        group.stones.forEach(stone => visited.add(stone));
        if (group.liberties.size !== 1)
            continue;
        const target = [...group.liberties][0];
        const response = placeStone(board, size, target, WHITE, seen);
        if (response.ok && response.captured > 0)
            warnings.push({
                stones: group.stones, point: target, captured: response.captured,
            });
    }
    return warnings.sort((a, b) => b.captured - a.captured || a.point - b.point);
}
/** Offer a verifiable one-move rescue for the largest endangered black group.
 * Never claim that the group is alive beyond the very next white move. */
export function suggestImmediateBlackRescue(board, size, seen = new Set(), knownThreats) {
    const threats = knownThreats ?? immediateBlackCaptureThreats(board, size, seen);
    if (!threats.length)
        return null;
    const group = threats[0], origin = group.stones[0];
    const options = [];
    for (let point = 0; point < board.length; point++) {
        if (board[point] !== EMPTY)
            continue;
        const move = placeStone(board, size, point, BLACK, seen);
        if (!move.ok || move.board[origin] !== BLACK)
            continue;
        const afterSeen = new Set([...seen, move.key]);
        const newThreats = immediateBlackCaptureThreats(move.board, size, afterSeen);
        if (newThreats.some(t => t.stones.includes(origin)))
            continue;
        const afterGroup = groupAt(move.board, size, origin);
        options.push({ point, savedStones: group.stones.length,
            liberties: afterGroup.liberties.size, remainingThreats: newThreats.length,
            capturedWhite: move.captured });
    }
    options.sort((a, b) => a.remainingThreats - b.remainingThreats ||
        b.liberties - a.liberties || b.capturedWhite - a.capturedWhite || a.point - b.point);
    return options[0] || null;
}
/** All current moves can be consecutive for black. Validate each hypothetical placement,
 * including suicide, captures, and repetition, rather than pretending liberties are trivially fillable. */
function findCapture(board, size, group, maxSteps, history) {
    const search = (b, remaining, used, visited) => {
        if (group.stones.every(i => b[i] !== WHITE))
            return used;
        if (used.length === maxSteps)
            return null;
        const surviving = group.stones.find(i => b[i] === WHITE);
        if (surviving === undefined)
            return null;
        const liberties = [...groupAt(b, size, surviving).liberties];
        if (liberties.length > maxSteps - used.length)
            return null;
        for (const point of liberties) {
            const next = placeStone(b, size, point, BLACK, visited);
            if (!next.ok)
                continue;
            const path = search(next.board, remaining - 1, [...used, point], new Set([...visited, next.key]));
            if (path)
                return path;
        }
        return null;
    };
    return search(board, maxSteps, [], history);
}
/** Tactical plan first, otherwise a local squeeze on the most vulnerable white group.
 * A future opponent reply can save uncaptured groups: keep 'pressure' separate from 'capture'.
 * Raw NN single-move policy is only a fallback for opening/quiet positions. */
export function planBlackTurn(board, size, remaining, seen = new Set(), policy = null) {
    const targetGroups = whiteTargets(board, size);
    const viable = [];
    for (const group of targetGroups) {
        if (group.liberties.length === 0)
            continue;
        if (group.liberties.length <= remaining) {
            const path = findCapture(board, size, group, remaining, seen);
            if (path?.length)
                viable.push({ kind: 'capture', moves: path, stones: group.stones, stonesCount: group.stones.length });
        }
    }
    viable.sort((a, b) => b.stonesCount - a.stonesCount || a.moves.length - b.moves.length);
    if (viable.length) {
        const best = viable[0];
        return { ...best, description: `白石${best.stonesCount}個を${best.moves.length}手で捕獲できる` };
    }
    // If a group can be squeezed but not fully captured this turn, choose its liberties,
    // do not claim a guaranteed future capture after the opponent's reply.
    const pressure = [];
    for (const group of targetGroups) {
        if (group.liberties.length > remaining + 3 || group.liberties.length === 0)
            continue;
        let current = board, seenPositions = new Set(seen), path = [];
        for (let n = 0; n < remaining; n++) {
            const survivor = group.stones.find(i => current[i] === WHITE);
            if (survivor === undefined)
                break;
            const liberties = [...groupAt(current, size, survivor).liberties];
            const valid = liberties.map(point => {
                const step = placeStone(current, size, point, BLACK, seenPositions);
                if (!step.ok)
                    return null;
                const ours = groupAt(step.board, size, point);
                if (ours.liberties.size <= 1 && step.captured === 0)
                    return null;
                return { point, step, safety: ours.liberties.size };
            }).filter((item) => item !== null);
            if (!valid.length)
                break;
            // Prefer moves attached to the black structure over isolated edge placements.
            valid.sort((a, b) => {
                const support = (pt) => adjacent(pt, size).filter(i => current[i] === BLACK).length;
                return support(b.point) - support(a.point) || b.safety - a.safety || a.point - b.point;
            });
            const selected = valid[0];
            path.push(selected.point);
            current = selected.step.board;
            seenPositions.add(selected.step.key);
        }
        if (!path.length)
            continue;
        const survivor = group.stones.find(i => current[i] === WHITE);
        const remainingLibs = survivor === undefined ? 0 : groupAt(current, size, survivor).liberties.size;
        pressure.push({ kind: 'pressure', moves: path, stones: group.stones, stonesCount: group.stones.length,
            score: group.stones.length * 12 + (group.liberties.length - remainingLibs) * 8 - group.liberties.length * 4,
            description: `白石${group.stones.length}個を${path.length}手で包囲（残り呼吸点${remainingLibs}、捕獲は未確定）` });
    }
    pressure.sort((a, b) => (b.score ?? 0) - (a.score ?? 0) || b.moves.length - a.moves.length);
    if (pressure.length)
        return pressure[0];
    if (policy && policy.length >= board.length) {
        const candidates = Array.from({ length: board.length }, (_, point) => ({ point, weight: Number(policy[point]) }))
            .filter(p => Number.isFinite(p.weight) && placeStone(board, size, p.point, BLACK, seen).ok)
            .sort((a, b) => b.weight - a.weight);
        if (candidates.length)
            return { kind: 'opening', moves: [candidates[0].point], stones: [], stonesCount: 0,
                description: 'AIの通常囲碁での候補（連続着手は未評価）' };
    }
    return { kind: 'none', moves: [], stones: [], stonesCount: 0, description: '白石を囲える場所を探そう' };
}
