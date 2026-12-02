import type {BoardSize,GameState} from './types.mjs';
import {BLACK,WHITE} from './rules.mjs';
import {renderBoardMarkup} from './board-view.mjs';
import {stoneImpact,captureBurst,burstStart,comboBurst,bombBurst,convertBurst,freezeBurst,popup,clearEffects,setEffectTarget} from './effects.mjs';

/** Exact post-action board; no KataGo estimates or reconstructed moves. */
export type ReplayKind='start'|'stone'|'burst'|'combo'|'power'|'freeze'|'pass'|'scoring'|'result';
export interface ReplayFrame {
  board:string; kind:ReplayKind; label:string;
  point?:number; color?:1|2; captured?:number[]; power?:'bomb'|'convert'|'drop'; combo?:number;
}
export interface ReplayData {size:BoardSize; frames:ReplayFrame[]; result?:{black:number;white:number;won:boolean;provisional?:boolean};}
const LAST_REPLAY='unfair-go-last-replay-v1';
const LIMIT=1800;
export const encodeBoard=(board:Uint8Array)=>Array.from(board).join('');
export const decodeBoard=(data:string)=>Uint8Array.from(data,Number);

export function addReplayFrame(game:GameState,kind:ReplayKind,label:string,extras:Partial<Omit<ReplayFrame,'board'|'kind'|'label'>>={}) {
  if(!game.replay || game.replay.length>=LIMIT)return;
  game.replay.push({board:encodeBoard(game.board),kind,label,...extras});
}
export function validReplay(input:unknown):input is ReplayData {
  if(!input || typeof input!=='object')return false;
  const data=input as Partial<ReplayData>;
  if(![9,13,19].includes(data.size as number)||!Array.isArray(data.frames)||!data.frames.length||data.frames.length>LIMIT)return false;
  const n=(data.size as number)**2;
  return data.frames.every(f=>f && typeof f.board==='string' && f.board.length===n && /^[012]+$/.test(f.board)
    && ['start','stone','burst','combo','power','freeze','pass','scoring','result'].includes(f.kind)
    && typeof f.label==='string' && f.label.length<=140
    && (f.point===undefined || (Number.isInteger(f.point)&&f.point>=-1&&f.point<n))
    && (f.color===undefined || f.color===BLACK || f.color===WHITE)
    && (f.captured===undefined || (Array.isArray(f.captured)&&f.captured.every(p=>Number.isInteger(p)&&p>=0&&p<n)))
    && (f.combo===undefined || (Number.isInteger(f.combo)&&f.combo>=1&&f.combo<=5)));
}
export function loadLastReplay():ReplayData|null {
  try {const data:unknown=JSON.parse(localStorage.getItem(LAST_REPLAY)||'null');return validReplay(data)?data:null;}
  catch{return null;}
}
export function archiveReplay(data:ReplayData) {
  if(!validReplay(data))return;
  try {localStorage.setItem(LAST_REPLAY,JSON.stringify(data));}catch { /* Storage is optional. */ }
}

/** Isolated playback: never writes to or changes the actual GameState. */
export class ReplayPlayer {
  private data:ReplayData|null=null;
  private game:GameState|null=null;
  private cursor=0;
  private running=false;
  private timer:ReturnType<typeof setTimeout>|null=null;
  private speed=1;
  private readonly $=(id:string)=>document.getElementById(id)!;

  constructor(){
    const click=(id:string,handler:()=>void)=>this.$(id).addEventListener('click',handler);
    click('replayClose',()=>this.close());
    click('replayPlay',()=>this.toggle());
    click('replayPrev',()=>this.seek(this.cursor-1));
    click('replayNext',()=>this.seek(this.cursor+1,true));
    click('replayHighlights',()=>this.nextHighlight());
    this.$('replaySeek').addEventListener('input',()=>this.seek(Number((this.$('replaySeek') as HTMLInputElement).value)));
    this.$('replaySpeed').addEventListener('change',()=>{this.speed=Number((this.$('replaySpeed') as HTMLSelectElement).value);if(this.running)this.schedule();});
    (this.$('replayDialog') as HTMLDialogElement).addEventListener('close',()=>this.close());
    this.$('replayDialog').addEventListener('keydown',event=>{
      if(event.key==='ArrowRight'){event.preventDefault();this.seek(this.cursor+1);}
      if(event.key==='ArrowLeft'){event.preventDefault();this.seek(this.cursor-1);}
      if(event.key===' ' && !(event.target instanceof HTMLButtonElement)){event.preventDefault();this.toggle();}
    });
  }

