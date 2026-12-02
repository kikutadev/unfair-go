import type {
  EngineEvalReply, EngineEvalRequest, EngineInitReply, EngineInitRequest,
  EngineRequest, EngineSearchReply, EngineSearchRequest,
} from './types.mjs';

type Reply = EngineInitReply | EngineEvalReply | EngineSearchReply;
type PendingRequest = {resolve: (value: Reply) => void; reject: (reason: Error) => void};
type WorkerReply = {id:number;ok?:boolean;error?:string;progress?:string} & Partial<Reply>;

/** Only the worker protocol lives here. Board/turn rules stay outside this module. */
export class EngineClient {
  private worker: Worker | null = null;
  private nextId = 0;
  private pending = new Map<number, PendingRequest>();
  private onWorkerError: () => void = () => {};
  private onProgress: (message: string) => void = () => {};

  constructor(private readonly createWorker: () => Worker) {}

  restart(onWorkerError: () => void, onProgress: (message: string) => void = () => {}): void {
    this.onWorkerError=onWorkerError;
    this.onProgress=onProgress;
    const previous=this.worker;
    this.worker=null;
    previous?.terminate();
    this.rejectPending('解析を取り消しました');
    const worker = this.createWorker();
    this.worker = worker;
    worker.onmessage = (event: MessageEvent<WorkerReply>) => {
      // Late messages from a replaced worker may never resolve a newer request.
      if (this.worker !== worker) return;
      const {id,ok,error,progress,...data} = event.data;
      const request = this.pending.get(id);
      if (!request) return;
      if (typeof progress === 'string') { this.onProgress(progress); return; }
      this.pending.delete(id);
      if (ok) request.resolve(data as Reply);
      else request.reject(new Error(error || 'AI解析に失敗'));
    };
    worker.onerror = () => this.failWorker(worker,'AIワーカーを読み込めません');
  }

  call(payload: EngineInitRequest, timeoutMs?: number): Promise<EngineInitReply>;
  call(payload: EngineEvalRequest, timeoutMs?: number): Promise<EngineEvalReply>;
  call(payload: EngineSearchRequest, timeoutMs?: number): Promise<EngineSearchReply>;
  call(payload: EngineRequest, timeoutMs = payload.type === 'init' ? 90000 : 60000): Promise<Reply> {
    if (!this.worker) return Promise.reject(new Error('AIワーカーが未起動です'));
    return new Promise<Reply>((resolve,reject) => {
      const id = ++this.nextId;
      const worker=this.worker!;
      const timer=setTimeout(()=>this.failWorker(worker,
        payload.type==='init' ? 'AIの起動が時間切れになりました。再試行してください。'
          : 'AIの応答が途切れました。再試行してください。'),timeoutMs);
      this.pending.set(id,{
        resolve: value=>{clearTimeout(timer);resolve(value);},
        reject: error=>{clearTimeout(timer);reject(error);},
      });
      try { worker.postMessage({id,...payload}); }
      catch (error) {
        this.pending.get(id)?.reject(error instanceof Error ? error : new Error(String(error)));
        this.pending.delete(id);
      }
    });
  }

  private failWorker(worker: Worker, message: string): void {
    if (this.worker !== worker) return;
    this.worker=null;
    worker.terminate();
    this.rejectPending(message);
    this.onWorkerError();
  }

  private rejectPending(message: string): void {
    for (const request of this.pending.values()) request.reject(new Error(message));
    this.pending.clear();
  }
}
