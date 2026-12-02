import test from 'node:test';
import assert from 'node:assert/strict';
import {ordinaryHistory} from '../public/engine-history.mjs';
import {BLACK,WHITE,placeStone} from '../public/rules.mjs';

function fixture() {
 const empty=new Uint8Array(81);
 const black=placeStone(empty,9,40,BLACK);
 assert(black.ok);
 const white=placeStone(black.board,9,31,WHITE);
 assert(white.ok);
 return {empty,black,white,frames:[
   {kind:'start',label:'対局開始',board:Array.from(empty).join('')},
   {kind:'stone',label:'黒 E5',point:40,color:BLACK,board:Array.from(black.board).join('')},
   {kind:'stone',label:'白 E6',point:31,color:WHITE,board:Array.from(white.board).join('')},
 ]};
}
test('real alternating history is given to official Search with unchanged board',()=>{
 const f=fixture();
 assert.deepEqual(ordinaryHistory(f.frames,9,f.white.board),[
   {point:40,color:BLACK},{point:31,color:WHITE},
 ]);
});
test('special powers and bursts are not disguised as ordinary Go moves',()=>{
 const f=fixture();
 for (const kind of ['burst','power','freeze','combo']) {
   assert.equal(ordinaryHistory([...f.frames,{kind,board:Array.from(f.white.board).join(''),label:'反則'}],9,f.white.board),undefined);
 }
});
test('historical snapshots that differ from the actual board fail closed',()=>{
 const f=fixture();
 assert.equal(ordinaryHistory(f.frames,9,f.black.board),undefined);
 assert.equal(ordinaryHistory([{...f.frames[0],board:'1'.repeat(81)},...f.frames.slice(1)],9,f.white.board),undefined);
 assert.equal(ordinaryHistory([...f.frames,{...f.frames[2],point:40}],9,f.white.board),undefined);
});
