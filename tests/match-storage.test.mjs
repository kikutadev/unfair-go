import test from 'node:test';
import assert from 'node:assert/strict';
import {BLACK,boardKey} from '../public/rules.mjs';
import {makeSavedMatch,readSavedMatch} from '../public/match-storage.mjs';

const game = (mode='player') => {
  const board = new Uint8Array(81);
  board[40] = BLACK;
  return {
    board, seen:new Set([boardKey(board)]), mode,
    handicap:0, setupPlaced:0, perTurn:3, turnMode:'burst', remaining:2,
    turnAllowance:3, burstMax:3, burstsLeft:2, burstsUsed:1,burstActive:true,
    opportunity:null, bonus:0,visits:48,aiTurns:0,consecutivePasses:0,
    captures:{1:0,2:0},deadStones:new Set([40]),scoringNext:null,
    scoringSuggested:new Set([40]),scoringEvaluation:'ready',
    enabledPowers:{freeze:false,bomb:false,convert:false,drop:false},
    charges:{freeze:0,bomb:0,convert:0,drop:0},
    frozen:0,selectedPower:null,hints:[{index:41}],turnPlayed:true,
    situation:{key:'x',value:[0,0,0,0,0],ownership:[],policy:[]},
    displaySituation:null,tactic:null,ownershipView:false,last:40,preview:-1,
    busy:false,generation:8,safetyThreats:[],
    ...(mode==='done'?{result:{black:65,white:23.5,winner:BLACK,won:true}}:{}),
  };
};

test('saved match preserves board/history, remaining burst, powers and result but omits caches',()=>{
  for(const mode of ['player','ai','scoring','done']){
    const original=game(mode);
    const snapshot=makeSavedMatch(original,9,true);
    assert.equal(snapshot.game.situation,undefined);
    assert.equal(snapshot.game.hints,undefined);
    assert.deepEqual(snapshot.game.board.length,81);
    const loaded=readSavedMatch(JSON.parse(JSON.stringify(snapshot)));
    assert.equal(loaded?.size,9);
    assert.equal(loaded?.hint,true);
    assert.equal(loaded?.saved.mode,mode);
    assert.equal(loaded?.saved.remaining,2);
    assert.equal(loaded?.saved.burstsLeft,2);
    assert.equal(loaded?.saved.board[40],BLACK);
    assert.deepEqual(loaded?.saved.deadStones,[40]);
    if(mode==='done')assert.equal(loaded.saved.result.won,true);
  }
  assert.equal(makeSavedMatch({...game(),mode:'tutorial'},9,false),null);
  assert.equal(makeSavedMatch({...game(),mode:'setup'},9,false),null);
});

test('untrusted JSON cannot restore invalid boards or incomplete endgame records',()=>{
  const valid=makeSavedMatch(game(),9,false);
  const bad=changes=>readSavedMatch({...valid,...changes});
  assert.equal(readSavedMatch(null),null);
  assert.equal(bad({version:999}),null);
  assert.equal(bad({size:19}),null);
  assert.equal(bad({game:{...valid.game,board:Array(81).fill(3)}}),null);
  assert.equal(bad({game:{...valid.game,seen:['bad-board-key']}}),null);
  assert.equal(bad({game:{...valid.game,mode:'done'}}),null);
  assert.equal(bad({game:{...valid.game,visits:999}}),null);
  assert.equal(bad({game:{...valid.game,turnMode:'fakemode'}}),null);
});
