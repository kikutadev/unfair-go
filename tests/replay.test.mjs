import test from 'node:test';
import assert from 'node:assert/strict';
import {addReplayFrame,encodeBoard,decodeBoard,validReplay} from '../public/replay.mjs';

for(const size of [9,13,19]){
 test(`${size}路の局面と反則イベントを損失なく記録できる`,()=>{
  const board=new Uint8Array(size*size);
  board[size+2]=1;board[size*3+2]=2;
  const game={board,replay:[]};
  addReplayFrame(game,'start','対局開始');
  board[size+3]=1;
  addReplayFrame(game,'stone','黒が捕獲',{point:size+3,color:1,captured:[size*3+2]});
  board[size*3+2]=0;
  addReplayFrame(game,'burst','3連打発動',{combo:3});
  assert.equal(game.replay.length,3);
  assert.equal(game.replay[0].board[size+3],'0');
  assert.equal(game.replay[1].board[size+3],'1');
  assert.deepEqual([...decodeBoard(game.replay[2].board)],Array.from(board));
  assert.equal(encodeBoard(decodeBoard(encodeBoard(board))),encodeBoard(board));
  assert.equal(validReplay({size,frames:game.replay}),true);
  assert.deepEqual(game.replay[1].captured,[size*3+2]);
 });
}

test('不正な保存棋譜は再生しない',()=>{
 const good={size:9,frames:[{board:'0'.repeat(81),kind:'start',label:'対局開始'}]};
 assert.equal(validReplay(good),true);
 assert.equal(validReplay({...good,frames:[]}),false);
 assert.equal(validReplay({...good,size:19}),false);
 assert.equal(validReplay({...good,frames:[{...good.frames[0],board:'3'.repeat(81)}]}),false);
 assert.equal(validReplay({...good,frames:[{...good.frames[0],kind:'unknown'}]}),false);
 assert.equal(validReplay({...good,frames:[{...good.frames[0],point:100}]}),false);
 assert.equal(validReplay({...good,frames:Array(1801).fill(good.frames[0])}),false);
});
