#include "OtaUpdates.h"
#include "OtaAssets.h"
#include <Update.h>

namespace
{
  String repo;

  volatile bool rebootPending = false;
  volatile unsigned long rebootAt = 0;
  volatile unsigned long pageOpenedAt = 0;
  volatile bool pageOpened = false;

  const unsigned long REBOOT_DELAY_MS = 3000;      // lets the "OK" reach the browser first
  const unsigned long PAGE_OPEN_MS = 10UL * 60 * 1000;

  // The upload being written. An update left open blocks every later one until a reboot,
  // so it is dropped when a write fails or the client goes away.
  AsyncWebServerRequest *uploader = nullptr;
  bool uploadFailed = false;
  bool uploadSeen = false;

  void dropUpdate()
  {
    uploader = nullptr;
    Update.abort();
  }

  const OtaAsset *findAsset(const char *url)
  {
    for (size_t i = 0; i < otaAssetCount; i++)
      if (otaAssets[i].url && strcmp(otaAssets[i].url, url) == 0)
        return &otaAssets[i];
    return nullptr;
  }

  // Same build, same bytes: the browser may keep a file and just ask whether it changed.
  String etag()
  {
    return String("\"") + otaFirmwareVersion + "-" + otaBuildCommit + "\"";
  }

  void sendAsset(AsyncWebServerRequest *request, const OtaAsset &a, int code)
  {
    String tag = etag();
    if (code == 200 && request->hasHeader("If-None-Match") && request->header("If-None-Match") == tag)
    {
      request->send(304);
      return;
    }
    AsyncWebServerResponse *res = request->beginResponse(code, a.mime, a.data, a.size);
    if (a.gzipped)
      res->addHeader("Content-Encoding", "gzip");
    res->addHeader("Cache-Control", "no-cache"); // always check, the ETag makes that cheap
    res->addHeader("ETag", tag);
    request->send(res);
  }

  void handleUploadChunk(AsyncWebServerRequest *req, const String &filename, size_t index,
                         uint8_t *data, size_t len, bool final)
  {
    if (index == 0)
    {
      uploadSeen = true;
      uploadFailed = false;
      Serial.printf("[OTA] Upload start: %s (%u bytes)\n", filename.c_str(), (unsigned)req->contentLength());
      if (!filename.endsWith(".bin") || !Update.begin(UPDATE_SIZE_UNKNOWN, U_FLASH))
      {
        uploadFailed = true;
        Serial.println("[OTA] Error: not a firmware .bin, or the update could not start");
        return;
      }
      uploader = req;
      req->onDisconnect([req]()
                        {
        if (uploader == req)
        {
          Serial.println("[OTA] Upload interrupted");
          dropUpdate();
        } });
    }

    if (uploadFailed)
      return;
    if (Update.write(data, len) != len)
    {
      uploadFailed = true;
      Serial.printf("[OTA] Error: write failed (%s)\n", Update.errorString());
      dropUpdate();
      return;
    }

    if (final)
    {
      uploader = nullptr;
      if (!Update.end(true))
      {
        uploadFailed = true;
        Serial.printf("[OTA] Error: %s\n", Update.errorString());
        dropUpdate();
      }
      else
        Serial.println("[OTA] Update written");
    }
  }

  void handleUploadDone(AsyncWebServerRequest *request)
  {
    if (!uploadSeen || uploadFailed)
    {
      request->send(uploadSeen ? 500 : 400, "text/plain", uploadSeen ? "OTA_FAILED" : "INVALID_FILE");
    }
    else
    {
      request->send(200, "text/plain", "OK");
      rebootAt = millis() + REBOOT_DELAY_MS; // before the flag, which loop() is watching
      rebootPending = true;
      Serial.println("[OTA] Success, restarting shortly");
    }
    uploadSeen = uploadFailed = false;
  }
}

namespace OtaUpdates
{
  void begin(AsyncWebServer &server, const char *githubRepo)
  {
    repo = githubRepo;

    server.on("/update_firmware", HTTP_GET, [](AsyncWebServerRequest *request)
              {
      pageOpenedAt = millis();
      pageOpened = true;
      if (!sendFile(request, "/ota/update.html"))
        request->send(404, "text/plain", "Update page missing from this build"); });

    server.on("/update", HTTP_POST, handleUploadDone,
              [](AsyncWebServerRequest *req, String filename, size_t index, uint8_t *data, size_t len, bool final)
              { handleUploadChunk(req, filename, index, data, len, final); });

    server.on("/ota/version", HTTP_GET, [](AsyncWebServerRequest *request)
              {
      String json = String("{\"project\":\"") + otaProjectName + "\",\"firmware\":\"" + otaFirmwareVersion +
                    "\",\"commit\":\"" + otaBuildCommit + "\",\"branch\":\"" + otaBuildBranch +
                    "\",\"repo\":\"" + repo + "\"}";
      AsyncWebServerResponse *res = request->beginResponse(200, "application/json", json);
      res->addHeader("Cache-Control", "no-store");
      request->send(res); });

    for (size_t i = 0; i < otaAssetCount; i++)
    {
      if (!otaAssets[i].url)
        continue;
      const OtaAsset *a = &otaAssets[i];
      server.on(a->url, HTTP_GET, [a](AsyncWebServerRequest *request)
                { sendAsset(request, *a, 200); });
    }

    Serial.printf("[OTA] %s %s ready, %u embedded files\n", otaProjectName, otaFirmwareVersion, (unsigned)otaAssetCount);
  }

  void loop()
  {
    if (rebootPending && (long)(millis() - rebootAt) >= 0)
    {
      Serial.println("[OTA] Restarting now");
      delay(100);
      ESP.restart();
    }
  }

  bool sendFile(AsyncWebServerRequest *request, const char *url, int code)
  {
    const OtaAsset *a = findAsset(url);
    if (!a)
      return false;
    sendAsset(request, *a, code);
    return true;
  }

  bool hasFile(const char *url) { return findAsset(url) != nullptr; }
  const char *version() { return otaFirmwareVersion; }
  const char *projectName() { return otaProjectName; }

  bool updatePageOpen()
  {
    unsigned long opened = pageOpenedAt; // read first: millis() must not be the older one
    return pageOpened && millis() - opened < PAGE_OPEN_MS;
  }

  bool updateRunning() { return uploader != nullptr || rebootPending; }
  void updatePageClosed() { pageOpened = false; }

  void chooseNetwork(Preferences &prefs, String &mode, String &ssid, String &pass)
  {
#ifdef RELEASE_BUILD
    if (prefs.isKey("wifi_mode"))
    {
      mode = prefs.getString("wifi_mode", mode);
      ssid = prefs.getString("wifi_ssid", ssid);
      pass = prefs.getString("wifi_pass", pass);
      Serial.println("[OTA] WiFi: using the board's saved network");
    }
    else
      Serial.println("[OTA] WiFi: nothing saved, using this build's network");
#else
    // Only write when it changed, not on every boot.
    if (prefs.getString("wifi_mode", "") != mode || prefs.getString("wifi_ssid", "") != ssid ||
        prefs.getString("wifi_pass", "") != pass)
    {
      prefs.putString("wifi_mode", mode);
      prefs.putString("wifi_ssid", ssid);
      prefs.putString("wifi_pass", pass);
      Serial.println("[OTA] WiFi: saved this build's network for later updates");
    }
#endif
  }
}
