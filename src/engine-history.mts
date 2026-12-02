import type {ReplayFrame} from './replay.mjs';
import type {BoardSize} from './types.mjs';
import {BLACK,WHITE,boardKey,placeStone} from './rules.mjs';

export interface OrdinaryMove {point:number;color:number}

/** Supply true history only if every frame is an ordinary alternating Go move. */
export function ordinaryHistory(
  frames: ReplayFrame[] | undefined, size: BoardSize, current: Uint8Array,
): OrdinaryMove[] | undefined {
  if (!frames?.length || frames[0].kind!=='start' ||
      frames[0].board!=='0'.repeat(size*size)) return undefined;
  let board:Uint8Array=new Uint8Array(size*size);
  const seen=new Set([boardKey(board)]);
  const moves:OrdinaryMove[]=[];
  let next=BLACK;
  for (const frame of frames.slice(1)) {
    if (frame.kind==='stone') {
      if (frame.color!==next || !Number.isInteger(frame.point)) return undefined;
      const move=placeStone(board,size,frame.point!,next,seen);
      if (!move.ok || move.key!==frame.board) return undefined;
      board=move.board;seen.add(move.key);
      moves.push({point:frame.point!,color:next});
      next=next===BLACK?WHITE:BLACK;
    } else if(frame.kind==='pass') {
      const color=frame.label.startsWith('黒')?BLACK:frame.label.startsWith('AI')?WHITE:0;
      if(color!==next || frame.board!==boardKey(board))return undefined;
      moves.push({point:-1,color});
      next=next===BLACK?WHITE:BLACK;
    } else {
      // Magic, bursts, skipped turns and other edits are NOT a normal Go history.
      return undefined;
    }
  }
  return boardKey(board)===boardKey(current)?moves:undefined;
}
