// Optional "new firmware" bar for a project's own pages: <script src="/ota/notice.js"></script>
//
// A few seconds after load, then hourly, the browser compares GitHub's latest release with
// the board's firmware. With a newer one it shows a bar with an Update link. The phone asks
// GitHub, not the board, so it works whenever the phone has internet and stays silent
// otherwise.
//
// To style it yourself, put an element with id="version-update-banner" in the page,
// containing an element with data-update-text: the script fills that in and adds the class
// "shown". Elements with data-update-button get the class "update-available". Without
// your own element, a plain bar is placed after <header>, or the element marked
// data-update-anchor. data-update-label on the banner changes "Firmware" in the text.
//
// An important release (tagged with a message starting "important:", see the release
// workflow) also opens a centered dialog with its note: once when it is available, and
// once on the board's page after the board is running it. Local builds ("dev") get no
// dialog.
(function () {
    function isNewer(candidate, current) {
        const a = String(candidate).split('.').map(Number);
        const b = String(current).split('.').map((n) => Number(n) || 0);
        for (let i = 0; i < Math.max(a.length, b.length); i++) {
            const d = (a[i] || 0) - (b[i] || 0);
            if (d) return d > 0;
        }
        return false;
    }

    function plainBar() {
        const bar = document.createElement('div');
        bar.id = 'version-update-banner';
        bar.style.cssText = 'display:flex;flex-wrap:wrap;gap:6px 14px;align-items:center;justify-content:center;' +
            'padding:8px 16px;background:#1e40af;color:#fff;font-weight:600';
        const text = document.createElement('span');
        text.setAttribute('data-update-text', '');
        const link = document.createElement('a');
        link.href = '/update_firmware';
        link.textContent = 'Update';
        link.style.cssText = 'padding:4px 14px;border-radius:6px;background:#fff;color:#1e40af;text-decoration:none';
        bar.append(text, link);
        const anchor = document.querySelector('[data-update-anchor]') || document.querySelector('header, nav');
        if (anchor) anchor.insertAdjacentElement('afterend', bar);
        else document.body.prepend(bar);
        return bar;
    }

    // Last firmware this browser saw on this board. update.js sets it too, so an update
    // made from this browser does not get a second "Updated to" dialog.
    const seenKey = 'otaSeenFirmware:' + location.host;
    let dialogShown = false;

    function addDialogStyle() {
        if (document.getElementById('ota-dialog-style')) return;
        const style = document.createElement('style');
        style.id = 'ota-dialog-style';
        style.textContent =
            '.ota-dialog-overlay{position:fixed;inset:0;z-index:1000;display:flex;align-items:center;' +
            'justify-content:center;padding:20px;background:rgba(0,0,0,.5);opacity:0;transition:opacity .3s ease}' +
            '.ota-dialog-overlay.shown{opacity:1}' +
            '.ota-dialog{background:#fff;color:#1f2937;border-radius:12px;padding:24px;max-width:400px;width:100%;' +
            'text-align:center;font-family:sans-serif;transform:scale(.97);transition:transform .3s ease}' +
            '.ota-dialog-overlay.shown .ota-dialog{transform:none}' +
            '.ota-dialog h3{margin:0 0 10px;color:#1e40af}.ota-dialog p{margin:0 0 18px;line-height:1.5}' +
            '.ota-dialog a,.ota-dialog button{display:inline-block;margin:6px;padding:10px 18px;border-radius:10px;' +
            'border:1px solid #c9ced6;background:#f3f4f6;color:#1f2937;font:600 15px sans-serif;' +
            'text-decoration:none;cursor:pointer;transition:filter .15s ease}' +
            '.ota-dialog .primary{background:#1e40af;border-color:#1e40af;color:#fff}' +
            '@media (hover:hover){.ota-dialog a:hover,.ota-dialog button:hover{filter:brightness(.94)}}' +
            '.ota-dialog :focus{outline:none}.ota-dialog :focus-visible{outline:2px solid #1e40af;outline-offset:2px}' +
            '@media (prefers-reduced-motion:reduce){.ota-dialog-overlay,.ota-dialog{transition:none}}';
        document.head.append(style);
    }

    // buttons: [{label, href, primary}]; a button without href closes the dialog.
    function showDialog(title, note, buttons) {
        if (dialogShown) return;
        dialogShown = true;
        addDialogStyle();
        const overlay = document.createElement('div');
        overlay.className = 'ota-dialog-overlay';
        const box = document.createElement('div');
        box.className = 'ota-dialog';
        box.setAttribute('role', 'dialog');
        box.setAttribute('aria-modal', 'true');
        const h = document.createElement('h3');
        h.textContent = title;
        box.append(h);
        if (note) {
            const p = document.createElement('p');
            p.textContent = note;
            box.append(p);
        }
        const returnFocus = document.activeElement;
        const bodyOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';

        function close() {
            document.removeEventListener('keydown', onKey, true);
            overlay.classList.remove('shown');
            setTimeout(() => {
                overlay.remove();
                document.body.style.overflow = bodyOverflow;
            }, 300);
            if (returnFocus && returnFocus.focus) returnFocus.focus();
        }
        function onKey(e) {
            if (e.key === 'Escape') {
                e.stopPropagation();
                close();
            }
        }

        let primary = null;
        buttons.forEach((b) => {
            const el = document.createElement(b.href ? 'a' : 'button');
            if (b.href) {
                el.href = b.href;
            } else {
                el.type = 'button';
                el.addEventListener('click', close);
            }
            if (b.primary) {
                el.className = 'primary';
                primary = el;
            }
            el.textContent = b.label;
            box.append(el);
        });
        overlay.append(box);
        overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
        document.addEventListener('keydown', onKey, true);
        document.body.append(overlay);
        overlay.offsetWidth; // start the fade from the hidden state
        overlay.classList.add('shown');
        (primary || box.querySelector('a, button')).focus();
    }

    function check() {
        fetch('/ota/version', { cache: 'no-store' })
            .then((r) => r.json())
            .then((board) => fetch('https://raw.githubusercontent.com/' + board.repo + '/firmware_prod/version.json',
                { cache: 'no-store' }).then((r) => r.json()).then((latest) => [board, latest]))
            .then(([board, latest]) => {
                const important = latest.important; // {firmware, note} of the newest important release
                const seen = localStorage.getItem(seenKey);
                localStorage.setItem(seenKey, board.firmware);
                const pageBar = document.getElementById('version-update-banner');
                const pageLabel = (pageBar && pageBar.getAttribute('data-update-label')) || 'Firmware';
                if (important && board.firmware !== 'dev') {
                    if (isNewer(important.firmware, board.firmware)) {
                        showDialog(pageLabel + ' ' + latest.firmware + ' is available.', important.note,
                            [{ label: 'Later' }, { label: 'Update', href: '/update_firmware', primary: true }]);
                    } else if (seen && seen !== board.firmware && seen !== 'dev' && isNewer(important.firmware, seen)) {
                        showDialog('Updated to ' + pageLabel.toLowerCase() + ' ' + board.firmware + '.', important.note,
                            [{ label: 'OK', primary: true }]);
                    }
                }
                if (!isNewer(latest.firmware, board.firmware)) return;
                const bar = pageBar || plainBar();
                const text = bar.querySelector('[data-update-text]');
                if (text) text.textContent = pageLabel + ' ' + latest.firmware + ' is available.';
                bar.classList.add('shown');
                document.querySelectorAll('[data-update-button]').forEach((b) => b.classList.add('update-available'));
            })
            .catch(() => { }); // offline: try again next hour
    }

    document.addEventListener('DOMContentLoaded', () => {
        setTimeout(check, 3000);
        setInterval(check, 60 * 60 * 1000);
    });
})();
