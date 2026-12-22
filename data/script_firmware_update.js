// ESP32 OTA Firmware Update Script
let uploadInProgress = false;
let latestRelease = null; // GitHub's version.json, once fetched

document.addEventListener("DOMContentLoaded", () => {
    document.querySelectorAll('.container').forEach(el => el.classList.add('fade-in'));

    const dropArea = document.getElementById("drop-area");
    const fileInput = document.getElementById("file_input");
    const progressBar = document.getElementById("progress_bar");
    const progressContainer = document.getElementById("progress_container");
    const statusText = document.getElementById("status");
    const btn_firmware = document.getElementById("githubFirmware");
    const btn_spiffs = document.getElementById("githubSPIFFS");
    const versionInfo = document.getElementById("versionInfo");

    fileInput.addEventListener('click', () => fileInput.value = '');
    dropArea.addEventListener("click", () => fileInput.click());

    dropArea.addEventListener("dragover", (e) => {
        e.preventDefault();
        dropArea.classList.add("dragover");
    });

    dropArea.addEventListener("dragleave", () => dropArea.classList.remove("dragover"));

    dropArea.addEventListener("drop", (e) => {
        e.preventDefault();
        dropArea.classList.remove("dragover");
        fileInput.value = "";
        handleUpload(e.dataTransfer.files[0]);
    });

    fileInput.addEventListener("change", () => handleUpload(fileInput.files[0]));

    btn_firmware.addEventListener("click", () => {
        fetchAndUploadFromGitHub(OTA_CONFIG.GITHUB_BASE_URL + OTA_CONFIG.FIRMWARE_BIN, "firmware.bin");
    });

    btn_spiffs.addEventListener("click", () => {
        fetchAndUploadFromGitHub(OTA_CONFIG.GITHUB_BASE_URL + OTA_CONFIG.SPIFFS_BIN, "spiffs.bin");
    });

    function handleUpload(file) {
        if (uploadInProgress) return;

        progressContainer.style.display = "block";
        progressBar.style.width = "0%";
        progressBar.classList.remove("error");
        statusText.textContent = "";
        uploadInProgress = true;

        if (!file || !file.name.endsWith(".bin")) {
            statusText.textContent = "Only .BIN files are allowed.";
            uploadInProgress = false;
            fileInput.value = '';
            return;
        }

        if (!["firmware.bin", "spiffs.bin"].includes(file.name)) {
            statusText.innerHTML = `${file.name} is not valid. Must be firmware.bin or spiffs.bin`;
            uploadInProgress = false;
            fileInput.value = '';
            return;
        }

        const isSPIFFS = file.name.toLowerCase().includes("spiffs");
        statusText.textContent = `Uploading ${isSPIFFS ? "SPIFFS" : "Firmware"}...`;

        const xhr = new XMLHttpRequest();
        xhr.open("POST", "/update");

        xhr.upload.onprogress = (e) => {
            progressBar.style.width = Math.round((e.loaded / e.total) * 100) + "%";
        };

        xhr.onload = () => {
            uploadInProgress = false;
            progressBar.classList.remove("uploading");
            fileInput.value = '';

            if (xhr.status === 200 && xhr.responseText === "OK") {
                progressBar.style.width = "100%";
                waitForRestart(isSPIFFS);
            } else {
                statusText.textContent = "OTA update failed. Please try again.";
                progressBar.style.width = "0%";
                progressBar.classList.add("error");
            }
        };

        xhr.onerror = () => {
            uploadInProgress = false;
            statusText.textContent = "Upload failed (network error)";
            progressBar.style.width = "0%";
            progressBar.classList.add("error");
            fileInput.value = '';
        };

        const form = new FormData();
        form.append("update", file, file.name);
        xhr.send(form);
    }

    function fetchAndUploadFromGitHub(url, name) {
        statusText.textContent = `Fetching ${name} from GitHub...`;
        progressBar.style.width = "0%";
        progressContainer.style.display = "block";

        fetch(url)
            .then(response => {
                if (!response.ok) throw new Error("Failed to fetch " + name);
                return response.blob();
            })
            .then(blob => {
                handleUpload(new File([blob], name, { type: "application/octet-stream" }));
            })
            .catch(err => {
                statusText.textContent = err.message;
                fileInput.value = '';
            });
    }

    // One popup at a time. buttons: [{label, href, primary}] - every button leads somewhere.
    function showModal(type, title, message, buttons) {
        document.querySelectorAll(".modal-backdrop.live").forEach((b) => b.remove());
        const backdrop = document.createElement("div");
        backdrop.classList.add("modal-backdrop", "live");
        const modal = document.createElement("div");
        modal.classList.add("modal-box", type);
        const h = document.createElement("h3");
        h.textContent = title;
        const p = document.createElement("p");
        p.textContent = message;
        modal.append(h, p);
        if (type === "waiting") {
            const spin = document.createElement("div");
            spin.className = "spinner";
            modal.append(spin);
        }
        (buttons || []).forEach((b) => {
            const a = document.createElement("a");
            a.className = "modal-btn" + (b.primary ? " primary" : "");
            a.href = b.href;
            a.textContent = b.label;
            modal.append(a);
        });
        backdrop.append(modal);
        document.body.append(backdrop);
        const first = modal.querySelector("a");
        if (first) first.focus();
    }

    // The board restarts about 3 s after it accepts an update. Wait it out, then ask every
    // 2 s until it answers again, and say so once it does.
    function waitForRestart(wasSPIFFS) {
        showModal("waiting", "Restarting the device...", "This usually takes 5 to 10 seconds.");
        const started = Date.now();
        const nav = [{ label: "Home page", href: "/", primary: true }, { label: "Back to updates", href: "/update_firmware" }];

        function ask() {
            const ctl = new AbortController();
            const timer = setTimeout(() => ctl.abort(), 1800);
            fetch("/get_config", { cache: "no-store", signal: ctl.signal })
                .then((r) => (r.ok ? r.json() : Promise.reject()))
                .then((c) => {
                    // Firmware first, then SPIFFS: if that is still behind, go straight on.
                    if (!wasSPIFFS && latestRelease && c.version_spiffs !== latestRelease.spiffs) {
                        showModal("success", "Firmware updated",
                            "Next, SPIFFS (" + latestRelease.spiffs + "). Taking you back to the update page...",
                            [{ label: "Update SPIFFS", href: "/update_firmware", primary: true }]);
                        setTimeout(() => { location.href = "/update_firmware"; }, 2500);
                        return;
                    }
                    showModal("success", "Update successful",
                        "The device is back, running firmware " + c.version_firmware + " with SPIFFS " + c.version_spiffs + ".", nav);
                })
                .catch(() => {
                    if (Date.now() - started > 60000) {
                        showModal("error", "The device has not come back yet",
                            "It may still be starting, or it came up on a different network.", nav);
                    } else {
                        setTimeout(ask, 2000);
                    }
                })
                .finally(() => clearTimeout(timer));
        }
        setTimeout(ask, 5000);
    }

    // Fetch current device versions and compare with GitHub
    fetch("/get_config")
        .then(res => res.json())
        .then(device => {
            const currentFirmware = device.version_firmware || "0.0";
            const currentSPIFFS = device.version_spiffs || "0.0";
            versionInfo.textContent = `Current Firmware: v${currentFirmware}, SPIFFS: v${currentSPIFFS}`;

            fetch(OTA_CONFIG.GITHUB_BASE_URL + OTA_CONFIG.VERSION_JSON)
                .then(res => res.json())
                .then(github => {
                    latestRelease = github;
                    const githubFirmware = github.firmware || "0.0";
                    const githubSPIFFS = github.spiffs || "0.0";
                    const firmwareNeedsUpdate = currentFirmware !== githubFirmware;
                    const spiffsNeedsUpdate = currentSPIFFS !== githubSPIFFS;

                    if (firmwareNeedsUpdate) {
                        btn_firmware.classList.add("update-available");
                        btn_firmware.disabled = false;
                        btn_firmware.textContent = `Update Firmware to v${githubFirmware}`;
                    } else {
                        btn_firmware.disabled = true;
                        btn_firmware.textContent = `Firmware is Up-to-Date`;
                    }

                    if (spiffsNeedsUpdate) {
                        if (firmwareNeedsUpdate) {
                            btn_spiffs.disabled = true;
                            btn_spiffs.textContent = `Update Firmware first`;
                            btn_spiffs.classList.add("waiting");
                        } else {
                            btn_spiffs.classList.add("update-available");
                            btn_spiffs.disabled = false;
                            btn_spiffs.textContent = `Update SPIFFS to v${githubSPIFFS}`;
                        }
                    } else {
                        btn_spiffs.disabled = true;
                        btn_spiffs.textContent = `SPIFFS is Up-to-Date`;
                    }
                })
                .catch(() => {
                    btn_firmware.textContent = "Firmware check failed";
                    btn_spiffs.textContent = "SPIFFS check failed";
                    btn_firmware.classList.add("error");
                    btn_spiffs.classList.add("error");
                    btn_firmware.disabled = true;
                    btn_spiffs.disabled = true;
                });
        }).catch(() => {
            btn_firmware.textContent = "Device config failed";
            btn_spiffs.textContent = "Device config failed";
            btn_firmware.disabled = true;
            btn_spiffs.disabled = true;
        });
});
