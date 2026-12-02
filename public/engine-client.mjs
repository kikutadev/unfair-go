/** Only the worker protocol lives here. Board/turn rules stay outside this module. */
export class EngineClient {
    createWorker;
    worker = null;
    nextId = 0;
    pending = new Map();
    onWorkerError = () => { };
    onProgress = () => { };
    constructor(createWorker) {
        this.createWorker = createWorker;
    }
    restart(onWorkerError, onProgress = () => { }) {
        this.onWorkerError = onWorkerError;
        this.onProgress = onProgress;
        const previous = this.worker;
        this.worker = null;
        previous?.terminate();
        this.rejectPending('解析を取り消しました');
        const worker = this.createWorker();
        this.worker = worker;
        worker.onmessage = (event) => {
            // Late messages from a replaced worker may never resolve a newer request.
            if (this.worker !== worker)
                return;
            const { id, ok, error, progress, ...data } = event.data;
            const request = this.pending.get(id);
            if (!request)
                return;
            if (typeof progress === 'string') {
                this.onProgress(progress);
                return;
            }
            this.pending.delete(id);
            if (ok)
                request.resolve(data);
            else
                request.reject(new Error(error || 'AI解析に失敗'));
        };
        worker.onerror = () => this.failWorker(worker, 'AIワーカーを読み込めません');
    }
    call(payload, timeoutMs = payload.type === 'init' ? 90000 : 60000) {
        if (!this.worker)
            return Promise.reject(new Error('AIワーカーが未起動です'));
        return new Promise((resolve, reject) => {
            const id = ++this.nextId;
            const worker = this.worker;
            const timer = setTimeout(() => this.failWorker(worker, payload.type === 'init' ? 'AIの起動が時間切れになりました。再試行してください。'
                : 'AIの応答が途切れました。再試行してください。'), timeoutMs);
            this.pending.set(id, {
                resolve: value => { clearTimeout(timer); resolve(value); },
                reject: error => { clearTimeout(timer); reject(error); },
            });
            try {
                worker.postMessage({ id, ...payload });
            }
            catch (error) {
                this.pending.get(id)?.reject(error instanceof Error ? error : new Error(String(error)));
                this.pending.delete(id);
            }
        });
    }
    failWorker(worker, message) {
        if (this.worker !== worker)
            return;
        this.worker = null;
        worker.terminate();
        this.rejectPending(message);
        this.onWorkerError();
    }
    rejectPending(message) {
        for (const request of this.pending.values())
            request.reject(new Error(message));
        this.pending.clear();
    }
}
