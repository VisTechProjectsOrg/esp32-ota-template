// Optional: a bar under your page header when GitHub has newer firmware than the board.
// Include ota_config.js first, then this file, on your main page, and give your header
// (or the element the bar should follow) data-update-anchor, or it goes after <header>.
//
// The phone asks GitHub, not the board: it works whenever the phone has internet,
// including over mobile data while joined to the board's own access point. With no
// internet it stays silent.
(function () {
    // 0.2.0 > 0.1.41: compare dotted numbers part by part.
    function isNewer(candidate, current) {
        const a = String(candidate).split('.').map(Number);
        const b = String(current).split('.').map(Number);
        for (let i = 0; i < Math.max(a.length, b.length); i++) {
            const d = (a[i] || 0) - (b[i] || 0);
            if (d) return d > 0;
        }
        return false;
    }

    function showBar(message) {
        if (document.getElementById('update-notice-bar')) return;
        const bar = document.createElement('div');
        bar.id = 'update-notice-bar';
        bar.style.cssText = 'display:flex;flex-wrap:wrap;gap:6px 14px;align-items:center;justify-content:center;' +
            'padding:8px 16px;background:#1e40af;color:#fff;font-weight:600;animation:update-notice-in .3s ease';
        const text = document.createElement('span');
        text.textContent = message;
        const link = document.createElement('a');
        link.href = '/update_firmware';
        link.textContent = 'Update';
        link.style.cssText = 'padding:4px 14px;border-radius:6px;background:#fff;color:#1e40af;text-decoration:none';
        bar.append(text, link);
        const style = document.createElement('style');
        style.textContent = '@keyframes update-notice-in{from{opacity:0;transform:translateY(-100%)}to{opacity:1;transform:none}}';
        document.head.append(style);
        const anchor = document.querySelector('[data-update-anchor]') || document.querySelector('header, nav');
        if (anchor) anchor.insertAdjacentElement('afterend', bar);
        else document.body.prepend(bar);
    }

    function check() {
        Promise.all([
            fetch('/get_config', { cache: 'no-store' }).then((r) => r.json()),
            fetch(OTA_CONFIG.GITHUB_BASE_URL + OTA_CONFIG.VERSION_JSON, { cache: 'no-store' }).then((r) => r.json()),
        ]).then(([device, latest]) => {
            // Firmware first; once it is current, the SPIFFS files can still be behind.
            if (isNewer(latest.firmware, device.version_firmware)) showBar('Firmware ' + latest.firmware + ' is available.');
            else if (isNewer(latest.spiffs, device.version_spiffs)) showBar('New web files (' + latest.spiffs + ') are available.');
        }).catch(() => { }); // offline: try again next hour
    }

    document.addEventListener('DOMContentLoaded', () => {
        setTimeout(check, 3000);
        setInterval(check, 60 * 60 * 1000);
    });
})();
