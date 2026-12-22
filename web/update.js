// Firmware update page, served at /update_firmware. Everything it needs comes from the
// board's /ota/version (version, project, repo) and GitHub's firmware_prod branch.

let board = null;   // /ota/version
let latest = null;  // GitHub's version.json

// 0.2.10 > 0.2.9: compare dotted numbers part by part. A local "dev" build counts as 0.
function isNewer(candidate, current) {
    const a = String(candidate).split('.').map(Number);
    const b = String(current).split('.').map((n) => Number(n) || 0);
    for (let i = 0; i < Math.max(a.length, b.length); i++) {
        const d = (a[i] || 0) - (b[i] || 0);
        if (d) return d > 0;
    }
    return false;
}

function releaseUrl(path) {
    return 'https://raw.githubusercontent.com/' + board.repo + '/firmware_prod/' + path;
}

// Console version banner: project, commit, branch.
function logVersionBanner(v) {
    if (!v.commit || !v.branch) return;
    const colour = v.branch === 'dev' ? '#f97316' : v.branch === 'staging' ? '#3b82f6' : '#8b5cf6';
    console.log('%c ' + v.project + ' %c ' + v.commit + ' %c ' + v.branch + ' ',
        'background:#10b981; color:white; padding:2px 6px; border-radius:3px 0 0 3px;',
        'background:#6b7280; color:white; padding:2px 6px;',
        'background:' + colour + '; color:white; padding:2px 6px; border-radius:0 3px 3px 0;');
}

