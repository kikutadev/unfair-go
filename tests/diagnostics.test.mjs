import test from 'node:test';
import assert from 'node:assert/strict';
import {captureEvaluation,buildDiagnosticData,formatDiagnosticData,formatMatchRecord} from '../public/diagnostics.mjs';

const makeGame=()=>({
  board:Uint8Array.from(Array(81).fill(0)), replay:[{kind:'start',label:'開始',board:'0'.repeat(81)}],
  diagnosticEvaluations:undefined,mode:'player',turnMode:'burst',perTurn:3,burstMax:3,burstsLeft:2,
  burstsUsed:1,bonus:0,visits:48,handicap:0,enabledPowers:{freeze:false,bomb:false,convert:false,drop:false},
  charges:{freeze:0,bomb:0,convert:0,drop:0},remaining:1,burstActive:false,turnPlayed:false,
  aiTurns:4,consecutivePasses:0,captures:{1:0,2:0},last:-1,
});

test('includes raw invalid network values and original board in a copyable diagnostic',()=>{
 const game=makeGame();game.board[40]=1;
 captureEvaluation(game,[0,0,0,0,642567976779776],false,'評価値が不正');
 game.board[41]=2;
 captureEvaluation(game,[9.31,1.81,-9.31,1.72,1.65],true);
 const data=buildDiagnosticData(game,9,'CPU');
 assert.equal(data.evaluations.length,2);
 assert.equal(data.evaluations[0].values[4],642567976779776);
 assert.equal(data.evaluations[0].board[40],'1');
 assert.equal(data.evaluations[0].board[41],'0');
 assert.equal(data.evaluations[0].valid,false);
 assert.equal(data.evaluations[1].board[41],'2');
 assert.equal(data.engine.model,'KataGo b10c128');
 assert.equal(JSON.parse(formatDiagnosticData(game,9,'CPU')).format,'go-diagnostics-v1');
 assert.equal(data.browserId,undefined);
});

test('keeps diagnostics bounded so a long match does not overfill local storage',()=>{
 const game=makeGame();
 for(let n=0;n<225;n++)captureEvaluation(game,[1,2,3,4,n],true);
 assert.equal(game.diagnosticEvaluations.length,180);
 assert.equal(game.diagnosticEvaluations[0].values[4],45);
 captureEvaluation(game,[0,0,0,0,Infinity],false);
 assert.equal(game.diagnosticEvaluations.at(-1).values[4],'Infinity');
});

test('readable notation retains non-SGF cheat events and captured stones',()=>{
 const game=makeGame();game.replay.push({board:'0'.repeat(81),kind:'burst',label:'3連打 発動！',combo:3});
 game.replay.push({board:'0'.repeat(81),kind:'stone',label:'黒 C5・2子捕獲',point:38,color:1,captured:[29,30]});
 const text=formatMatchRecord(game,9);
 assert.match(text,/限定 3手 × 3回/);
 assert.match(text,/burst: 3連打 発動！/);
 assert.match(text,/stone C5 捕獲2子 \[C6,D6\]:/);
});
