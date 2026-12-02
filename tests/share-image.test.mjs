import test from 'node:test';
import assert from 'node:assert/strict';
import {strengthLabel,shareText,drawShareCard,makeSharePng} from '../public/share-image.mjs';

const finished=(size=9)=>({
  result:{won:true,black:59,white:8.5,provisional:false},
  board:Uint8Array.from({length:size*size},(_,i)=>i===0?1:i===size*size-1?2:0),
  handicap:0,bonus:0,visits:48,turnMode:'burst',perTurn:3,
  burstMax:3,burstsUsed:2,aiTurns:11,
  enabledPowers:{freeze:false,bomb:false,convert:false,drop:false},
  charges:{freeze:0,bomb:0,convert:0,drop:0},
});

test('strength names keep the three existing budgets',()=>{
  assert.deepEqual([24,48,96].map(strengthLabel),['普通','強い','最強']);
});

test('shared text starts with the hashtag and omits settings and numeric scores',()=>{
  const text=shareText(finished(),'https://example.com/game');
  assert.equal(text,'#反則囲碁。\n勝利！\nhttps://example.com/game');
  for(const forbidden of ['探索上限','先置き','59.0','8.5','9路'])assert.ok(!text.includes(forbidden));
  assert.match(shareText({result:{...finished().result,won:false}},'url'),/敗北。/);
  assert.match(shareText({result:{...finished().result,provisional:true}},'url'),/参考採点/);
});

test('PNG draws final board stones and score for 9/13/19 lines',()=>{
  for(const size of [9,13,19]){
    const messages=[];
    const arcs=[];
    const stoneGradients=[];
    const ctx={
      beginPath(){},moveTo(){},lineTo(){},stroke(){},arc(...args){arcs.push(args);},fill(){},fillRect(){},save(){},restore(){},
      createRadialGradient(){
        const stops=[];stoneGradients.push(stops);
        return {addColorStop(offset,color){stops.push([offset,color]);}};
      },
      fillText(text){messages.push(text);},
    };
    const canvas={getContext:()=>ctx,toDataURL:()=>`data:image/png;base64,${btoa('test')}`};
    const game=finished(size);
    drawShareCard(canvas,game,size);
    assert.equal(canvas.width,1080);assert.equal(canvas.height,1540);
    assert.ok(messages.includes('黒 59.0目 / 白 8.5目'));
    assert.ok(messages.includes('あなたの勝ち。'));
    assert.ok(messages.includes('反則囲碁'));
    assert.ok(messages.includes('。'));
    const shareStep=(814-100)/(size-1);
    assert.ok(arcs.slice(-2).every(args=>Math.abs(args[2]-shareStep*.47)<.000001),
      'shared PNG stones leave a narrow gap');
    assert.deepEqual(stoneGradients[0],[ [0,'#373839'],[.42,'#292b2c'],[.76,'#202326'],[1,'#141719'] ]);
    assert.deepEqual(stoneGradients[1],[ [0,'#fffbf1'],[.42,'#f3eee2'],[.76,'#e8e1d4'],[1,'#d4cbbd'] ]);
    assert.ok(!messages.some(text=>text.includes('#')), 'image title must never have a hashtag');
    assert.ok(messages.some(text=>text.includes('人類の戦い方')));
    assert.ok(messages.includes(size+'路'));
    assert.ok(messages.includes('先置き 0子'));
    assert.ok(messages.includes('3連打 2/3回使用'));
    assert.ok(messages.includes('AI 強い'));
    assert.ok(!messages.some(text=>/画像保存|画像コピー|タイトルへ戻る|再戦|共有/.test(text)),
      'PNG must not include UI controls');
    const previous=globalThis.document;
    globalThis.document={createElement:()=>canvas};
    try{
      const blob=makeSharePng(game,size);
      assert.equal(blob.type,'image/png');
      assert.equal(blob.size,4);
    }finally{globalThis.document=previous;}
  }
});
