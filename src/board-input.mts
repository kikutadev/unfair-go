import type {BoardSize} from './types.mjs';

const ARROWS=['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'];

/** A keyboard cursor can never leave the board, even at its edges. */
export function moveBoardCursor(current:number,size:BoardSize,key:string):number {
  if(!ARROWS.includes(key))return current;
  if(current<0||current>=size*size)current=Math.floor(size*size/2);
  const x=current%size,y=Math.floor(current/size);
  const dx=key==='ArrowRight'?1:key==='ArrowLeft'?-1:0;
  const dy=key==='ArrowDown'?1:key==='ArrowUp'?-1:0;
  return Math.max(0,Math.min(size-1,y+dy))*size
    +Math.max(0,Math.min(size-1,x+dx));
}

/** Keep board input separate from legal moves, AI, and rendering. */
export class BoardInput {
  index=-1;

  constructor(
    private readonly size:()=>BoardSize,
    private readonly play:(point:number)=>void,
    private readonly redraw:()=>void,
  ){}

  reset():void {this.index=-1;}

  bind(board:HTMLElement|SVGSVGElement,handicapBoard:HTMLElement|SVGSVGElement):void {
    board.addEventListener('click',event=>this.selectFromClick(event));
    handicapBoard.addEventListener('click',event=>this.selectFromClick(event));
    board.addEventListener('keydown',event=>{
      const key=(event as KeyboardEvent).key;
      if(ARROWS.includes(key)){
        event.preventDefault();
        this.index=moveBoardCursor(this.index,this.size(),key);
        this.redraw();
      }else if(key==='Enter'||key===' '){
        event.preventDefault();
        if(this.index<0||this.index>=this.size()*this.size())
          this.index=Math.floor(this.size()*this.size()/2);
        this.play(this.index);
      }
    });
    board.addEventListener('blur',()=>{
      if(this.index<0)return;
      this.index=-1;
      this.redraw();
    });
  }

  private selectFromClick(event:Event):void {
    const target=event.target;
    if(!(target instanceof Element))return;
    const point=target.closest<SVGElement>('[data-pos]');
    if(!point)return;
    const index=Number(point.dataset.pos);
    if(Number.isInteger(index)&&index>=0&&index<this.size()*this.size())this.play(index);
  }
}
