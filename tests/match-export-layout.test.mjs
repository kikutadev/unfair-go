import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const css = readFileSync(new URL('../public/effects.css', import.meta.url), 'utf8');
const source = readFileSync(new URL('../src/game.mts', import.meta.url), 'utf8');

test('menu groups help and replay/diagnostics while keeping hints and situation outside', () => {
  const header = html.slice(html.indexOf('<nav class="header-actions"'), html.indexOf('</nav>'));
  assert.match(header, /id="hintQuick"[\s\S]*id="detailsToggle"[\s\S]*<details id="gameMenu"/);
  assert.match(header, /<details id="gameMenu"[\s\S]*id="helpOpen"[\s\S]*<details id="matchExportPanel"/);
  assert.match(header, /<details id="matchExportPanel"[\s\S]*id="recordCopy"[\s\S]*id="diagnosticCopy"/);
  assert.equal(html.match(/id="matchExportPanel"/g)?.length,1);
  assert.doesNotMatch(html.slice(html.indexOf('id="gameStatus"'),html.indexOf('id="quickPowers"')), /matchExportPanel/);
});

test('menu behaves like a touch target; overlay does not occupy a game-panel row', () => {
  assert.match(css, /\.game-menu > summary\{[\s\S]*?min-height:44px/);
  assert.match(css, /\.game-menu-panel\{[\s\S]*?position:absolute/);
  assert.doesNotMatch(css, /\.game-panel > \.match-export/);
  assert.match(source, /const menu=\$\('gameMenu'\) as HTMLDetailsElement/);
  assert.match(source, /if\(menu\.open&&!menu\.contains\(event\.target as Node\)\)closeMenu\(\)/);
});
