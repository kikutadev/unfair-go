import test from 'node:test';
import assert from 'node:assert/strict';
import {MATCH_PRESETS,matchPreset} from '../public/match-presets.mjs';
import {createMatch} from '../public/match-state.mjs';

const [easy,normal,hard]=MATCH_PRESETS;

test('three presets provide meaningful AI and cheating differences',()=>{
  assert.deepEqual(MATCH_PRESETS.map(p=>p.id),['easy','normal','hard']);
  assert.deepEqual(MATCH_PRESETS.map(p=>p.title),['普通','強い','最強']);
  assert.deepEqual(MATCH_PRESETS.map(p=>p.aiLabel),['AI 普通','AI 強い','AI 最強']);
  assert.deepEqual(MATCH_PRESETS.map(p=>p.settings.visits),[24,48,96]);
  assert.deepEqual(MATCH_PRESETS.map(p=>p.hintDefault),[true,true,false]);
  assert.deepEqual(MATCH_PRESETS.map(p=>p.settings.perTurn),[5,3,3]);
  assert.deepEqual(MATCH_PRESETS.map(p=>p.settings.burstMax),[3,3,1]);
  assert.ok(Object.values(easy.settings.enabledPowers).every(Boolean));
  assert.ok(Object.values(normal.settings.enabledPowers).every(v=>!v));
  assert.ok(Object.values(hard.settings.enabledPowers).every(v=>!v));
});

test('preset values create real game rules and enabled charges, not cosmetic labels',()=>{
  for(const p of MATCH_PRESETS){
    const match=createMatch(p.settings.size,p.settings,1);
    assert.equal(match.visits,p.settings.visits);
    assert.equal(match.burstMax,p.settings.burstMax);
    assert.equal(match.perTurn,p.settings.perTurn);
    assert.deepEqual(match.enabledPowers,p.settings.enabledPowers);
    assert.equal(matchPreset(p.settings),p.id);
  }
  const match=createMatch(9,easy.settings,1);
  assert.deepEqual(match.charges,{freeze:1,bomb:1,convert:2,drop:3});
});

test('changing any custom setting no longer mislabels it as a preset',()=>{
  for(const p of MATCH_PRESETS){
    assert.equal(matchPreset({...p.settings,bonus:10}),null);
    assert.equal(matchPreset({...p.settings,enabledPowers:{...p.settings.enabledPowers,freeze:!p.settings.enabledPowers.freeze}}),null);
  }
});
