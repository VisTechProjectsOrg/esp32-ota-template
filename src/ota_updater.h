#pragma once
#include <ESPAsyncWebServer.h>

extern volatile bool otaPageActive;
extern volatile bool shouldReboot;
extern volatile unsigned long rebootTime;

void setupOTA(AsyncWebServer &server);
void handleFirmwareUpdate(AsyncWebServerRequest *request);
