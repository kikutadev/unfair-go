import { BLACK, boardKey } from './rules.mjs';
import { plausibleEvaluation } from './situation.mjs';
import { captureEvaluation } from './diagnostics.mjs';
/** Coordinates one local KataGo evaluation at a time; never chooses a white move. */
export class SituationRefresher {
    hooks;
    komi;
    active = false;
    queued = false;
    constructor(hooks, komi) {
        this.hooks = hooks;
        this.komi = komi;
    }
    clearQueued() { this.queued = false; }
    async refresh(forceSnapshot = false) {
        const { game, size, ready } = this.hooks.context();
        if (!ready || !game || ['setup', 'ai', 'scoring', 'done'].includes(game.mode))
            return;
        const key = boardKey(game.board);
        if (game.situation?.key === key
            && (!game.ownershipView || game.situation.ownership?.length === size * size)) {
            if (forceSnapshot)
                game.displaySituation = game.situation;
            this.hooks.render();
            return;
        }
        if (this.active) {
            this.queued = true;
            return;
        }
        this.active = true;
        const generation = game.generation;
        try {
            const data = await this.hooks.engine.call({
                type: 'eval', board: Array.from(game.board), color: BLACK, komi: this.komi,
                includeOwnership: game.ownershipView,
            });
            const current = this.hooks.context();
            if (current.game !== game || game.generation !== generation
                || current.size !== size || ['setup', 'scoring', 'done'].includes(game.mode))
                return;
            if (boardKey(game.board) !== key) {
                this.queued = true;
                return;
            }
            const valid = plausibleEvaluation(data.value, game.bonus, size)
                && (!game.ownershipView || data.ownership?.length === size * size);
            captureEvaluation(game, data.value, valid, valid ? undefined : '評価値・陣地推定が不正');
            this.hooks.save(); // Include rejected diagnostic values in the saved match.
            if (!valid)
                throw new Error('AI評価が異常値のため破棄しました');
            game.situation = { key, value: data.value, ownership: data.ownership, policy: data.policy };
            const snapshot = forceSnapshot || game.mode === 'tutorial' || (game.mode === 'player' && !game.turnPlayed);
            if (snapshot)
                game.displaySituation = game.situation;
            this.hooks.render();
        }
        catch (error) {
            const current = this.hooks.context();
            const message = error instanceof Error ? error.message : String(error);
            if (current.game === game && game.generation === generation && !message.includes('取り消しました')) {
                game.situation = null;
                game.displaySituation = null;
                this.hooks.render();
                this.hooks.error();
            }
        }
        finally {
            this.active = false;
            if (this.queued) {
                this.queued = false;
                const current = this.hooks.context();
                if (current.ready && current.game.mode === 'player')
                    void this.refresh();
            }
        }
    }
}
