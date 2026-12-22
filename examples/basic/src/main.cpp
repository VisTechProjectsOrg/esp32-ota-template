// Minimal project using OtaUpdates. Copy it as a starting point.

#include <Arduino.h>
#include <WiFi.h>
#include <ESPAsyncWebServer.h>
#include <Preferences.h>
#include <OtaUpdates.h>

// Your network. A release from GitHub is built without these and uses the network the board
// has saved instead (see chooseNetwork), so updating never moves a board off its WiFi.
const char *WIFI_SSID = "YOUR_WIFI_SSID";
const char *WIFI_PASS = "YOUR_WIFI_PASSWORD";

AsyncWebServer server(80);
Preferences prefs;

void setup()
{
  Serial.begin(115200);

  prefs.begin("app", false);
  String mode = "sta", ssid = WIFI_SSID, pass = WIFI_PASS;
  OtaUpdates::chooseNetwork(prefs, mode, ssid, pass);
  WiFi.begin(ssid.c_str(), pass.c_str());
  while (WiFi.status() != WL_CONNECTED)
    delay(250);
  Serial.printf("IP %s\n", WiFi.localIP().toString().c_str());

  // Your routes first, then the add-on's.
  server.on("/", HTTP_GET, [](AsyncWebServerRequest *request)
            { OtaUpdates::sendFile(request, "/index.html"); });
  OtaUpdates::begin(server, "YourOrg/your-repo");
  server.begin();
}

void loop()
{
  OtaUpdates::loop();
  // your code
}
