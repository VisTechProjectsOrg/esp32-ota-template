# OtaUpdates - drop-in firmware updates for ESP32

A PlatformIO library for ESP32 projects on ESPAsyncWebServer. Add it to `lib_deps` and a project gets:

- a firmware update page at `/update_firmware`: one-click updates from the project's GitHub releases, or drag and drop a `.bin`
- **one-file releases**: the project's own web pages are built into the firmware, so an update is a single `firmware.bin`. A board can never end up with new firmware and old pages, and an interrupted or failed update leaves the old firmware running.
- boards that **keep their WiFi across updates**: a release from GitHub uses the network the board already has saved
- a wait-for-restart after an update, then **Home page** / **Back to updates**
- an optional "new firmware available" bar for the project's own pages
- a shared release workflow: tag `v1.2.3`, and the release is built, published and offered to the boards

| Update page | After an update |
|-------------|-----------------|
| ![Update page](images/update_page.png) | ![Update successful](images/update_successful.png) |

The optional "new firmware" bar on a project's own page:

![New firmware bar](images/notice_bar_board.png)

An important release also opens a dialog with its note, and once more on the board's page after the board has updated:

| Important release available | After the board updated |
|-----------------------------|-------------------------|
| ![Important release](images/important_dialog.png) | ![Updated](images/updated_dialog.png) |

