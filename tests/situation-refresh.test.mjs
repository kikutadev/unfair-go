import test from 'node:test';
import assert from 'node:assert/strict';
import {createMatch} from '../public/match-state.mjs';
import {SituationRefresher} from '../public/situation-refresh.mjs';
import {boardKey} from '../public/rules.mjs';

const settings={handicap:0,perTurn:3,turnMode:'burst',burstMax:3,bonus:0,visits:48,
  enabledPowers:{freeze:false,bomb:false,convert:false,drop:false}};
const makeGame=(generation=1)=>{
  const game=createMatch(9,settings,generation);
  game.mode='player';
  return game;
};
const response=(opts={})=>({value:[0,0,0,0,0],ownership:[],policy:[],...opts});
const deferred=()=>{
  let resolve,reject;
  const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});
  return {promise,resolve,reject};
};
const fixture=(game=makeGame())=>{
  const state={game,size:9,ready:true};
  const pending=[];let renders=0,saves=0,errors=0;
  const coordinator=new SituationRefresher({
    context:()=>state,
    engine:{call:req=>{const next=deferred();pending.push({req,...next});return next.promise;}},
    render:()=>renders++,
    save:()=>saves++,
    error:()=>errors++,
  },7.5);
  return {state,pending,coordinator,stats:()=>({renders,saves,errors})};
};

test('position evaluation updates raw values and only a requested snapshot',async()=>{
  const f=fixture();
  const request=f.coordinator.refresh(true);
  assert.deepEqual(f.pending[0].req,{type:'eval',board:Array(81).fill(0),color:1,komi:7.5,includeOwnership:false});
  f.pending[0].resolve(response());
  await request;
  assert.equal(f.state.game.situation.key,boardKey(f.state.game.board));
  assert.strictEqual(f.state.game.displaySituation,f.state.game.situation);
  assert.deepEqual(f.stats(),{renders:1,saves:1,errors:0});
  assert.equal(f.state.game.diagnosticEvaluations.length,1);
  // A cached evaluation is immediately displayed without a duplicate worker request.
  await f.coordinator.refresh();
  assert.equal(f.pending.length,1);
});

test('changed board is queued and stale response cannot overwrite the next position',async()=>{
  const f=fixture();
  const first=f.coordinator.refresh();
  f.state.game.board[0]=1;
  const queued=f.coordinator.refresh();
  await queued;
  f.pending[0].resolve(response());
  await first;
  assert.equal(f.pending.length,2,'queued refresh restarts with the latest board');
  assert.equal(f.pending[1].req.board[0],1);
  assert.equal(f.state.game.situation,null,'old board must not accept evaluation');
  f.pending[1].resolve(response());
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(f.state.game.situation.key,boardKey(f.state.game.board));
  assert.equal(f.stats().saves,1,'only current board must be saved');
});

test('a newer match discards old generation inference, even when its board matches',async()=>{
  const f=fixture();
  const old=f.coordinator.refresh();
  const original=f.state.game;
  f.state.game=makeGame(2);
  f.pending[0].resolve(response());
  await old;
  assert.equal(original.situation,null);
  assert.equal(f.state.game.situation,null);
  assert.deepEqual(f.stats(),{renders:0,saves:0,errors:0});
});

test('ownership request rejects a reply without matching ownership and retains diagnostics',async()=>{
  const f=fixture();
  f.state.game.ownershipView=true;
  const pending=f.coordinator.refresh(true);
  assert.equal(f.pending[0].req.includeOwnership,true);
  f.pending[0].resolve(response());
  await pending;
  assert.deepEqual(f.stats(),{renders:1,saves:1,errors:1});
  assert.equal(f.state.game.situation,null);
  assert.equal(f.state.game.diagnosticEvaluations[0].valid,false);
  f.state.game.turnPlayed=true;
  const retry=f.coordinator.refresh();
  f.pending[1].resolve(response({ownership:Array(81).fill(0)}));
  await retry;
  assert.equal(f.state.game.situation.ownership.length,81);
  assert.equal(f.state.game.displaySituation,null,'subsequent mid-turn updates do not force a snapshot');
});

test('canceled worker requests are ignored without overwriting an existing snapshot',async()=>{
  const f=fixture();
  const retained={key:'previous',value:[0,0,0,0,0],ownership:[],policy:[]};
  f.state.game.displaySituation=retained;
  const req=f.coordinator.refresh();
  f.pending[0].reject(new Error('解析を取り消しました'));
  await req;
  assert.strictEqual(f.state.game.displaySituation,retained);
  assert.deepEqual(f.stats(),{renders:0,saves:0,errors:0});
});
