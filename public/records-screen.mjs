import { loadArchivedMatches, toArchivedReplay } from './match-archive.mjs';
import { matchStats } from './match-stats.mjs';
/** The title's records screen is a read-only view of existing browser storage. */
export function bindRecordsScreen(getLastReplay, playReplay) {
    const element = (id) => document.getElementById(id);
    const title = element('conceptDialog');
    const dialog = element('recordsDialog');
    const list = element('recordsList');
    const status = element('recordsStatus');
    const addRow = (heading, detail, meta, replay) => {
        const row = document.createElement('div');
        row.className = 'records-row';
        const info = document.createElement('div');
        info.className = 'records-row-info';
        const title = document.createElement('strong');
        title.textContent = heading;
        const body = document.createElement('span');
        body.textContent = detail;
        const foot = document.createElement('small');
        foot.textContent = meta;
        info.append(title, body, foot);
        row.append(info);
        if (replay) {
            const button = document.createElement('button');
            button.type = 'button';
            button.textContent = '▶ 再生';
            button.setAttribute('aria-label', heading + 'のリプレイを再生');
            button.addEventListener('click', () => playReplay(replay));
            row.append(button);
        }
        list.append(row);
    };
    const displayDate = (value) => {
        const date = new Date(value);
        return Number.isNaN(date.getTime()) ? '日時不明' : date.toLocaleString('ja-JP', {
            year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
        });
    };
    let requestId = 0;
    async function showHistory() {
        const id = ++requestId;
        const stats = matchStats();
        element('recordsWins').textContent = String(stats.wins);
        element('recordsLosses').textContent = String(stats.losses);
        list.replaceChildren();
        status.textContent = '対局履歴を読み込んでいます…';
        let archived = [];
        let failed = false;
        try {
            archived = await loadArchivedMatches();
        }
        catch {
            failed = true;
        }
        if (!dialog.open || id !== requestId)
            return;
        let shown = 0;
        const last = getLastReplay();
        let lastFound = false;
        for (const match of archived) {
            const replay = toArchivedReplay(match);
            if (last && replay && replay.frames.length === last.frames.length
                && replay.frames.every((frame, i) => frame.board === last.frames[i].board
                    && frame.kind === last.frames[i].kind && frame.label === last.frames[i].label))
                lastFound = true;
            const outcome = match.result.provisional ? '参考採点' : match.result.won ? '勝利' : '敗北';
            const margin = Math.abs(match.result.black - match.result.white).toFixed(1);
            const detail = match.size + '路 · AI ' + (match.visits === 24 ? '普通' : match.visits === 48 ? '強い' : match.visits === 96 ? '最強' : match.visits + '探索')
                + ' · ' + (match.turnMode === 'burst' ? match.perTurn + '連打 ' + match.burstsUsed + '回使用' : '毎ターン' + match.perTurn + '手');
            addRow(outcome + ' · ' + margin + '目差', detail, displayDate(match.endedAt), replay);
            shown++;
        }
        if (last && !lastFound) {
            const result = last.result;
            const outcome = result?.provisional ? '参考採点' : result?.won ? '勝利' : result ? '敗北' : '対局';
            addRow('前回の' + outcome, last.size + '路 · 最終リプレイ', '保存日時なし', last);
            shown++;
        }
        status.textContent = failed ? '一部の保存履歴を読み込めませんでした。' :
            shown ? 'このブラウザに保存されている対局です。' :
                stats.wins + stats.losses ? '勝敗数は残っていますが、再生できる棋譜はありません。' :
                    'まだ対局履歴がありません。';
    }
    element('conceptRecords').addEventListener('click', () => {
        title.close();
        dialog.showModal();
        void showHistory();
    });
    element('recordsClose').addEventListener('click', () => dialog.close());
    dialog.addEventListener('close', () => {
        requestId++;
        if (!title.open)
            title.showModal();
    });
}
