import test from 'node:test';
import assert from 'node:assert/strict';
import {WHITE,BLACK,boardKey,placeStone} from '../public/rules.mjs';
import {chooseWhiteMove} from '../public/white-move.mjs';

const setup=(size,board,engine,isCurrent=()=>true)=>({
  board,size,seen:new Set([boardKey(board)]),visits:48,komi:7.5,engine,isCurrent,
});

test('KataGo is the sole decision maker, including when black can use multiple moves',async()=>{
  for(const size of [9,13,19]){
    const board=new Uint8Array(size*size);const calls=[];
    const engine={call:async req=>{calls.push(req);return {best:size+1,visits:48};}};
    const decision=await chooseWhiteMove(setup(size,board,engine));
    assert.equal(decision.location,size+1);
    assert.ok(decision.move.ok);
    assert.equal(board[size+1],0,'do not mutate the input');
    assert.equal(calls.length,1,'no heuristic evaluation or second selection');
    assert.equal(calls[0].type,'search');
    assert.equal('allowPass' in calls[0],false);
  }
});

test('KataGo may pass; game does not manufacture another move',async()=>{
  const board=new Uint8Array(81);
  const engine={call:async()=>({best:-1,visits:48})};
  const result=await chooseWhiteMove(setup(9,board,engine));
  assert.equal(result.location,-1);
  assert.equal(result.move,null);
});

test('illegal KataGo choice fails explicitly without neural-policy fallback',async()=>{
  const board=new Uint8Array(81);board[40]=WHITE;const calls=[];
  const engine={call:async req=>{calls.push(req);return {best:40,visits:48};}};
  await assert.rejects(()=>chooseWhiteMove(setup(9,board,engine)),/コウ規則に違反|盤面/);
  assert.equal(calls.length,1);
  assert.equal(board[40],WHITE);
});

test('true alternating moves are forwarded; special powers are not invented as history',async()=>{
  const empty=new Uint8Array(81),seen=new Set([boardKey(empty)]);
  const black=placeStone(empty,9,40,BLACK,seen);assert.ok(black.ok);
  const start={kind:'start',label:'開始',board:boardKey(empty)};
  const stone={kind:'stone',label:'黒 E5',board:boardKey(black.board),point:40,color:BLACK};
  const calls=[];
  const engine={call:async req=>{calls.push(req);return {best:41,visits:48};}};
  const input={...setup(9,black.board,engine),replay:[start,stone]};
  await chooseWhiteMove(input);
  assert.deepEqual(calls[0].history,[{point:40,color:BLACK}]);
  calls.length=0;
  await chooseWhiteMove({...input,replay:[start,stone,{kind:'power',label:'反則',board:boardKey(black.board)}]});
  assert.equal(calls[0].history,undefined);
});


test('a post-cheat ko ban is enforced inside KataGo search, never substituted by the UI',async()=>{
  const size=9,prior=new Uint8Array(81);
  // Classic immediate ko: black at F5 takes white E5, white must not take E5 back.
  for(const idx of [39,31,49])prior[idx]=BLACK;
  for(const idx of [40,32,50,42])prior[idx]=WHITE;
  const taken=placeStone(prior,size,41,BLACK);
  assert.ok(taken.ok);
  const seen=new Set([boardKey(prior),taken.key]);
  const calls=[];
  const engine={call:async req=>{
    calls.push(req);
    // KataGo's root exclusion masks E5, so another official candidate wins.
    return {best:27,visits:48};
  }};
  const decision=await chooseWhiteMove({...setup(size,taken.board,engine),seen,
    replay:[{kind:'start',label:'開始',board:boardKey(prior)},
      {kind:'power',label:'反則',board:taken.key}]});
  assert.equal(decision.location,27);
  assert.ok(decision.move.ok);
  assert.equal(calls.length,1);
  assert.equal(calls[0].history,undefined);
  assert.deepEqual(calls[0].forbidden,[40]);
  // A broken/stale engine that ignores the exclusion must still be rejected.
  const broken={call:async()=>({best:40,visits:48})};
  await assert.rejects(()=>chooseWhiteMove({...setup(size,taken.board,broken),seen}),
    /コウ・同形反復/);
  assert.equal(boardKey(taken.board),taken.key);
});


