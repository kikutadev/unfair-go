import test from 'node:test';
import assert from 'node:assert/strict';
import { BLACK, WHITE, EMPTY, boardKey, adjacent, placeStone, useMagic, scoreArea, suggestDeadGroups, legalCandidates, automaticHandicapLocations } from '../public/rules.mjs';
const S = 5;
const blank = () => new Uint8Array(S * S);

/** Verify grid neighbors respect board edges. */
test('adjacency', () => {
  assert.deepEqual(adjacent(0,S),[1,5]);
  assert.deepEqual(adjacent(4,S),[3,9]);
});

/** Capture a fully-surrounded white group without mutating the original board. */
test('captures',()=>{
  const b=blank(); b[7]=WHITE; [2,6,8].forEach(p=>b[p]=BLACK);
  const r=placeStone(b,S,12,BLACK);
  assert.equal(r.ok,true); assert.equal(r.captured,1); assert.equal(r.board[7],0); assert.equal(b[7],WHITE);
});

/** Suicide and repeated full-board positions are rejected. */
test('suicide and repetition',()=>{
  const b=blank(); [2,6,8,12].forEach(p=>b[p]=WHITE);
  assert.equal(placeStone(b,S,7,BLACK).ok,false);
  const a=blank();
  const move=placeStone(a,S,3,BLACK);
  assert.equal(placeStone(a,S,3,BLACK,new Set([move.key])).ok,false);
});

/** Magic changes real board intersections, with no silent stones inserted. */
test('bomb and convert',()=>{
  const b=blank(); b[12]=WHITE; b[11]=BLACK;
  const c=useMagic(b,S,'convert',12);
  assert.equal(c.ok,true); assert.equal(c.board[12],BLACK);
  const boom=useMagic(b,S,'bomb',12);
  assert.equal(boom.ok,true); assert.equal(boom.board[11],0); assert.equal(boom.board[12],0);
});

test('magic returns the actual normalized board key, even when a drop has no liberties',()=>{
  const board=blank();
  for(const point of [7,11,13,17])board[point]=WHITE;
  const result=useMagic(board,S,'drop',12);
  assert.equal(result.ok,true);
  assert.equal(result.board[12],EMPTY);
  assert.equal(result.key,boardKey(result.board));
  assert.equal(result.key,boardKey(board));
});

/** Bonus points are applied to scoring, while hints exclude occupied locations. */
test('score and hints',()=>{
  const b=blank(); b[0]=BLACK;
  const a=scoreArea(b,S,0,7.5), c=scoreArea(b,S,30,7.5);
  assert.equal(c.black-a.black,30);
  const weights=new Array(26).fill(-100); weights[0]=10; weights[1]=5; weights[5]=4;
  assert.deepEqual(legalCandidates(b,S,BLACK,weights,new Set(),2).map(x=>x.index),[1,5]);
});
/** Automatically place only the missing stones, preserving the player's chosen positions. */
test('automated handicap respects manually placed stones', () => {
  for (const size of [9, 13, 19]) {
    const board = new Uint8Array(size * size);
    const first = automaticHandicapLocations(board, size, 1)[0];
    board[first] = BLACK;
    const next = automaticHandicapLocations(board, size, 8);
    assert.equal(next.length, 8);
    assert.equal(new Set([first, ...next]).size, 9);
    assert.ok(next.every(index => board[index] === 0 && index >= 0 && index < size * size));
  }
});

/** Group capture at a boundary must not wrap to the previous row. */
test('edge capture does not wrap board coordinates', () => {
  const board = blank();
  board[4] = WHITE;
  board[3] = BLACK;
  const move = placeStone(board, S, 9, BLACK);
  assert.equal(move.ok, true);
  assert.equal(move.board[4], EMPTY);
  assert.equal(move.captured, 1);
});

/** Empty territories touching both colors must remain neutral in area scoring. */
test('disputed open territory is neutral', () => {
  const board = blank();
  board[0] = BLACK;
  board[24] = WHITE;
  const score = scoreArea(board, S, 0, 7.5);
  assert.equal(score.black, 1);
  assert.equal(score.white, 8.5);
});

/** Placing additional stones cannot target an occupied intersection. */
test('free stone remains subject to an empty-point rule', () => {
  const board = blank();
  board[5] = WHITE;
  assert.equal(useMagic(board, S, 'drop', 5).ok, false);
  assert.equal(useMagic(board, S, 'drop', 10).board[10], BLACK);
});

test('dead stones excluded from area scoring only after explicit removal', () => {
  const board = new Uint8Array(25);
  // A black stone has one liberty inside a white enclosure. It is not yet
  // captured, but the dead group may be marked after both players pass.
  board[12] = BLACK;
  for (const p of [7, 11, 13, 16, 18, 22]) board[p] = WHITE;
  const before = scoreArea(board, 5);
  const scoredBoard = board.slice();
  scoredBoard[12] = EMPTY;
  const after = scoreArea(scoredBoard, 5);
  assert.equal(before.black, 1);
  assert.equal(after.black, 0);
  assert.ok(after.white > before.white);
  assert.equal(board[12], BLACK);
});

test('ownership suggests captured-in-place groups, never same-color living groups', () => {
  const board = new Uint8Array(25);
  board[12] = BLACK; board[0] = BLACK; board[13] = WHITE;
  const own = new Float32Array(25);
  own[12] = -0.97; own[0] = 0.99; own[13] = -0.93;
  assert.deepEqual(suggestDeadGroups(board,5,own).map(g=>g.stones), [[12]]);
  assert.deepEqual(suggestDeadGroups(board,5,null), []);
  own[12] = Number.NaN;
  assert.deepEqual(suggestDeadGroups(board,5,own), []);
});
