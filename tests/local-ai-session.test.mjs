import test from 'node:test';
import assert from 'node:assert/strict';
import {LocalAiSession} from '../public/local-ai-session.mjs';

class FakeWorker {
  onmessage=null;onerror=null;terminated=false;posts=[];
  postMessage(message){this.posts.push(message);}
  terminate(){this.terminated=true;}
  reply(data){this.onmessage?.({data});}
  fail(){this.onerror?.({message:'worker failed'});}
}

test('local session starts browser worker and forwards actual progress without finishing early',async()=>{
  const workers=[];const changes=[];
  const session=new LocalAiSession(()=>{
    const w=new FakeWorker();workers.push(w);return w;
  },progressOnly=>changes.push({progressOnly,...session.status}));
  const pending=session.load(9);
  assert.equal(session.status.loading,true);
  assert.equal(session.status.ready,false);
  const w=workers[0],id=w.posts[0].id;
  assert.deepEqual(w.posts[0],{id,type:'init',boardSize:9});
  w.reply({id,progress:'モデル読み込み中'});
  assert.equal(session.status.phase,'モデル読み込み中');
  assert.equal(session.status.ready,false);
  w.reply({id,ok:true,backend:'CPU · KataGo公式探索'});
  assert.equal(await pending,true);
  assert.equal(session.status.loading,false);
  assert.equal(session.status.ready,true);
  assert.equal(session.status.backend,'CPU · KataGo公式探索');
  assert.equal(changes.some(v=>v.progressOnly),true);
});

test('a newer board-size load invalidates old worker responses and old failures',async()=>{
  const workers=[];const session=new LocalAiSession(()=>{
    const w=new FakeWorker();workers.push(w);return w;
  },()=>{});
  const first=session.load(9);
  const firstId=workers[0].posts[0].id;
  const second=session.load(13);
  assert.equal(workers[0].terminated,true);
  workers[0].reply({id:firstId,ok:true,backend:'STALE'});
  workers[0].fail();
  workers[1].reply({id:workers[1].posts[0].id,ok:true,backend:'CPU'});
  assert.equal(await first,false);
  assert.equal(await second,true);
  assert.deepEqual({ready:session.status.ready,loading:session.status.loading,backend:session.status.backend},
    {ready:true,loading:false,backend:'CPU'});
});

test('worker failure and init failure report a retryable local state',async()=>{
  const workers=[];const session=new LocalAiSession(()=>{
    const w=new FakeWorker();workers.push(w);return w;
  },()=>{});
  const first=session.load(9);
  workers[0].fail();
  assert.equal(await first,false);
  assert.equal(session.status.ready,false);
  assert.equal(session.status.loading,false);
  assert.match(session.status.failure,/AIワーカー/);
  const retry=session.load(9);
  const id=workers[1].posts[0].id;
  workers[1].reply({id,ok:true,backend:'CPU'});
  assert.equal(await retry,true);
  assert.equal(session.status.failure,'');
  assert.equal(session.status.ready,true);
});