test('KataGo never gets locally forbidden suicide moves, including multi-stone suicide',async()=>{
  for(const size of [9,13,19]){
    const point=4*size+5,center=4*size+4;
    const board=new Uint8Array(size*size);
    // The white stone at center has one liberty at point. Filling it
    // suicides the entire two-stone chain, even though KataGo allows it.
    board[center]=WHITE;
    for(const p of [center-1,center-size,center+size,point-size,point+1,point+size])
      board[p]=BLACK;
    const seen=new Set([boardKey(board)]);
    assert.match(placeStone(board,size,point,WHITE,seen).error,/自殺手/);
    const legal=placeStone(board,size,0,WHITE,seen);
    assert.ok(legal.ok);
    const calls=[];
    const engine={call:async req=>{calls.push(req);return {best:0,visits:48};}};
    const result=await chooseWhiteMove({...setup(size,board,engine),seen});
    assert.equal(result.location,0);
    assert.equal(calls.length,1);
    assert.ok(calls[0].forbidden.includes(point),size+'-line multi-stone suicide');
    assert.ok(!calls[0].forbidden.includes(0),size+'-line legal root not excluded');
    const broken={call:async()=>({best:point,visits:48})};
    await assert.rejects(()=>chooseWhiteMove({...setup(size,board,broken),seen}),/自殺手/);
    // A lone stone with no liberties is prohibited too.
    const single=new Uint8Array(size*size),isolated=center;
    for(const p of [isolated-1,isolated+1,isolated-size,isolated+size])single[p]=BLACK;
    const singleCalls=[];
    await chooseWhiteMove({...setup(size,single,{call:async req=>{
      singleCalls.push(req);return {best:0,visits:24};}})});
    assert.ok(singleCalls[0].forbidden.includes(isolated),size+'-line single suicide');
  }
});

test('locally forbidden root points are exactly the game rules, including captures and prior ko',async()=>{
  // Deterministic samples mix ordinary play with nonalternating (cheat) boards.
  // Compare full point sets, not only one expected point for one position.
  for(const size of [9,13,19]){
    let seed=0x1fed0521;
    const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed;};
    const board=new Uint8Array(size*size);
    const seen=new Set([boardKey(board)]);
    for(let step=0;step<60;step++){
      const color=step%4===0?WHITE:BLACK;
      let selected=null;
      for(let tries=0;tries<30;tries++){
        const index=random()%(size*size);
        const placed=placeStone(board,size,index,color,seen);
        if(placed.ok){selected=placed;break;}
      }
      if(selected){board.set(selected.board);seen.add(selected.key);}
      if(step%9!==0)continue;
      const forbidden=[];
      for(let point=0;point<size*size;point++){
        if(board[point]===0&&!placeStone(board,size,point,WHITE,seen).ok)forbidden.push(point);
      }
      const anyLegal=Array.from(board.keys()).find(point=>board[point]===0&&!forbidden.includes(point));
      const engine={call:async req=>{
        assert.deepEqual(req.forbidden,forbidden);
        return {best:anyLegal??-1,visits:24};
      }};
      const chosen=await chooseWhiteMove({...setup(size,board,engine),seen});
      assert.equal(chosen.location,anyLegal??-1);
    }
  }
});

test('stale worker response cannot change the board',async()=>{
  const board=new Uint8Array(81);
  const engine={call:async()=>({best:40,visits:48})};
  assert.equal(await chooseWhiteMove(setup(9,board,engine,()=>false)),null);
  assert.equal(board[40],0);
});
