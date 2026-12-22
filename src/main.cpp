// Example main.cpp showing how to integrate OTA updates
// Copy and adapt this to your project

#include <Arduino.h>
#include <WiFi.h>
#include <SPIFFS.h>
#include <ESPAsyncWebServer.h>
#include <Preferences.h>
#include "ota_updater.h"
#include "version.h"

// WiFi credentials - update these for your network. A release build (made by CI with
// RELEASE_BUILD and without your credentials) uses the network the board has saved
// instead, so updating from GitHub never moves a board off its WiFi.
const char* WIFI_SSID = "YOUR_WIFI_SSID";
const char* WIFI_PASS = "YOUR_WIFI_PASSWORD";

AsyncWebServer server(80);
Preferences preferences;

static void startWifi() {
  static String ssid, pass; // the WiFi stack keeps pointers into these
#ifdef RELEASE_BUILD
  bool saved = preferences.isKey("wifi_ssid");
  ssid = saved ? preferences.getString("wifi_ssid", WIFI_SSID) : String(WIFI_SSID);
  pass = saved ? preferences.getString("wifi_pass", WIFI_PASS) : String(WIFI_PASS);
  Serial.println(saved ? "WiFi: using the board's saved network" : "WiFi: nothing saved, using the build's");
#else
  ssid = WIFI_SSID;
  pass = WIFI_PASS;
  // Save it for later release builds. Only write when it changed, not on every boot.
  if (preferences.getString("wifi_ssid", "") != ssid || preferences.getString("wifi_pass", "") != pass) {
    preferences.putString("wifi_ssid", ssid);
    preferences.putString("wifi_pass", pass);
    Serial.println("WiFi: saved this build's network for later updates");
  }
#endif
  WiFi.begin(ssid.c_str(), pass.c_str());
}

String getSpiffsVersion() {
  File file = SPIFFS.open("/version.txt", "r");
  if (!file) return "0.0";
  String version = file.readStringUntil('\n');
  file.close();
  version.trim();
  return version;
}

void handleGetConfig(AsyncWebServerRequest *request) {
  String jsonResponse = "{\"version_firmware\":\"" + String(VERSION_FIRMWARE) + "\""
                        ",\"version_spiffs\":\"" + getSpiffsVersion() + "\"}";
  request->send(200, "application/json", jsonResponse);
}

void setup() {
  Serial.begin(115200);
  Serial.println("\nStarting ESP32 OTA Template");

  // Connect to WiFi
  preferences.begin("ota-template", false);
  startWifi();
  Serial.print("Connecting to WiFi");
  while (WiFi.status() != WL_CONNECTED) {
    delay(500);
    Serial.print(".");
  }
  Serial.println();
  Serial.print("Connected! IP: ");
  Serial.println(WiFi.localIP());

  // Mount SPIFFS
  if (!SPIFFS.begin(false)) {
    Serial.println("Failed to mount SPIFFS");
    return;
  }

  // Required endpoints for OTA
  server.on("/update_firmware", HTTP_GET, handleFirmwareUpdate);
  server.on("/get_config", HTTP_GET, handleGetConfig);

  // Serve static files from SPIFFS
  server.serveStatic("/", SPIFFS, "/");

  server.begin();
  Serial.println("HTTP server started");

  // Initialize OTA endpoint
  setupOTA(server);
  Serial.println("OTA setup complete");

  Serial.printf("Firmware: v%s, SPIFFS: v%s\n", VERSION_FIRMWARE, getSpiffsVersion().c_str());
}

void loop() {
  // Handle scheduled reboot after OTA update
  if (shouldReboot && (long)(millis() - rebootTime) >= 0) {
    Serial.println("Rebooting now...");
    ESP.restart();
  }

  // Your application code here
}
