import test from 'node:test';
import assert from 'node:assert/strict';
import {BLACK,WHITE,placeStone,boardKey} from '../public/rules.mjs';
import {planBlackTurn,immediateBlackCaptureThreats,suggestImmediateBlackRescue} from '../public/tactics.mjs';

test('three uninterrupted black moves can capture a group with three liberties',()=>{
 const size=9,board=new Uint8Array(size*size);
 const center=40;board[center]=WHITE;board[31]=BLACK;
 const plan=planBlackTurn(board,size,3,new Set([boardKey(board)]));
 assert.equal(plan.kind,'capture');
 assert.equal(plan.stonesCount,1);
 assert.equal(plan.moves.length,3);
 let current=board;
 for(const index of plan.moves){
  const move=placeStone(current,size,index,BLACK);
  assert.equal(move.ok,true);
  current=move.board;
 }
 assert.equal(current[center],0);
});

test('insufficient moves never promise a capture and can recommend constricting liberties',()=>{
 const size=9,board=new Uint8Array(size*size);
 board[40]=WHITE;board[31]=BLACK;
 const plan=planBlackTurn(board,size,2);
 assert.notEqual(plan.kind,'capture');
 assert.equal(plan.kind,'pressure');
 assert.match(plan.description,/未確定/);
});

test('repeated board states or prohibited suicide are never recommended',()=>{
 const size=9,board=new Uint8Array(size*size);
 for(const pt of [31,39,41])board[pt]=BLACK;
 board[40]=WHITE;
 const result=placeStone(board,size,49,BLACK);
 assert.equal(result.ok,true);
 const p=planBlackTurn(board,size,2,new Set([result.key]));
 assert.notDeepEqual(p.moves,[49]);
});

test('ordinary model policy is explicitly labeled as a single-move fallback',()=>{
 const b=new Uint8Array(81),policy=new Array(82).fill(-1);
 policy[0]=3;
 const p=planBlackTurn(b,9,5,new Set(),policy);
 assert.equal(p.kind,'opening');
 assert.deepEqual(p.moves,[0]);
 assert.match(p.description,/連続着手は未評価/);
});
test('three moves surround a single white stone with four liberties without mislabeling a capture',()=>{
 const b=new Uint8Array(81);
 b[40]=WHITE;
 const plan=planBlackTurn(b,9,3,new Set([boardKey(b)]));
 assert.equal(plan.kind,'pressure');
 assert.equal(plan.moves.length,3);
 assert.equal(new Set(plan.moves).size,3);
 assert.match(plan.description,/3手で包囲/);
 assert.match(plan.description,/捕獲は未確定/);
 let next=b;
 for(const point of plan.moves){
  const move=placeStone(next,9,point,BLACK);
  assert.equal(move.ok,true);
  next=move.board;
 }
 assert.equal(next[40],WHITE);
});


test('safety warning proves that the next white move can take a black group',()=>{
 const size=9,board=new Uint8Array(81);
 // Black stone D5, surrounded by white on three sides; E5 is its sole liberty.
 const black=39,liberty=40;
 board[black]=BLACK;
 for(const p of [30,38,48])board[p]=WHITE;
 const seen=new Set([boardKey(board)]);
 const threat=immediateBlackCaptureThreats(board,size,seen);
 assert.equal(threat.length,1);
 assert.deepEqual(threat[0].stones,[black]);
 assert.equal(threat[0].point,liberty);
 assert.equal(threat[0].captured,1);
 const defense=placeStone(board,size,liberty,BLACK,seen);
 assert.ok(defense.ok);
 assert.deepEqual(immediateBlackCaptureThreats(defense.board,size,new Set([...seen,defense.key])),[]);
});

test('safety warning does not flag groups with two or more liberties',()=>{
 const board=new Uint8Array(81);board[40]=BLACK;
 assert.deepEqual(immediateBlackCaptureThreats(board,9),[]);
 board[31]=WHITE;board[39]=WHITE;
 assert.deepEqual(immediateBlackCaptureThreats(board,9),[]);
});


test('rescue suggestion prevents immediate capture without promising group life',()=>{
 const board=new Uint8Array(81);
 board[39]=BLACK;
 for(const point of [30,38,48])board[point]=WHITE;
 const history=new Set([boardKey(board)]);
 const rescue=suggestImmediateBlackRescue(board,9,history);
 assert.ok(rescue);
 assert.equal(rescue.savedStones,1);
 const placed=placeStone(board,9,rescue.point,BLACK,history);
 assert.equal(placed.ok,true);
 assert.ok(!immediateBlackCaptureThreats(placed.board,9,new Set([...history,placed.key]))
  .some(group=>group.stones.includes(39)));
});

test('rescue suggestions are omitted when no immediate danger exists',()=>{
 const board=new Uint8Array(81);board[40]=BLACK;
 assert.equal(suggestImmediateBlackRescue(board,9),null);
});

test('reuse the warning already computed for rescue without changing the recommended move',()=>{
 const board=new Uint8Array(81);board[39]=BLACK;
 for(const point of [30,38,48])board[point]=WHITE;
 const history=new Set([boardKey(board)]);
 const threats=immediateBlackCaptureThreats(board,9,history);
 assert.equal(threats.length,1);
 assert.deepEqual(suggestImmediateBlackRescue(board,9,history,threats),
   suggestImmediateBlackRescue(board,9,history));
});