document.addEventListener('DOMContentLoaded', () => {
    const $ = (id) => document.getElementById(id);
    const dropArea = $('drop-area');
    const fileInput = $('file_input');
    const progressBar = $('progress_bar');
    const progressBox = $('progress_container');
    const statusText = $('status');
    const updateBtn = $('githubUpdate');
    let uploading = false;

    fileInput.addEventListener('click', () => { fileInput.value = ''; });
    dropArea.addEventListener('click', () => fileInput.click());
    dropArea.addEventListener('dragover', (e) => { e.preventDefault(); dropArea.classList.add('dragover'); });
    dropArea.addEventListener('dragleave', () => dropArea.classList.remove('dragover'));
    dropArea.addEventListener('drop', (e) => {
        e.preventDefault();
        dropArea.classList.remove('dragover');
        upload(e.dataTransfer.files[0]);
    });
    fileInput.addEventListener('change', () => upload(fileInput.files[0]));

    updateBtn.addEventListener('click', () => {
        if (!latest || updateBtn.disabled) return;
        updateBtn.disabled = true;
        statusText.textContent = 'Downloading firmware ' + latest.firmware + ' from GitHub...';
        progressBox.style.display = 'block';
        progressBar.style.width = '0%';
        fetch(releaseUrl('build/firmware.bin'), { cache: 'no-store' })
            .then((r) => (r.ok ? r.blob() : Promise.reject(new Error('GitHub answered ' + r.status))))
            .then((blob) => upload(new File([blob], 'firmware.bin', { type: 'application/octet-stream' })))
            .catch((err) => {
                statusText.textContent = 'Could not download the firmware: ' + err.message;
                updateBtn.disabled = false;
            });
    });

    function upload(file) {
        if (uploading || !file) return;
        progressBox.style.display = 'block';
        progressBar.style.width = '0%';
        progressBar.classList.remove('error');
        if (!file.name.toLowerCase().endsWith('.bin')) {
            statusText.textContent = 'Only firmware .bin files can be installed.';
            return;
        }
        uploading = true;
        statusText.textContent = 'Installing ' + file.name + '...';

        const xhr = new XMLHttpRequest();
        xhr.open('POST', '/update');
        xhr.upload.onprogress = (e) => { progressBar.style.width = Math.round((e.loaded / e.total) * 100) + '%'; };
        xhr.onload = () => {
            uploading = false;
            if (xhr.status === 200 && xhr.responseText === 'OK') {
                progressBar.style.width = '100%';
                statusText.textContent = '';
                waitForRestart();
            } else {
                statusText.textContent = xhr.status === 400
                    ? 'That file is not a firmware for this board.'
                    : 'The update failed - the board is still running its old firmware. Try again.';
                progressBar.style.width = '0%';
                progressBar.classList.add('error');
                updateBtn.disabled = !latest || !isNewer(latest.firmware, board ? board.firmware : '0');
            }
        };
        xhr.onerror = () => {
            uploading = false;
            statusText.textContent = 'The upload was cut off - the board is still running its old firmware.';
            progressBar.style.width = '0%';
            progressBar.classList.add('error');
        };
        const form = new FormData();
        form.append('update', file, file.name);
        xhr.send(form);
    }

    // One popup at a time. buttons: [{label, href, primary}] - every button leads somewhere.
    function showModal(type, title, message, buttons) {
        document.querySelectorAll('.modal-backdrop').forEach((b) => b.remove());
        const backdrop = document.createElement('div');
        backdrop.className = 'modal-backdrop';
        const box = document.createElement('div');
        box.className = 'modal-box ' + type;
        const h = document.createElement('h3');
        h.textContent = title;
        const p = document.createElement('p');
        p.textContent = message;
        box.append(h, p);
        if (type === 'waiting') {
            const spin = document.createElement('div');
            spin.className = 'spinner';
            box.append(spin);
        }
        (buttons || []).forEach((b) => {
            const a = document.createElement('a');
            a.className = 'modal-btn' + (b.primary ? ' primary' : '');
            a.href = b.href;
            a.textContent = b.label;
            box.append(a);
        });
        backdrop.append(box);
        document.body.append(backdrop);
        const first = box.querySelector('a');
        if (first) first.focus();
    }

    // The board restarts about 3 s after it accepts an update. Wait that out, then ask
    // every 2 s until it answers again.
    function waitForRestart() {
        showModal('waiting', 'Restarting...', 'This usually takes 5 to 10 seconds.');
        const started = Date.now();
        const nav = [{ label: 'Home page', href: '/', primary: true }, { label: 'Back to updates', href: '/update_firmware' }];
        function ask() {
            const ctl = new AbortController();
            const timer = setTimeout(() => ctl.abort(), 1800);
            fetch('/ota/version', { cache: 'no-store', signal: ctl.signal })
                .then((r) => (r.ok ? r.json() : Promise.reject()))
                .then((v) => {
                    // notice.js on the project's pages then knows this browser saw the update
                    localStorage.setItem('otaSeenFirmware:' + location.host, v.firmware);
                    showModal('success', 'Update successful', 'The board is back, running firmware ' + v.firmware + '.', nav);
                })
                .catch(() => {
                    if (Date.now() - started > 60000) {
                        showModal('error', 'The board has not come back yet',
                            'It may still be starting, or it came up on a different network.', nav);
                    } else {
                        setTimeout(ask, 2000);
                    }
                })
                .finally(() => clearTimeout(timer));
        }
        setTimeout(ask, 5000);
    }

    fetch('/ota/version', { cache: 'no-store' })
        .then((r) => r.json())
        .then((v) => {
            board = v;
            logVersionBanner(v);
            $('versionInfo').textContent = 'Running firmware ' + v.firmware + (v.firmware === 'dev' ? ' (a local build)' : '') + '.';
            return fetch(releaseUrl('version.json'), { cache: 'no-store' }).then((r) => {
                if (r.status === 404) return null; // the project has not published a release yet
                return r.ok ? r.json() : Promise.reject(new Error('GitHub answered ' + r.status));
            });
        })
        .then((g) => {
            if (!g) {
                updateBtn.textContent = 'No release published yet';
                return;
            }
            latest = g;
            if (isNewer(g.firmware, board.firmware)) {
                updateBtn.textContent = 'Update to ' + g.firmware;
                updateBtn.classList.add('update-available');
                updateBtn.disabled = false;
            } else {
                updateBtn.textContent = 'Up to date (' + g.firmware + ' is the latest)';
            }
        })
        .catch(() => {
            if (!board) {
                $('versionInfo').textContent = 'Could not read the board\'s version.';
            }
            updateBtn.textContent = 'No release info - is there internet?';
            updateBtn.classList.add('error');
        });
});
