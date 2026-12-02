import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const source=readFileSync(new URL('../public/engine/worker.js',import.meta.url),'utf8');

function createWorkerHarness(){
 const memory=new ArrayBuffer(4096*4),heap32=new Int32Array(memory),heapf32=new Float32Array(memory);
 let offset=128,forceCpu=false,searchPoint=40;
 let lastForbidden=[];
 const calls=[];
 const engine={HEAP32:heap32,HEAPF32:heapf32,
   FS:{writeFile(){}},
   _malloc(bytes){const p=offset;offset+=bytes;return p;},
   ccall(name,_type,_argTypes,args){
     calls.push(name);
     if(name==='kgeSetForceCpu'){forceCpu=args[0]===1;return;}
     if(name==='kgeLoad'){assert.equal(forceCpu,true,'WebGPU cannot be used for unverified NN values');return 1;}
     if(name==='kgeBackendIsGpu')return forceCpu?0:1;
     if(name==='kgeEvalSeqKata'){
       const [boardPtr,,,, , ,policyPtr,valuePtr]=args;
       assert.ok(boardPtr>=0);
       for(let i=0;i<82;i++)heapf32[(policyPtr>>2)+i]=i===40?.5:.001;
       for(let i=0;i<5;i++)heapf32[(valuePtr>>2)+i]=[.2,.75,.05,-1,-2][i];
       return 1;
     }
     if(name==='kgeSearchBegin'){
       assert.equal(args.length,10,'KataGo receives root exclusions');
       const [,,,,,,,,ptr,count]=args;
       lastForbidden=Array.from(heap32.subarray(ptr>>2,(ptr>>2)+count));
       return 1;
     }
     if(name==='kgePollAll'){
       const [sc,,pv,, ,candidate]=args;
       heap32[sc>>2]=searchPoint;heap32[(sc>>2)+1]=1;
       heap32[(sc>>2)+3]=48;heap32[(sc>>2)+4]=1;
       heap32[(sc>>2)+5]=1;heap32[pv>>2]=searchPoint;
       heap32[candidate>>2]=searchPoint;
       return 1;
     }
     if(name==='kgeStopSearch')return 1;
     throw Error('Unexpected engine call '+name);
   },
 };
 let responseId=0;const waiting=new Map();
 const env={self:{location:{href:'https://test.invalid/engine/worker.js'}},
   importScripts(){env.createKata=async()=>engine;},
   fetch:async()=>({ok:true,arrayBuffer:async()=>new Uint8Array(12).buffer}),
   postMessage(response){if(typeof response.ok === 'boolean'){waiting.get(response.id)?.(response);waiting.delete(response.id);}},
   URL,Uint8Array,Array,Promise,Error,setTimeout,performance:{now:()=>Date.now()}};
 runInNewContext(source,env,{filename:'worker.js'});
 const ask=(args)=>new Promise(resolve=>{const id=++responseId;waiting.set(id,resolve);env.self.onmessage({data:{id,...args}});});
 return {ask,calls,backend:()=>forceCpu?'CPU':'GPU',forbidden:()=>lastForbidden,setSearchPoint(n){searchPoint=n;}};
}

test('real inference worker forces the CPU backend before loading genuine network weights',async()=>{
 const worker=createWorkerHarness();
 const init=await worker.ask({type:'init',boardSize:9});
 assert.equal(init.ok,true);
 assert.equal(init.backend,'CPU · KataGo公式探索');
 assert.ok(worker.calls.indexOf('kgeSetForceCpu')<worker.calls.indexOf('kgeLoad'));
 const evalResult=await worker.ask({type:'eval',board:Array(81).fill(0),color:1,komi:7.5});
 assert.equal(evalResult.ok,true);
 assert.ok(Math.abs(evalResult.value[4]-.1)<1e-6);
 assert.ok(evalResult.value[0]>evalResult.value[1],'black winning probability uses black perspective');
});

test('corrupted WASM search move is never accepted as a legal point',async()=>{
 const worker=createWorkerHarness();await worker.ask({type:'init',boardSize:9});
 worker.setSearchPoint(999);
 const rejected=await worker.ask({type:'search',board:Array(81).fill(0),color:2,komi:7.5,maxVisits:48,maxTimeMs:4300});
 assert.equal(rejected.ok,false);
 assert.match(rejected.error,/探索結果が不正/);
 worker.setSearchPoint(40);
 const valid=await worker.ask({type:'search',board:Array(81).fill(0),color:2,komi:7.5,maxVisits:48,maxTimeMs:4300});
 assert.equal(valid.ok,true);assert.equal(valid.best,40);assert.equal(valid.visits,48);
});

test('worker forwards superko exclusions to native KataGo Search and validates points',async()=>{
  const worker=createWorkerHarness();await worker.ask({type:'init',boardSize:9});
  const reply=await worker.ask({type:'search',board:Array(81).fill(0),color:2,
    komi:7.5,maxVisits:48,maxTimeMs:4300,forbidden:[40,41]});
  assert.equal(reply.ok,true);
  assert.deepEqual(worker.forbidden(),[40,41]);
  const invalid=await worker.ask({type:'search',board:Array(81).fill(0),color:2,
    komi:7.5,maxVisits:48,maxTimeMs:4300,forbidden:[81]});
  assert.equal(invalid.ok,false);
  assert.match(invalid.error,/探索禁止点/);
});
