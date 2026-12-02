// Full KataGo Search/AsyncBot in a threaded WASM module, entirely on-device.
// Keep one engine instance: evaluation and search share the same NNEvaluator.
let engine = null;
let size = 9;
let boardPtr = 0;
let movePtr = 0;
let colorPtr = 0;
let forbiddenPtr = 0;
let policyPtr = 0;
let valuePtr = 0;
let ownershipPtr = 0;
let pollPtrs = null;
let chain = Promise.resolve();

function locationData(board, history, color) {
  const n = size * size;
  if (!Array.isArray(board) || board.length !== n) throw new Error('盤面サイズが不正です');
  engine.HEAP32.set(board, boardPtr >> 2);
  if (!Array.isArray(history) || !history.length || history.length > n * 3
      || history[history.length-1].color === color) {
    return {locations: boardPtr, colors: 0, count: -1};
  }
  // Verified histories contain actual alternating, legal, ordinary Go moves.
  // A history cannot represent magic or a burst. Those are exact board roots.
  engine.HEAP32.set(history.map(move => move.point), movePtr >> 2);
  engine.HEAP32.set(history.map(move => move.color), colorPtr >> 2);
  return {locations: movePtr, colors: colorPtr, count: history.length};
}

function validBoard(board) {
  return Array.isArray(board) && board.length === size * size
    && board.every(c => c === 0 || c === 1 || c === 2);
}

async function initialize(boardSize = 9, report = () => {}) {
  if (![9, 13, 19].includes(boardSize)) throw new Error('未対応の碁盤サイズ');
  size = boardSize;
  report('WASM計算エンジンを準備中');
  importScripts('./kataeval-mt.js');
  report('計算エンジンを起動中');
  engine = await createKata({locateFile: name => new URL(name, self.location.href).href});
  // The historical WebGPU backend produced intermittent corrupted values;
  // do not switch it back until a matched-GPU verification is available.
  engine.ccall('kgeSetForceCpu', null, ['number'], [1]);
  report('学習モデルを取得中（約11MB）');
  const response = await fetch('./model-b10c128.bin.gz');
  if (!response.ok) throw new Error('b10c128モデルが配置されていません');
  engine.FS.writeFile('/b10.bin.gz', new Uint8Array(await response.arrayBuffer()));
  report('学習モデルを初期化中');
  const ok = await engine.ccall('kgeLoad','number',['string','number'],['/b10.bin.gz',size],{async:true});
  if (!ok) throw new Error(engine.ccall('kgeError','string',[],[]));
  const n = size * size;
  boardPtr = engine._malloc(n * 4);
  movePtr = engine._malloc(n * 3 * 4);
  colorPtr = engine._malloc(n * 3 * 4);
  forbiddenPtr = engine._malloc(n * 4);
  policyPtr = engine._malloc((n + 1) * 4);
  valuePtr = engine._malloc(5 * 4);
  ownershipPtr = engine._malloc(n * 4);
  pollPtrs = {
    scalars: engine._malloc(7 * 4),
    values: engine._malloc(8 * 4),
    pv: engine._malloc(12 * 4),
    pvVisits: engine._malloc(12 * 4),
  };
  return 'CPU · KataGo公式探索';
}

