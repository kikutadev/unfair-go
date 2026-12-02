import type {BoardSize,GameState} from './types.mjs';
import type {ReplayFrame} from './replay.mjs';
import {encodeBoard} from './replay.mjs';

/** A small, bounded record of the actual NN response, including rejected values. */
export interface EvaluationSample {
  board:string;
  side:'black';
  values:(number|string)[];
  valid:boolean;
  reason?:string;
  replayIndex:number;
}
const MAX_EVALUATIONS=180;
const VERSION='go-diagnostics-v1';
const LETTERS='ABCDEFGHJKLMNOPQRST';
const pointName=(point:number,size:BoardSize)=>point<0?'PASS':LETTERS[point%size]+(size-Math.floor(point/size));

export function captureEvaluation(game:GameState,values:number[],valid:boolean,reason?:string):void {
  if(!game.diagnosticEvaluations)game.diagnosticEvaluations=[];
  const clean=Array.isArray(values)?values.map(v=>Number.isFinite(v)?v:String(v)):[];
  game.diagnosticEvaluations.push({
    board:encodeBoard(game.board),side:'black',values:clean,valid,
    ...(reason?{reason}:{}),replayIndex:game.replay?.length??0,
  });
  if(game.diagnosticEvaluations.length>MAX_EVALUATIONS)game.diagnosticEvaluations.shift();
}

/** Readable action log; an SGF alone cannot represent bombs or extra turns faithfully. */
export function formatMatchRecord(game:GameState,size:BoardSize):string {
  const frames=game.replay??[];
  const lines=[`反則囲碁。 対局棋譜 / ${size}路 / コミ7.5 / 黒の追加点${game.bonus}`,
    `連打: ${game.turnMode==='burst'?`限定 ${game.perTurn}手 × ${game.burstMax}回`:`毎ターン ${game.perTurn}手`}`,
    `探索上限 ${game.visits}回 / 先置き ${game.handicap}子`,
    '注: 反則技と連打のため、通常SGFとは異なるイベント棋譜です。'];
  if(!frames.length)lines.push('着手履歴なし（保存機能追加前の対局は盤面だけ保持）');
  for(let i=0;i<frames.length;i++){
    const frame:ReplayFrame=frames[i];
    const location=frame.point===undefined?'':` ${pointName(frame.point,size)}`;
    const victims=frame.captured?.length?` 捕獲${frame.captured.length}子 [${frame.captured.map(p=>pointName(p,size)).join(',')}]`:'';
    lines.push(`${String(i).padStart(3,'0')} ${frame.kind}${location}${victims}: ${frame.label}`);
  }
  if(game.result)lines.push(`結果: 黒${game.result.black}目 / 白${game.result.white}目`);
  return lines.join('\n');
}

/** Clipboard JSON contains game mechanics only; no browser identifiers or user details. */
export function buildDiagnosticData(game:GameState,size:BoardSize,engineBackend:string):object {
  return {
    format:VERSION,size,komi:7.5,engine:{model:'KataGo b10c128',backend:engineBackend,visits:game.visits},
    settings:{mode:game.turnMode,handicap:game.handicap,perTurn:game.perTurn,
      burstMax:game.burstMax,burstsLeft:game.burstsLeft,burstsUsed:game.burstsUsed,
      bonus:game.bonus,enabledPowers:game.enabledPowers,charges:game.charges},
    current:{phase:game.mode,board:encodeBoard(game.board),remaining:game.remaining,
      burstActive:game.burstActive,turnPlayed:game.turnPlayed,
      aiTurns:game.aiTurns,consecutivePasses:game.consecutivePasses,
      captures:game.captures,last:game.last},
    replay:game.replay??[],
    evaluations:game.diagnosticEvaluations??[],
    result:game.result??null,
  };
}
export function formatDiagnosticData(game:GameState,size:BoardSize,engineBackend:string):string {
  return JSON.stringify(buildDiagnosticData(game,size,engineBackend),null,2);
}
