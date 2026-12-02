import test from 'node:test';
import assert from 'node:assert/strict';
import {passToWinEstimate} from '../public/match-result.mjs';
import {BLACK,WHITE,EMPTY,placeStone} from '../public/rules.mjs';
import {readFileSync} from 'node:fs';

const size=9;
const make=(board,overrides={})=>({
  mode:'player',consecutivePasses:1,turnPlayed:false,board,bonus:0,
  seen:new Set(),...overrides,
});

test('white pass and two eyes offer pass to win',()=>{
  const board=new Uint8Array(81).fill(BLACK);
  board[10]=EMPTY;board[70]=EMPTY;
  assert.equal(passToWinEstimate(make(board),size,7.5)?.winner,BLACK);
});

test('black 80 stones with last liberty do not get a false victory prompt',()=>{
  const board=new Uint8Array(81).fill(BLACK);
  board[70]=EMPTY;
  const capture=placeStone(board,size,70,WHITE);
  assert.equal(capture.ok,true);
  assert.equal(capture.captured,80);
  assert.equal(passToWinEstimate(make(board),size,7.5),null);
});

test('win prompt requires white previous pass, unchanged black turn, and player mode',()=>{
  const board=new Uint8Array(81).fill(BLACK);
  board[10]=EMPTY;board[70]=EMPTY;
  assert.equal(passToWinEstimate(make(board,{consecutivePasses:0}),size,7.5),null);
  assert.equal(passToWinEstimate(make(board,{turnPlayed:true}),size,7.5),null);
  assert.equal(passToWinEstimate(make(board,{mode:'scoring'}),size,7.5),null);
});

test('white ahead is not advertised as a black pass victory',()=>{
  const board=new Uint8Array(81).fill(WHITE);
  board[0]=BLACK;
  assert.equal(passToWinEstimate(make(board),size,7.5),null);
});

test('win-labelled button remains the original pass action leading to scoring',()=>{
  const view=readFileSync(new URL('../src/ui-view.mts',import.meta.url),'utf8');
  const game=readFileSync(new URL('../src/game.mts',import.meta.url),'utf8');
  assert.ok(view.includes("winPassScore ? 'パスして勝利' : 'パス'"));
  assert.ok(view.includes("passToWinEstimate(game,SIZE,KOMI)"));
  assert.ok(game.includes("if (game.consecutivePasses >= 2) { beginScoring('ai'); return; }"));
  assert.ok(game.includes("void finishPlayerTurn(true)"));
  assert.equal(game.includes('AIが投了した'),false);
});