  open(data:ReplayData,game:GameState) {
    if(!validReplay(data))return;
    this.close();this.data=data;this.game=game;
    this.cursor=0;this.speed=1;
    (this.$('replaySpeed') as HTMLSelectElement).value='1';
    (this.$('replaySeek') as HTMLInputElement).max=String(data.frames.length-1);
    (this.$('replayDialog') as HTMLDialogElement).showModal();
    setEffectTarget(true);
    this.draw(false);
    this.running=true;this.schedule();
  }
  close() {
    this.pause();this.data=null;this.game=null;
    setEffectTarget(true);clearEffects();setEffectTarget(false);
    const dialog=this.$('replayDialog') as HTMLDialogElement;
    if(dialog.open)dialog.close();
  }
  private pause(){this.running=false;if(this.timer!==null)clearTimeout(this.timer);this.timer=null;this.$('replayPlay').textContent='▶ 再生';}
  private toggle(){if(!this.data)return;if(this.running){this.pause();return;}if(this.cursor>=this.data.frames.length-1)this.cursor=0;this.running=true;this.draw(false);this.schedule();}
  private schedule() {
    if(this.timer!==null)clearTimeout(this.timer);
    if(!this.data||!this.running)return;
    if(this.cursor>=this.data.frames.length-1){this.pause();return;}
    const upcoming=this.data.frames[this.cursor+1];
    const dramatic=upcoming.kind==='burst'||upcoming.kind==='combo'||upcoming.kind==='result'||(upcoming.captured?.length??0)>=3;
    const delay=(dramatic?1120:upcoming.kind==='stone'?380:630)/this.speed;
    this.$('replayPlay').textContent='Ⅱ 一時停止';
    this.timer=setTimeout(()=>{this.cursor++;this.draw(true);this.schedule();},delay);
  }
  private seek(index:number,animate=false){if(!this.data)return;this.pause();this.cursor=Math.min(Math.max(index,0),this.data.frames.length-1);this.draw(animate);}
  private nextHighlight(){if(!this.data)return;const start=this.cursor;const interesting=(f:ReplayFrame)=>['burst','combo','power','freeze','result'].includes(f.kind)||(f.captured?.length??0)>=2;
    const next=this.data.frames.findIndex((f,i)=>i>start&&interesting(f));this.seek(next===-1?this.data.frames.findIndex(interesting):next,true);}
  private draw(animate:boolean){
    if(!this.data||!this.game)return;
    const frame=this.data.frames[this.cursor],board=decodeBoard(frame.board);
    const visual:GameState={...this.game,board,mode:'done',last:frame.point??-1,preview:-1,hints:[],tactic:null,opportunity:null,safetyThreats:[],ownershipView:false,situation:null,deadStones:new Set()};
    this.$('replayBoard').innerHTML=renderBoardMarkup(visual,this.data.size,null);
    this.$('replayTitle').textContent=`${this.data.size}路・対局リプレイ`;
    this.$('replayStep').textContent=`${this.cursor} / ${this.data.frames.length-1}`;
    this.$('replayCaption').textContent=frame.label;
    (this.$('replaySeek') as HTMLInputElement).value=String(this.cursor);
    this.$('replayPrev').toggleAttribute('disabled',this.cursor===0);
    this.$('replayNext').toggleAttribute('disabled',this.cursor===this.data.frames.length-1);
    clearEffects();
    const container=this.$('replayBoardContainer');
    container.classList.remove('replay-punch');
    if(!animate)return;
    if(frame.kind==='burst'||frame.kind==='combo'||frame.kind==='result'||(frame.captured?.length??0)>=2){
      void container.offsetWidth;
      container.classList.add('replay-punch');
    }
    if(frame.kind==='stone'&&frame.point!==undefined&&frame.color){
      stoneImpact(frame.point,this.data.size,frame.color===BLACK?'black':'white');
      if(frame.captured?.length)captureBurst(frame.point,this.data.size,frame.captured,frame.color===BLACK?'white':'black');
    }else if(frame.kind==='burst')burstStart(frame.combo||3);
    else if(frame.kind==='combo')comboBurst(frame.combo||3);
    else if(frame.kind==='power'){
      if(frame.power==='bomb')bombBurst(frame.point??0,this.data.size,frame.captured||[]);
      else if(frame.power==='convert')convertBurst(frame.point??0,this.data.size);
      else if(frame.point!==undefined)stoneImpact(frame.point,this.data.size);
    }else if(frame.kind==='freeze')freezeBurst();
    else if(frame.kind==='result')popup(this.data.result?.won?'AI DEFEATED!':'勝負あり!','burst');
    else if(frame.kind==='pass')popup('パス','capture');
  }
}
