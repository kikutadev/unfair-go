import test from 'node:test';
import assert from 'node:assert/strict';
import {blackWinProbability,expectedBlackLead,formatSituation,plausibleEvaluation} from '../public/situation.mjs';

/** This non-threaded KataGo ABI emits unnormalized logits for the player to move (black). */
test('equal logits correspond to 50 percent for black',()=>{
  assert.ok(Math.abs(blackWinProbability([0,0,0,0,0])-.5)<1e-9);
});

/** Keep channel zero oriented towards black, rather than the NNOutput field name. */
test('the first raw win logit favors black',()=>{
  assert.ok(blackWinProbability([6,-5,-5,0,0])>.999);
  assert.ok(blackWinProbability([-5,6,-5,0,0])<.001);
});

/** A b10 v8 raw lead is in units of 1/20 point; bonus only shifts its score lead. */
test('predicted lead includes the correct model scale and fixed bonus',()=>{
  const v=[0,0,0,0,-.6];
  const a=formatSituation(v,0),b=formatSituation(v,20);
  assert.equal(expectedBlackLead(v,0),-12);
  assert.equal(expectedBlackLead(v,20),8);
  assert.equal(a.leadLabel,'予想目数差 白 +12.0目');
  assert.equal(b.leadLabel,'予想目数差 黒 +8.0目');
  assert.equal(a.blackPercent,b.blackPercent);
});

/** Corrupt values must not become confidently fabricated metrics. */
test('missing and invalid raw values fail closed',()=>{
  assert.equal(blackWinProbability([NaN,1,0,0,0]),null);
  assert.equal(formatSituation([1,2],0),null);
});

/** Real-life regression: screenshot showed 0% and a lead of 1.285 quadrillion points on 9x9. */
test('broken model values cannot produce impossible win rates or astronomical lead labels',()=>{
 const broken=[-200,200,0,0,642567976779776];
 assert.equal(plausibleEvaluation(broken,0,9),false);
 assert.equal(formatSituation(broken,0,9),null);
 assert.equal(formatSituation([0,0,0,0,642567976779776],0,9),null);
 assert.equal(expectedBlackLead([0,0,0,0,5],0,9),null); // 100pt > max 88.5pt
 assert.equal(plausibleEvaluation([9.31,1.81,-9.31,1.72,1.65],0,9),true);
 assert.ok(formatSituation([9.31,1.81,-9.31,1.72,1.65],0,9).blackPercent>99);
 assert.equal(plausibleEvaluation([0,0,0,0,12],0,19),true);
});

test('actual WebGPU diagnostic values from a captured 9x9 match are rejected',()=>{
  const badSamples=[
    [1.0237546247443181e34,9.867211532930802e32,-1.2019133844680932e34,3.4314302111596447e33,4.2549169003575645e33],
    [33573071486976,24836858445824,-72960496893952,-8069603393536,-1101753483264],
    [842.6865234375,259.29132080078125,-1020.6724853515625,256.560302734375,395.3512878417969],
    [4.34902752241353e30,4.928853128480008e30,-1.1348751237080284e31,-2.6345185358298005e29,4.597119123432339e29],
  ];
  for(const values of badSamples){
    assert.equal(plausibleEvaluation(values,0,9),false);
    assert.equal(formatSituation(values,0,9),null);
  }
  const plausible=[6.049644470214844,1.595159649848938,-6.990054607391357,0.6285099387168884,0.5311772227287292];
  assert.equal(plausibleEvaluation(plausible,0,9),true);
});
