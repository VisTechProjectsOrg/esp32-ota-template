#pragma once

// Drop-in firmware updates for ESP32 projects on ESPAsyncWebServer.
//
// Everything ships in one firmware.bin: the update page and the project's own web pages
// are built into the firmware (see scripts/embed_web.py), so an update can never leave a
// board with new firmware and old pages, and a failed update leaves the old one running.
//
//   OtaUpdates::begin(server, "YourOrg/your-repo");   // after your own routes
//   OtaUpdates::loop();                                // every pass of loop()

#include <Arduino.h>
#include <ESPAsyncWebServer.h>
#include <Preferences.h>

namespace OtaUpdates
{
  // Adds /update_firmware (the page), POST /update, /ota/version and every embedded file.
  // githubRepo is "Org/Repo": releases are read from its firmware_prod branch.
  void begin(AsyncWebServer &server, const char *githubRepo);

  // Restarts the board a few seconds after a successful update. Call every pass of loop().
  void loop();

  // Sends an embedded file, e.g. sendFile(request, "/index.html"). False if there is none.
  bool sendFile(AsyncWebServerRequest *request, const char *url, int code = 200);
  bool hasFile(const char *url);

  // The firmware version: "0.2.4" in a release build, "dev" in a local one.
  const char *version();
  const char *projectName();

  // True for 10 minutes after the update page was opened, or while an upload runs, for
  // projects that want to pause other work meanwhile.
  bool updatePageOpen();
  bool updateRunning();
  // Call when the user is back on your own page, to end updatePageOpen() early.
  void updatePageClosed();

  // Keeps a board on its network across updates. Pass the network this build was compiled
  // with; on return mode/ssid/pass hold the one to use. A local build saves its network in
  // prefs; a release build (RELEASE_BUILD, set by the release workflow) uses the saved one
  // and only falls back to its own on a board with nothing saved. mode is "sta" or "ap".
  void chooseNetwork(Preferences &prefs, String &mode, String &ssid, String &pass);
}
