import test from 'node:test';
import assert from 'node:assert/strict';
import {resultQuip} from '../public/result-quip.mjs';
import {POWER_USES} from '../public/match-state.mjs';

const base=(changes={})=>({
  result:{won:true,provisional:false},
  turnMode:'burst',perTurn:3,handicap:0,bonus:0,burstsUsed:0,aiTurns:5,
  enabledPowers:{freeze:false,bomb:false,convert:false,drop:false},
  charges:{freeze:0,bomb:0,convert:0,drop:0},
  replay:[{kind:'start',label:'対局開始'}],
  ...changes,
});
const withPower=type=>base({
  enabledPowers:{...base().enabledPowers,[type]:true},
  charges:{...POWER_USES,[type]:POWER_USES[type]-1},
});

test('actual no-cheat victory is special, even when extra powers were enabled but unused',()=>{
  const clean=resultQuip(base());
  assert.equal(clean.cleanWin,true);
  assert.match(clean.line,/正攻法/);
  assert.equal(resultQuip(base({enabledPowers:{freeze:true,bomb:false,convert:false,drop:false},charges:{...POWER_USES}})).cleanWin,true);
});

test('all actual cheating disqualifies a no-cheat victory',()=>{
  for(const game of [
    base({burstsUsed:1}),
    base({handicap:1}),
    base({bonus:10}),
    withPower('freeze'),withPower('bomb'),withPower('convert'),withPower('drop'),
    base({turnMode:'unlimited',perTurn:3,replay:[
      {kind:'start',label:'対局開始'},
      {kind:'stone',color:1},
      {kind:'stone',color:1},
      {kind:'stone',color:2},
    ]}),
    base({turnMode:'unlimited',perTurn:3,replay:undefined}),
  ]){
    assert.equal(resultQuip(game).cleanWin,false,JSON.stringify(game));
  }
});

test('unlimited turns with only one black move per turn are still clean',()=>{
  const game=base({turnMode:'unlimited',perTurn:3,replay:[
    {kind:'start',label:'対局開始'},
    {kind:'stone',color:1},
    {kind:'stone',color:2},
    {kind:'stone',color:1},
    {kind:'pass',label:'AIがパス'},
  ]});
  assert.equal(resultQuip(game).cleanWin,true);
});

test('winning quotes reflect the action, including burst and special powers',()=>{
  assert.match(resultQuip(base({burstsUsed:1,replay:[{kind:'combo',combo:3,label:'3連打 完遂'}]})).line,/3手打った/);
  assert.doesNotMatch(resultQuip(base({burstsUsed:1})).line,/3手打った/);
  assert.match(resultQuip(withPower('bomb')).line,/盤面ごと/);
  assert.match(resultQuip(withPower('freeze')).line,/考える時間/);
  assert.match(resultQuip(withPower('convert')).line,/味方/);
  assert.match(resultQuip(withPower('drop')).line,/増やそう/);
  assert.match(resultQuip(base({handicap:1})).line,/始まる前/);
  assert.match(resultQuip(base({bonus:10})).line,/盤上だけ/);
});

test('losses and provisional scores never get a victory quote',()=>{
  for(const game of [
    base({result:{won:false},burstsUsed:2}),
    base({result:{won:false},burstsUsed:0}),
    base({result:{won:true,provisional:true},burstsUsed:2}),
  ]){
    const quip=resultQuip(game);
    assert.equal(quip.cleanWin,false);
    assert.doesNotMatch(quip.line,/これが、人類|正攻法で勝った/);
  }
});

test('one result remains the same when reopened',()=>{
  const game=base({burstsUsed:2,aiTurns:11});
  assert.deepEqual(resultQuip(game),resultQuip(game));
});
