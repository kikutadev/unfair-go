import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {renderBoardMarkup,boardGeometry} from '../public/board-view.mjs';
import {BLACK,WHITE,boardKey} from '../public/rules.mjs';

const expected = new Map([
 [9,{points:81,hash:'67beea3e28bc8eb24c20be053c056795a9218df49969055f718c8f42433e9c97'}],
 [13,{points:169,hash:'bcf6636e3d55440f5bebeb3e1427abe946872f627d699a363ba57692f1ace15c'}],
 [19,{points:361,hash:'bb2d8975b32c0dcbbff347acef66ff31fdedea57560b8b4de414924ac95e2bbb'}],
]);

for(const [size,want] of expected){
 test(`typed board renderer preserves ${size}x${size} stone and hitbox SVG`,()=>{
  const board=new Uint8Array(size*size);
  if(size===9){board[40]=BLACK;board[41]=WHITE;}
  const state={board,mode:'player',seen:new Set([boardKey(board)]),
   hints:size===9?[{index:12}]:[],safetyThreats:[],tactic:null,opportunity:null,
   last:-1,preview:-1,deadStones:new Set(),ownershipView:false,situation:null};
  const svg=renderBoardMarkup(state,size,null);
  assert.equal((svg.match(/data-pos=/g)||[]).length,want.points);
  assert.equal(createHash('sha256').update(svg).digest('hex'),want.hash);
 });
}


for(const size of [9,13,19]){
 test(size+'-line stones leave a narrow gap and clear the edges',()=>{
   const {begin,end,step,stoneRadius}=boardGeometry(size);
   assert.ok(Math.abs(stoneRadius*2/step-.94)<1e-9,'stones leave a small visible gap');
   assert.ok(begin-stoneRadius>21,'edge stones and labels are not clipped');
   assert.ok(end+stoneRadius<739,'last stones have an outer margin');
   const board=new Uint8Array(size*size);
   board[0]=BLACK;board[1]=WHITE;board[size*size-1]=BLACK;
   const game={board,mode:'player',seen:new Set([boardKey(board)]),hints:[],
     safetyThreats:[],tactic:null,opportunity:null,last:-1,preview:-1,
     deadStones:new Set(),ownershipView:false,situation:null};
   const svg=renderBoardMarkup(game,size);
   assert.ok(svg.includes('class="stone-black" cx="'+begin+'" cy="'+begin+'" r="'+stoneRadius+'"'));
   assert.ok(svg.includes('class="stone-white" cx="'+(begin+step)+'" cy="'+begin+'" r="'+stoneRadius+'"'));
   assert.ok(svg.includes('data-pos="0" class="intersect" cx="'+begin+'" cy="'+begin+'" r="'+(step*.5)+'"'));
   assert.equal((svg.match(/class="stone-grain /g)||[]).length,3,
     'each stone has subtle surface grain without affecting input targets');
   assert.equal((svg.match(/data-pos=/g)||[]).length,size*size,'all targets remain present');
 });
}


test('the diffuse matte paint servers are present once per board', () => {
  const size=9, board=new Uint8Array(size*size);
  const state={board,mode:'player',hints:[],safetyThreats:[],
    tactic:null,opportunity:null,last:-1,preview:-1,
    deadStones:new Set(),ownershipView:false,situation:null};
  const svg=renderBoardMarkup(state,size);
  for(const id of ['stone-matte-black','stone-matte-white','stone-grain-black','stone-grain-white']) {
    assert.equal(svg.split('id="'+id+'"').length-1,1);
    if(id.includes('matte')) assert.match(svg,new RegExp('id="'+id+'"[^>]*>[\\s\\S]*?</radialGradient>'));
    else assert.match(svg,new RegExp('id="'+id+'"[^>]*>[\\s\\S]*?</pattern>'));
  }
});
