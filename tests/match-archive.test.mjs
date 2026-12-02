import test from 'node:test';
import assert from 'node:assert/strict';
import {packReplay,unpackReplay,toArchivedReplay} from '../public/match-archive.mjs';
import {validReplay} from '../public/replay.mjs';

test('compact replay preserves stone placements, passes and arbitrary cheat edits', () => {
  const frames = [
    {kind:'start',label:'対局開始',board:'0'.repeat(81)},
    {kind:'stone',label:'黒A1',board:'1'+'0'.repeat(80),point:0,color:1},
    {kind:'stone',label:'白B1',board:'12'+'0'.repeat(79),point:1,color:2},
    {kind:'power',label:'爆弾',board:'00'+'0'.repeat(79),point:1,power:'bomb',captured:[0,1]},
    {kind:'burst',label:'連打',board:'0'.repeat(81),combo:3},
    {kind:'pass',label:'パス',board:'0'.repeat(81)},
    {kind:'result',label:'黒の勝利',board:'0'.repeat(81)},
  ];
  const packed = packReplay(frames,9);
  assert.equal(packed[0][2],'');
  assert.equal(packed[1][2],'001');
  assert.equal(packed[2][2],'012');
  assert.equal(packed[3][2],'000010');
  assert.equal(packed[4][2],'');
  assert.deepEqual(unpackReplay(packed,9),frames);
  assert.ok(JSON.stringify(packed).length < JSON.stringify(frames).length);
  assert.equal(validReplay({size:9,frames:unpackReplay(packed,9)}),true);
});

test('19x19 coordinate is encoded in two base36 digits',()=>{
  const board=Array(361).fill('0');
  board[360]='1';
  const frames=[{kind:'start',label:'start',board:'0'.repeat(361)},
    {kind:'stone',label:'last',board:board.join(''),point:360,color:1}];
  const packed=packReplay(frames,19);
  assert.equal(packed[1][2],'a01');
  assert.deepEqual(unpackReplay(packed,19),frames);
  assert.throws(()=>unpackReplay([['stone','corrupt','zz1']],9));
});
test('archived match reuses the replay player format without changing stored frames',()=>{
  const original=[{kind:'start',label:'開始',board:'0'.repeat(81)},
    {kind:'stone',label:'黒A1',board:'1'+'0'.repeat(80),point:0,color:1},
    {kind:'result',label:'勝利',board:'1'+'0'.repeat(80)}];
  const packed=packReplay(original,9);
  const match={version:1,id:'existing',endedAt:'2026-11-09T07:00:00.000Z',size:9,visits:48,
    handicap:0,perTurn:3,turnMode:'burst',burstsUsed:1,bonus:0,enabledPowers:{},
    aiTurns:3,durationSeconds:120,result:{won:true,provisional:false,black:45,white:23.5},
    frames:packed};
  const stored=JSON.stringify(match);
  assert.deepEqual(toArchivedReplay(match),{size:9,frames:original,result:match.result});
  assert.equal(JSON.stringify(match),stored,'history rendering must not mutate saved archives');
  assert.equal(toArchivedReplay({...match,frames:[['stone','broken','zz1']]}),null);
});
