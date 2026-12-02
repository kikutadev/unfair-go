import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const controller = readFileSync(new URL('../src/game.mts', import.meta.url), 'utf8');
const progress = readFileSync(new URL('../src/match-stats.mts', import.meta.url), 'utf8');
const view = readFileSync(new URL('../src/ui-view.mts', import.meta.url), 'utf8');
const page = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');

test('a match has no round or move count limit, and passes enter scoring review', () => {
  assert.doesNotMatch(controller, /roundLimit|moveCount|scoreRoundArea/);
  assert.match(controller, /if \(game\.consecutivePasses >= 2\) beginScoring\('player'\)/);
  assert.match(controller, /if \(game\.consecutivePasses >= 2\) \{ beginScoring\('ai'\); return; \}/);
  assert.match(controller, /if \(forcePass && game\.turnPlayed\)/);
  assert.match(view, /'passBtn'\)\.disabled = !playing \|\| !engineReady \|\| game\.turnPlayed/);
});

test('scoring review can remove whole groups or resume for either turn order', () => {
  assert.match(controller, /groupAt\(game\.board, SIZE, index\)\.stones/);
  assert.match(controller, /reviewScore\(game,SIZE,KOMI\)/);
  assert.match(controller, /finishPlayerTurn\(false,\s*true\)/);
  assert.match(controller, /game\.scoringNext = nextTurn/);
  for (const id of ['scoringPanel','scoringScore','confirmScore','adjustScoring','scoringEdit','resumeGame']) {
    assert.match(page, new RegExp('id="' + id + '"'));
  }
});

test('every board size explains pass-only endings instead of a round cap', () => {
  assert.doesNotMatch(page, /12ラウンド|24ラウンド|48ラウンド|短期決戦/);
  assert.match(page, /ラウンド数や総着手数による強制決着はありません/);
  for (const size of [9, 13, 19]) {
    assert.match(page, new RegExp('<option value="' + size + '"'));
  }
});

test('only pass-reviewed verified wins count toward records', () => {
  assert.match(controller, /if \(won && !provisional\)/);
  assert.match(progress, /entry\.rulesVersion==='pass-review-v2'/);
  assert.match(controller, /if \(!won && !provisional\) recordVerifiedLoss/);
  assert.match(view, /game\.result\?\.provisional/);
  assert.match(page, /id="useScoringAdvice"/);
});
