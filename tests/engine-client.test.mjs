import test from 'node:test';
import assert from 'node:assert/strict';
import {EngineClient} from '../public/engine-client.mjs';

class FakeWorker {
  onmessage=null;onerror=null;terminated=false;posts=[];
  postMessage(message){this.posts.push(message);}
  terminate(){this.terminated=true;}
  reply(data){this.onmessage?.({data});}
  fail(){this.onerror?.({message:'worker failed'});}
}

test('worker requests retain IDs, restart cancels outstanding replies and ignores stale worker events',async()=>{
  const workers=[];const client=new EngineClient(()=>{
    const worker=new FakeWorker();workers.push(worker);return worker;
  });
  await assert.rejects(client.call({type:'init',boardSize:9}),/未起動/);
  client.restart(()=>assert.fail('unexpected worker failure'));
  const first=client.call({type:'init',boardSize:9});
  const id=workers[0].posts[0].id;
  workers[0].reply({id,ok:true,backend:'CPU'});
  assert.deepEqual(await first,{backend:'CPU'});
  const canceled=client.call({type:'search',board:[],color:2,komi:7.5,maxVisits:48,maxTimeMs:4300});
  const abandonedId=workers[0].posts.at(-1).id;
  client.restart(()=>assert.fail('unexpected worker failure'));
  assert.equal(workers[0].terminated,true);
  await assert.rejects(canceled,/取り消しました/);
  const fresh=client.call({type:'init',boardSize:13});
  const freshId=workers[1].posts.at(-1).id;
  assert.notEqual(freshId,abandonedId);
  workers[0].reply({id:freshId,ok:true,backend:'stale'});
  workers[1].reply({id:freshId,ok:true,backend:'CPU'});
  assert.deepEqual(await fresh,{backend:'CPU'});
});

test('worker error rejects pending requests and invokes UI recovery callback',async()=>{
  const worker=new FakeWorker();const client=new EngineClient(()=>worker);
  let errors=0;client.restart(()=>errors++);
  const request=client.call({type:'init',boardSize:9});
  worker.fail();
  await assert.rejects(request,/AIワーカーを読み込めません/);
  assert.equal(errors,1);
  assert.equal(worker.terminated,true);
  // Do not post another move into the broken worker, where it could hang forever.
  await assert.rejects(client.call({type:'init',boardSize:9}),/未起動/);
});

test('worker constructor failure does not retain a terminated worker or hang later calls', async()=>{
  const old=new FakeWorker();
  let calls=0;
  const client=new EngineClient(()=>++calls===1 ? old : (()=>{throw new Error('blocked worker')})());
  client.restart(()=>assert.fail('unexpected worker error'));
  const pending=client.call({type:'init',boardSize:9});
  assert.throws(()=>client.restart(()=>{}),/blocked worker/);
  assert.equal(old.terminated,true);
  await assert.rejects(pending,/取り消しました/);
  await assert.rejects(client.call({type:'init',boardSize:9}),/未起動/);
});

test('worker initialization reports real stages without completing the pending request',async()=>{
  const worker=new FakeWorker();const stages=[];
  const client=new EngineClient(()=>worker);
  client.restart(()=>assert.fail('unexpected worker failure'),stage=>stages.push(stage));
  const pending=client.call({type:'init',boardSize:9});
  const id=worker.posts[0].id;
  worker.reply({id,progress:'計算エンジンを起動中'});
  worker.reply({id,progress:'学習モデルを取得中'});
  worker.reply({id,ok:true,backend:'CPU'});
  assert.deepEqual(stages,['計算エンジンを起動中','学習モデルを取得中']);
  assert.deepEqual(await pending,{backend:'CPU'});
});

test('an unresponsive initialization terminates the worker and allows retry',async()=>{
  const workers=[];
  let failures=0;
  const client=new EngineClient(()=>{const w=new FakeWorker();workers.push(w);return w;});
  client.restart(()=>failures++);
  await assert.rejects(client.call({type:'init',boardSize:9},15),/起動が時間切れ/);
  assert.equal(workers[0].terminated,true);
  assert.equal(failures,1);
  await assert.rejects(client.call({type:'init',boardSize:9}),/未起動/);
  client.restart(()=>failures++);
  const pending=client.call({type:'init',boardSize:9});
  workers[1].reply({id:workers[1].posts[0].id,ok:true,backend:'CPU'});
  assert.deepEqual(await pending,{backend:'CPU'});
});