async function evaluate(board,color,komi,includeOwnership=false,history=null) {
  if (!engine || !validBoard(board)) throw new Error('未初期化または盤面サイズ不正');
  const pos = locationData(board,history,color);
  const ok = await engine.ccall('kgeEvalSeqKata','number',Array(9).fill('number'),
    [pos.locations,pos.colors,pos.count,color,komi,0,policyPtr,valuePtr,
      includeOwnership?ownershipPtr:0],{async:true});
  if (!ok) throw new Error(engine.ccall('kgeError','string',[],[]));
  const n=size*size;
  const policy=Array.from(engine.HEAPF32.subarray(policyPtr>>2,(policyPtr>>2)+n+1));
  const raw=Array.from(engine.HEAPF32.subarray(valuePtr>>2,(valuePtr>>2)+5));
  // NNEvaluator returns WHITE-perspective probabilities and point scores.
  // Legacy UI expects BLACK-perspective logits and lead / 20.
  const safe=p=>Math.log(Math.max(Number.isFinite(p)?p:0,1e-15));
  const value=[safe(raw[1]),safe(raw[0]),safe(raw[2]),-raw[3]/20,-raw[4]/20];
  const ownership=includeOwnership
    ? Array.from(engine.HEAPF32.subarray(ownershipPtr>>2,(ownershipPtr>>2)+n),x=>-x)
    : null;
  if (!value.every(Number.isFinite) || !policy.every(Number.isFinite)
      || (ownership && !ownership.every(Number.isFinite))) throw new Error('AI局面評価が不正です');
  return {policy,value,ownership};
}

async function search(board,color,komi,maxVisits=48,maxTimeMs=4300,history=null,forbidden=[]) {
  if (!engine || !validBoard(board) || !pollPtrs) throw new Error('AI探索が未初期化です');
  const pos=locationData(board,history,color);
  if (!Array.isArray(forbidden) || forbidden.length > size*size
      || forbidden.some(point=>!Number.isInteger(point) || point<0 || point>=size*size))
    throw new Error('探索禁止点が不正です');
  engine.HEAP32.set(forbidden,forbiddenPtr>>2);
  const p=pollPtrs;
  const ok=await engine.ccall('kgeSearchBegin','number',Array(10).fill('number'),
    [pos.locations,pos.colors,pos.count,color,komi,maxVisits,maxTimeMs,1,
      forbiddenPtr,forbidden.length],{async:true});
  if (!ok) throw new Error(engine.ccall('kgeError','string',[],[]));
  const start=performance.now();
  for (;;) {
    await new Promise(resolve=>setTimeout(resolve,100));
    // The game needs the official move and PV, not candidate overrides.
    const args=[p.scalars,p.values,p.pv,p.pvVisits,12,0,0,0,0,0,0,0,0,0,0,0];
    const good=engine.ccall('kgePollAll','number',Array(16).fill('number'),args);
    if (!good) throw new Error(engine.ccall('kgeError','string',[],[]));
    const scalars=Array.from(engine.HEAP32.subarray(p.scalars>>2,(p.scalars>>2)+7));
    if (scalars[1]) {
      const best=scalars[0];
      const visits=scalars[3];
      const pvLen=scalars[4];
      if (!Number.isInteger(best) || best < -1 || best >= size*size
        || !Number.isInteger(visits) || visits < 0
        || !Number.isInteger(pvLen) || pvLen < 0 || pvLen > 12)
        throw new Error('公式KataGoの探索結果が不正です');
      return {
        best,visits,
        pv:Array.from(engine.HEAP32.subarray(p.pv>>2,(p.pv>>2)+pvLen)),
      };
    }
    if (performance.now()-start > maxTimeMs + 10000) {
      await engine.ccall('kgeStopSearch','number',[],[],{async:true});
      throw new Error('公式KataGoの探索がタイムアウトしました');
    }
  }
}

self.onmessage=event=>{
  const {id,type,board,color,komi}=event.data;
  chain=chain.then(async()=>{
    try {
      if (type==='init') postMessage({id,ok:true,backend:await initialize(event.data.boardSize,progress=>postMessage({id,progress}))});
      else if (type==='eval') postMessage({id,ok:true,...await evaluate(board,color,komi,event.data.includeOwnership,event.data.history)});
      else if (type==='search') postMessage({id,ok:true,...await search(board,color,komi,event.data.maxVisits,event.data.maxTimeMs,event.data.history,event.data.forbidden)});
      else throw new Error('不明なAI要求');
    } catch (error) {
      postMessage({id,ok:false,error:String(error?.message||error)});
    }
  }).catch(error=>postMessage({id,ok:false,error:String(error?.message||error)}));
};