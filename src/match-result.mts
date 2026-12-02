import type {BoardSize,GameResult,GameState} from './types.mjs';
import {BLACK,EMPTY,scoreArea,suggestDeadGroups} from './rules.mjs';
import {immediateBlackCaptureThreats} from './tactics.mjs';
import {powerUsage} from './match-state.mjs';

/** A voluntary second pass can lead to a black win, subject to final dead-stone review.
 * Never offer it when Black can be captured by White's next legal move. */
export function passToWinEstimate(
  game:Pick<GameState,'mode'|'consecutivePasses'|'turnPlayed'|'board'|'bonus'|'seen'>,
  size:BoardSize,komi:number,
):ReturnType<typeof scoreArea>|null {
  if(game.mode!=='player'||game.consecutivePasses!==1||game.turnPlayed)return null;
  const score=scoreArea(game.board,size,game.bonus,komi);
  if(score.winner!==BLACK||immediateBlackCaptureThreats(game.board,size,game.seen).length)return null;
  return score;
}

/** A confirmed ownership estimate preselects dead groups; the player can override it. */
export function applyAutomaticScoring(
  game:Pick<GameState,'board'|'scoringSuggested'|'deadStones'|'scoringEvaluation'>,
  size:BoardSize,ownership:number[]|Float32Array,
):void {
  if(ownership?.length!==size*size || Array.from(ownership).some(value=>
      !Number.isFinite(value)||value< -1.01||value>1.01))
    throw new Error('AIの陣地推定を読み取れません');
  const points=suggestDeadGroups(game.board,size,ownership,0.9).flatMap(group=>group.stones);
  game.scoringSuggested=new Set(points);
  game.deadStones=new Set(points);
  game.scoringEvaluation='ready';
}

/** Scoring does not change the live board until the user accepts the result. */
export function reviewScore(
  game:Pick<GameState,'board'|'deadStones'|'scoringSuggested'|'scoringEvaluation'|'bonus'>,
  size:BoardSize, komi:number,
):{board:Uint8Array;result:GameResult} {
  const board=game.board.slice();
  for(const point of game.deadStones)board[point]=EMPTY;
  const score=scoreArea(board,size,game.bonus,komi);
  return {
    board,
    result:{
      ...score,endReason:'passes',
      manualDead:game.deadStones.size>0,
      deadCount:game.deadStones.size,
      provisional:game.scoringEvaluation!=='ready'
        || game.deadStones.size!==game.scoringSuggested.size
        || [...game.deadStones].some(point=>!game.scoringSuggested.has(point)),
      won:score.winner===BLACK,
    },
  };
}

/** Keep the existing win-record schema and unfairness formula in one place. */
export function winRecord(game:GameState,size:BoardSize,result:GameResult,date:string) {
  const powersUsed=powerUsage(game);
  const unfairIndex=game.handicap
    +(game.turnMode==='burst'?game.burstsUsed*Math.max(1,game.perTurn-1)*2:(game.perTurn-1)*8)
    +game.bonus/10+powersUsed.freeze*5+powersUsed.bomb*4
    +powersUsed.convert*3+powersUsed.drop*2;
  return {
    rulesVersion:'pass-review-v2',date,
    manualDead:result.manualDead,deadCount:result.deadCount,size,
    handicap:game.handicap,multi:game.perTurn,turnMode:game.turnMode,
    burstMax:game.burstMax,burstsUsed:game.burstsUsed,
    bonus:game.bonus,visits:game.visits,powersUsed,unfairIndex,
    diff:Math.abs(result.black-result.white),
  };
}
