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

    function check() {
        fetch('/ota/version', { cache: 'no-store' })
            .then((r) => r.json())
            .then((board) => fetch('https://raw.githubusercontent.com/' + board.repo + '/firmware_prod/version.json',
                { cache: 'no-store' }).then((r) => r.json()).then((latest) => [board, latest]))
            .then(([board, latest]) => {
                if (!isNewer(latest.firmware, board.firmware)) return;
                const bar = document.getElementById('version-update-banner') || plainBar();
                const label = bar.getAttribute('data-update-label') || 'Firmware';
                const text = bar.querySelector('[data-update-text]');
                if (text) text.textContent = label + ' ' + latest.firmware + ' is available.';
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
