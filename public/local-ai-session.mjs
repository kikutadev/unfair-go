import { EngineClient } from './engine-client.mjs';
const INITIAL_PHASE = '計算エンジンの起動待ち';
/** The AI runs locally in a browser Worker. This owns its startup state only. */
export class LocalAiSession {
    changed;
    engine;
    loadId = 0;
    status = {
        ready: false, loading: false, backend: '未起動', phase: INITIAL_PHASE, failure: '',
    };
    constructor(createWorker, changed) {
        this.changed = changed;
        this.engine = new EngineClient(createWorker);
    }
    async load(size) {
        const id = ++this.loadId;
        Object.assign(this.status, {
            ready: false, loading: true, backend: '未起動', phase: INITIAL_PHASE, failure: '',
        });
        this.changed(false);
        try {
            this.engine.restart(() => {
                if (id !== this.loadId)
                    return;
                this.status.ready = false;
                this.status.failure = 'AIワーカーを読み込めません';
                this.changed(false);
            }, phase => {
                if (id !== this.loadId)
                    return;
                this.status.phase = phase;
                this.changed(true);
            });
            const info = await this.engine.call({ type: 'init', boardSize: size });
            if (id !== this.loadId)
                return false;
            this.status.ready = true;
            this.status.backend = info.backend;
            this.status.failure = '';
            return true;
        }
        catch (error) {
            if (id !== this.loadId)
                return false;
            const message = error instanceof Error ? error.message : String(error);
            if (!message.includes('取り消しました'))
                this.status.failure = message;
            return false;
        }
        finally {
            if (id === this.loadId) {
                this.status.loading = false;
                this.changed(false);
            }
        }
    }
}
