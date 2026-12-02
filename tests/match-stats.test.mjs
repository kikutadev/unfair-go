import test from 'node:test';
import assert from 'node:assert/strict';
import {matchStats,recordVerifiedLoss} from '../public/match-stats.mjs';

test('verified wins and losses remain distinct from reference scores',()=>{
  const values=new Map();
  globalThis.localStorage={getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value)};
  try {
    values.set('unfair-go-records',JSON.stringify([{rulesVersion:'pass-review-v2'},{rulesVersion:'other'}]));
    recordVerifiedLoss(9,48,6.5);
    const stats=matchStats();
    assert.equal(stats.wins,1);
    assert.equal(stats.losses,1);
    assert.equal(stats.winningRecords.length,1);
  } finally {delete globalThis.localStorage;}
});
