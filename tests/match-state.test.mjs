import test from 'node:test';
import assert from 'node:assert/strict';
import {beginBlackTurn,createMatch,powerUsage,POWER_USES} from '../public/match-state.mjs';
import {applyAutomaticScoring,reviewScore,winRecord} from '../public/match-result.mjs';
import {BLACK,WHITE} from '../public/rules.mjs';

const settings={
  handicap:0,perTurn:3,turnMode:'burst',burstMax:3,bonus:0,visits:48,
  enabledPowers:{freeze:false,bomb:false,convert:false,drop:false},
};

test('new match has independent board, sets, enabled powers and correct burst limits',()=>{
  const a=createMatch(9,settings,1);
  const b=createMatch(9,settings,2);
  assert.deepEqual([a.board.length,a.remaining,a.turnAllowance,a.burstsLeft,a.visits,a.generation],[81,1,1,3,48,1]);
  assert.equal(a.mode,'setup');
  assert.deepEqual(a.charges,{freeze:0,bomb:0,convert:0,drop:0});
  a.board[40]=BLACK;
  a.seen.add('changed');
  a.enabledPowers.freeze=true;
  assert.equal(b.board[40],0);
  assert.equal(b.seen.size,0);
  assert.equal(settings.enabledPowers.freeze,false);
  assert.equal(b.generation,2);
});

test('configurable charges and unlimited mode never share mutable state',()=>{
  const game=createMatch(13,{
    ...settings,turnMode:'unlimited',perTurn:5,burstMax:3,
    enabledPowers:{freeze:true,bomb:true,convert:true,drop:true},
  },15);
  assert.equal(game.board.length,169);
  assert.equal(game.remaining,5);
  assert.equal(game.burstMax,0);
  assert.equal(game.burstsLeft,0);
  assert.deepEqual(game.charges,POWER_USES);
  game.remaining=0;game.burstActive=true;game.turnPlayed=true;
  beginBlackTurn(game);
  assert.deepEqual([game.mode,game.remaining,game.turnAllowance,game.burstActive,game.turnPlayed],
    ['player',5,5,false,false]);
  const burst=createMatch(9,settings,16);
  burst.remaining=0;burst.burstActive=true;burst.turnPlayed=true;
  beginBlackTurn(burst);
  assert.deepEqual([burst.remaining,burst.turnAllowance,burst.burstActive,burst.turnPlayed],
    [1,1,false,false]);
});

test('used powers count actual consumption, not merely enabled toggles',()=>{
  const game=createMatch(9,{
    ...settings,enabledPowers:{freeze:true,bomb:true,convert:false,drop:true},
  },1);
  assert.deepEqual(powerUsage(game),{freeze:0,bomb:0,convert:0,drop:0});
  game.charges.freeze=0;
  game.charges.bomb=0;
  game.charges.drop=1;
  assert.deepEqual(powerUsage(game),{freeze:1,bomb:1,convert:0,drop:2});
  game.charges.drop=999;
  assert.equal(powerUsage(game).drop,0);
});

test('reviewScore never mutates board or selected dead stones',()=>{
  const game=createMatch(9,settings,1);
  game.board[0]=BLACK;game.board[40]=WHITE;
  game.deadStones=new Set([40]);
  game.scoringSuggested=new Set([40]);
  game.scoringEvaluation='ready';
  const reviewed=reviewScore(game,9,7.5);
  assert.equal(game.board[40],WHITE);
  assert.equal(reviewed.board[40],0);
  assert.equal(game.deadStones.has(40),true);
  assert.equal(reviewed.result.won,true);
  assert.equal(reviewed.result.provisional,false);
  assert.equal(reviewed.result.manualDead,true);
  assert.equal(reviewed.result.deadCount,1);
  assert.equal(reviewed.result.endReason,'passes');
  game.scoringSuggested.clear();
  const disputed=reviewScore(game,9,7.5);
  assert.equal(disputed.result.provisional,true);
  assert.equal(disputed.result.won,true);
  game.scoringSuggested=new Set([40]);
  game.deadStones.clear();
  assert.equal(reviewScore(game,9,7.5).result.provisional,true,
    'reinstating an AI-excluded stone is also a manual correction');
  game.deadStones=new Set([40]);
  game.scoringEvaluation='failed';
  assert.equal(reviewScore(game,9,7.5).result.provisional,true,
    'failed automatic scoring cannot create an official win');
  game.deadStones.clear();
  assert.equal(reviewScore(game,9,7.5).result.provisional,true,
    'failed automatic scoring with no removed stones remains provisional');
});

test('AI ownership automatically marks high-confidence dead groups for the default score',()=>{
  const game=createMatch(9,settings,1);
  game.board[40]=WHITE;
  const ownership=Array(81).fill(0);
  ownership[40]=.99;
  applyAutomaticScoring(game,9,ownership);
  assert.equal(game.scoringEvaluation,'ready');
  assert.deepEqual([...game.scoringSuggested],[40]);
  assert.deepEqual([...game.deadStones],[40]);
  const result=reviewScore(game,9,7.5);
  assert.equal(result.board[40],0);
  assert.equal(result.result.provisional,false);
  game.deadStones.clear();
  assert.equal(reviewScore(game,9,7.5).result.provisional,true,
    'restoring an AI-removed stone is a manual correction');
  assert.throws(()=>applyAutomaticScoring(game,9,ownership.slice(0,80)),/推定/);
  assert.throws(()=>applyAutomaticScoring(game,9,Array(81).fill(Number.NaN)),/推定/);
});

test('win record preserves schema and unfairness formula, independent of local storage',()=>{
  const game=createMatch(9,{
    ...settings,handicap:1,bonus:10,
    enabledPowers:{freeze:true,bomb:true,convert:true,drop:true},
  },1);
  game.burstsUsed=2;
  game.charges.freeze=0;
  game.charges.bomb=0;
  game.charges.convert=1;
  game.charges.drop=1;
  const result={black:65,white:23.5,winner:BLACK,won:true,manualDead:true,deadCount:1};
  const record=winRecord(game,9,result,'2026-10-27T00:00:00.000Z');
  assert.deepEqual(record,{
    rulesVersion:'pass-review-v2',date:'2026-10-27T00:00:00.000Z',
    manualDead:true,deadCount:1,size:9,handicap:1,multi:3,turnMode:'burst',
    burstMax:3,burstsUsed:2,bonus:10,visits:48,
    powersUsed:{freeze:1,bomb:1,convert:1,drop:2},
    unfairIndex:1 + 2 * 2 * 2 + 1 + 5 + 4 + 3 + 2*2,
    diff:41.5,
  });
  const unlimited=createMatch(9,{...settings,perTurn:5,turnMode:'unlimited'},2);
  const unlimitedRecord=winRecord(unlimited,9,result,'date');
  assert.equal(unlimitedRecord.unfairIndex,32);
});