For Flask web apps, the matching version banner and reload bar is
[version-banner-example](https://github.com/VisTechProjectsOrg/version-banner-example).

## Add it to a project

### 1. platformio.ini

```ini
lib_deps =
    ESP32Async/AsyncTCP@3.3.2
    ESP32Async/ESPAsyncWebServer@3.6.0
    https://github.com/VisTechProjectsOrg/esp32-ota-template.git#v1.1.0

; Your web pages, built into the firmware and served from the root (web/index.html -> /index.html).
custom_ota_web_dir = web
; Optional: the name in the console banner and /ota/version. Defaults to the project folder.
; custom_ota_project = my-device
```

Files in `custom_ota_web_dir` are gzipped as they are embedded (files already named `.gz` are taken as they are). To stage pages first (inline CSS, minify), run your own script as a `pre:` entry in `extra_scripts` and point `custom_ota_web_dir` at its output.

### 2. Code

```cpp
#include <OtaUpdates.h>

AsyncWebServer server(80);
Preferences prefs;

void setup() {
  prefs.begin("app", false);
  String mode = "sta", ssid = WIFI_SSID, pass = WIFI_PASS;
  OtaUpdates::chooseNetwork(prefs, mode, ssid, pass);   // keeps the board's network across updates
  WiFi.begin(ssid.c_str(), pass.c_str());

  server.on("/", HTTP_GET, [](AsyncWebServerRequest *r) { OtaUpdates::sendFile(r, "/index.html"); });
  OtaUpdates::begin(server, "YourOrg/your-repo");      // after your own routes
  server.begin();
}

void loop() {
  OtaUpdates::loop();                                   // restarts after an update
}
```

`examples/basic` is a complete project.

### 3. Release workflow

`.github/workflows/release.yml` in the project:

```yaml
name: Release
on:
  push:
    tags: ['v*']
jobs:
  release:
    uses: VisTechProjectsOrg/esp32-ota-template/.github/workflows/release.yml@v1
    permissions:
      contents: write
    with:
      # Optional: a config file with credentials that is not in the repo, built from its template.
      config-template: src/config.example.h
      config-file: src/config.h
```

Inputs, all optional: `runs-on` (default `self-hosted`), `pio-path` (default `C:/Python314/Scripts/pio.exe`), `environment` (default `esp32dev`), `config-template` and `config-file`.

Tag and push (`git tag v1.2.3 && git push origin v1.2.3`): the workflow builds with the tag as the firmware version, creates a GitHub release with `firmware_v1.2.3.bin`, and puts `build/firmware.bin` and `version.json` on the `firmware_prod` branch, where the update page and the notice bar look.

### 4. Optional: the "new firmware" bar

The ESP32 counterpart of the web apps' reload bar in [version-banner-example](https://github.com/VisTechProjectsOrg/version-banner-example): same placement and id, offering a firmware update instead of a reload.

```html
<script src="/ota/notice.js"></script>
```

A few seconds after load and then hourly, the browser compares the latest release with the board and shows a bar with an **Update** link when there is a newer one. It asks GitHub from the phone, so it works whenever the phone has internet, and stays silent otherwise. To style it, put your own element in the page:

```html
<div id="version-update-banner" data-update-label="Controller firmware">
  <span data-update-text></span> <a href="/update_firmware">Update</a>
</div>
```

The script fills in `data-update-text` and adds the class `shown`; elements with `data-update-button` get the class `update-available`.

### Important releases

Tag with a message whose first line starts with `important:`:

```bash
git tag -a v1.3.0 -m "important: fixes the relay that could stay on after a power cut"
git push origin v1.3.0
```

The workflow puts the note in `version.json` (`"important": {"firmware", "note"}`) and keeps it there through later normal releases, so a board that skips it still gets the dialog. Pages with `notice.js` then show a dialog with the note (**Later** / **Update**) on top of the bar, and once the board runs that release, a one-time "Updated to firmware 1.3.0." dialog for a browser that last saw it on an older version. Local builds (`dev`) get neither.

## API

| Call | Does |
|------|------|
| `begin(server, "Org/Repo")` | Adds `/update_firmware`, `POST /update`, `/ota/version` and every embedded file |
| `loop()` | Restarts the board a few seconds after a successful update |
| `sendFile(request, "/page.html", code)` | Sends an embedded file; false when there is none |
| `hasFile(url)` | Whether a file is embedded |
| `version()` | `"1.2.3"` in a release, `"dev"` in a local build |
| `projectName()` | From `custom_ota_project`, or the project folder |
| `chooseNetwork(prefs, mode, ssid, pass)` | A local build saves its network; a release (`RELEASE_BUILD`) uses the saved one. `mode` is `"sta"` or `"ap"` |
| `updatePageOpen()`, `updatePageClosed()` | The update page was opened in the last 10 minutes, for pausing other work; end that early |
| `updateRunning()` | An upload is being written, or the restart is pending |

`GET /ota/version` answers `{"project", "firmware", "commit", "branch", "repo"}`.

## How it works

- **Embedding**: `scripts/embed_web.py` runs before the library compiles (`library.json` `extraScript`). It gzips the library's `web/` (served under `/ota/`) and the project's `custom_ota_web_dir` (served from `/`) into `src/generated/ota_assets.cpp`, with the firmware version (`OTA_FW_VERSION` from the release workflow, else `dev`), the project name and the git commit and branch. It only rewrites the file when something changed.
- **Caching**: every file is sent with `Cache-Control: no-cache` and an ETag that is a fingerprint of all embedded files, so a browser keeps files and re-downloads only when something actually changed, local rebuilds included.
- **Updates**: only firmware (`U_FLASH`). The ESP32 writes it to the other app slot and switches only once it is complete and verified, so a failed update leaves the old firmware running. An upload cut off half way is aborted, so the next one can start without a reboot.
- **WiFi**: the release workflow builds with `RELEASE_BUILD` and without anyone's credentials. `chooseNetwork` then uses what the board has saved in its Preferences (`wifi_mode`, `wifi_ssid`, `wifi_pass`); a local build saves its own network there. `PLATFORMIO_BUILD_FLAGS` is set for the whole job: PlatformIO wipes the build folder when a later step's flags differ.

## Requirements

- ESP32 family (ESP32, S2, S3, C3, C6) with an OTA partition table: two app slots large enough for the firmware plus its pages. 4 MB flash is comfortable; 2 MB gets tight.
- ESPAsyncWebServer and AsyncTCP (ESP32Async) in the project's `lib_deps`.
- A self-hosted or GitHub runner with PlatformIO for the release workflow.

## Moving from the copied template

Earlier versions of this repo were files copied into each project, with a separate SPIFFS image. To move a project over: remove its `ota_updater.*`, `version.h` and update page files, add the library and `custom_ota_web_dir`, replace `SPIFFS` page serving with `OtaUpdates::sendFile`, and replace the release workflow with the caller above. Boards on the old version update normally: the old page installs the new firmware, which brings its own pages.
