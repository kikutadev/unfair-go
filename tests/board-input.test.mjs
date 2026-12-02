import test from 'node:test';
import assert from 'node:assert/strict';
import {moveBoardCursor} from '../public/board-input.mjs';

test('first arrow starts in the center and moves exactly one intersection',()=>{
  assert.equal(moveBoardCursor(-1,9,'ArrowRight'),41);
  assert.equal(moveBoardCursor(-1,9,'ArrowUp'),31);
  assert.equal(moveBoardCursor(-1,13,'ArrowLeft'),83);
  assert.equal(moveBoardCursor(-1,19,'ArrowDown'),199);
});

test('movement never crosses the board edges or wraps to the next line',()=>{
  assert.equal(moveBoardCursor(0,9,'ArrowUp'),0);
  assert.equal(moveBoardCursor(0,9,'ArrowLeft'),0);
  assert.equal(moveBoardCursor(8,9,'ArrowRight'),8);
  assert.equal(moveBoardCursor(8,9,'ArrowDown'),17);
  assert.equal(moveBoardCursor(80,9,'ArrowDown'),80);
  assert.equal(moveBoardCursor(80,9,'ArrowRight'),80);
  assert.equal(moveBoardCursor(9,9,'ArrowLeft'),9);
  assert.equal(moveBoardCursor(81,9,'ArrowRight'),41);
});

test('non-arrow keyboard events do not change the position',()=>{
  assert.equal(moveBoardCursor(39,9,'Enter'),39);
  assert.equal(moveBoardCursor(39,9,' '),39);
});
