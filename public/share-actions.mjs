import { shareText, makeSharePng } from './share-image.mjs';
const $ = (id) => document.getElementById(id);
/** Browser-specific exporting lives here, never in the match controller. */
export function bindShareActions(current) {
    const image = () => { const { game, size } = current(); return makeSharePng(game, size); };
    const fail = (id, message) => { $(id).textContent = message; };
    $('imageSave').addEventListener('click', () => {
        if (!current().game.result)
            return;
        try {
            const url = URL.createObjectURL(image());
            const anchor = document.createElement('a');
            anchor.href = url;
            anchor.download = '反則囲碁-対局結果.png';
            document.body.appendChild(anchor);
            anchor.click();
            anchor.remove();
            setTimeout(() => URL.revokeObjectURL(url), 60000);
        }
        catch {
            fail('imageSave', '保存失敗');
        }
    });
    $('imageCopy').addEventListener('click', async () => {
        if (!current().game.result)
            return;
        try {
            if (!navigator.clipboard?.write || typeof ClipboardItem === 'undefined')
                throw new Error('画像コピー非対応');
            // Encode before the first await to preserve Safari user activation.
            const item = new ClipboardItem({ 'image/png': image() });
            await navigator.clipboard.write([item]);
            $('imageCopy').textContent = 'コピー済み';
        }
        catch {
            fail('imageCopy', 'コピー不可');
        }
    });
    $('share').addEventListener('click', async () => {
        const { game } = current();
        if (!game.result)
            return;
        const text = shareText(game, location.href);
        try {
            if (navigator.share) {
                const file = new File([image()], '反則囲碁-対局結果.png', { type: 'image/png' });
                if (navigator.canShare?.({ files: [file] }))
                    await navigator.share({ title: '反則囲碁。', text, files: [file] });
                else
                    await navigator.share({ title: '反則囲碁。', text });
            }
            else if (navigator.clipboard?.writeText) {
                await navigator.clipboard.writeText(text);
                $('share').textContent = '文面コピー済み';
            }
            else
                fail('share', '共有不可');
        }
        catch (error) {
            if (!(error instanceof DOMException && error.name === 'AbortError'))
                fail('share', '共有失敗');
        }
    });
}
