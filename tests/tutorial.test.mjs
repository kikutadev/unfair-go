import test from 'node:test';
import assert from 'node:assert/strict';
import {createTutorial,nextTutorialStage,lessonBoardTap,lessonBurst,LESSON_STEPS} from '../public/tutorial.mjs';
import {BLACK,WHITE,EMPTY} from '../public/rules.mjs';

test('first tutorial stones and ordinary capture are real legal moves',()=>{
 const t=createTutorial();
 assert.equal(lessonBoardTap(t,41).ok,false);
 assert.equal(lessonBoardTap(t,40).done,true);
 assert.equal(t.board[40],BLACK);
 nextTutorialStage(t);
 assert.equal(t.board[40],WHITE);
 assert.equal(lessonBoardTap(t,48).ok,false);
 const capture=lessonBoardTap(t,49);
 assert.equal(capture.done,true);
 assert.deepEqual(capture.captured,[40]);
 assert.equal(t.board[40],EMPTY);
});

test('core tutorial demonstrates three-stone burst capturing the same white stone',()=>{
 const t=createTutorial();nextTutorialStage(t);nextTutorialStage(t);
 assert.equal(t.stage,2);
 assert.equal(t.board[40],WHITE);
 assert.equal(t.board[31],BLACK);
 assert.equal(lessonBoardTap(t,39).ok,false);
 assert.equal(lessonBurst(t).ok,true);
 assert.equal(lessonBoardTap(t,0).ok,false);
 for(const index of [39,41]){
   const move=lessonBoardTap(t,index);
   assert.equal(move.ok,true);
   assert.equal(move.done,false);
   assert.equal(move.captured.length,0);
   assert.equal(t.board[40],WHITE);
 }
 const third=lessonBoardTap(t,49);
 assert.equal(third.ok,true);
 assert.equal(third.done,true);
 assert.deepEqual(third.captured,[40]);
 assert.equal(t.board[40],EMPTY);
 assert.equal(t.placed,3);
 assert.equal(lessonBoardTap(t,50).ok,false);
 nextTutorialStage(t);
 assert.equal(t.stage,3);
 assert.equal(LESSON_STEPS.length,4);
});
