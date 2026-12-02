import type {BoardSize} from './types.mjs';
import type {EngineClient} from './engine-client.mjs';
import type {Placement} from './rules.mjs';
import type {ReplayFrame} from './replay.mjs';
import {ordinaryHistory} from './engine-history.mjs';
import {WHITE,placeStone} from './rules.mjs';

export interface WhiteMoveRequest {
  board: Uint8Array;
  replay?: ReplayFrame[];
  size: BoardSize;
  seen: Set<string>;
  visits: number;
  komi: number;
  engine: Pick<EngineClient,'call'>;
  isCurrent: () => boolean;
}

export interface WhiteMoveDecision {
  location: number;
  visits: number;
  move: Placement | null;
}

/** KataGo chooses the move. Go rules only validate it; never silently replace it. */
export async function chooseWhiteMove(input: WhiteMoveRequest): Promise<WhiteMoveDecision | null> {
  const {board,size,seen,visits,komi,engine,isCurrent}=input;
  // The official KataGo rules allow multi-stone suicide, while this game
  // forbids it. After bursts/magic, official search also lacks the full ko
  // history. Exclude EVERY locally illegal empty point at KataGo's root.
  // Never manufacture a replacement move in JavaScript.
  const forbidden:number[]=[];
  for(let point=0;point<size*size;point++){
    if(board[point]!==0)continue;
    if(!placeStone(board,size,point,WHITE,seen).ok)forbidden.push(point);
  }
  const result=await engine.call({
    type:'search',board:Array.from(board),color:WHITE,komi,maxVisits:visits,
    maxTimeMs:4300,history:ordinaryHistory(input.replay,size,board),forbidden,
  });
  if(!isCurrent())return null;
  const location=result.best;
  if(!Number.isInteger(location)||location<-1||location>=size*size)
    throw new Error('KataGoから不正な着手が返されました');
  const move=location>=0?placeStone(board,size,location,WHITE,seen):null;
  if(move&&!move.ok)
    throw new Error('KataGoの着手が現在の盤面・コウ規則に違反しています: '+move.error);
  return {location,visits:result.visits,move};
}
